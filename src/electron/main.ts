// Electron のメイン処理。アプリの中で src/server を 127.0.0.1 の空き番号で起動し、起動ごとのランダムなトークンを必須にして、そのページをウィンドウで開く。
// テストする部品は ports / shellPath / lastRepo に分けてある。
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, shell, type MenuItemConstructorOptions } from 'electron';
import { startServer, type Started } from '../server/start';
import { withToken } from '../shared/ws-url';
import { loadLastRepo, loadRecentRepos, saveLastRepo, settingsFile } from './lastRepo';
import { confirmWindowClose } from './quitGuard';
import { pickFreePort } from './ports';
import { defaultPickerDir, findRepoRoot, NOT_REPO_MESSAGE, PICK_PROMPT } from './repoPicker';
import { applyTheme, backgroundFor, loadTheme, saveTheme } from './theme';
import { resolveLoginPath } from './shellPath';

let win: BrowserWindow | null = null;
let current: Started | null = null;
let quitting = false;

/** サーバー（と、その配下のエージェント・端末の PTY）を終わらせる */
async function stopServer(): Promise<void> {
  const s = current;
  current = null;
  if (s) await s.close().catch((e) => console.error('Lineup: 停止に失敗', e));
}

/**
 * 終了の後始末（before-quit・ウィンドウの closed・どちらもここを通る）。
 * PTY を全部終わらせてからサーバーを閉じ（stopServer の中）、最後に app.exit(0) で抜ける。
 * Node の環境の片付けに PTY の通知が重ならないよう、app.quit() ではなく exit で抜ける。
 */
let shuttingDown: Promise<void> | null = null;
function shutdown(): Promise<void> {
  quitting = true;
  shuttingDown ??= stopServer().finally(() => app.exit(0));
  return shuttingDown;
}

/** git リポジトリのルートを選ばせる。リポジトリでないフォルダなら案内してもう一度。キャンセルなら undefined */
async function chooseRepo(): Promise<string | undefined> {
  for (;;) {
    const opts = {
      title: PICK_PROMPT,
      message: PICK_PROMPT,
      buttonLabel: PICK_PROMPT,
      defaultPath: defaultPickerDir({ lastRepo: loadLastRepo(settingsFile(app.getPath('userData'))) }),
      properties: ['openDirectory' as const],
    };
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (r.canceled || !r.filePaths[0]) return undefined;
    const root = await findRepoRoot(r.filePaths[0]);
    if (root) return root;
    const m = { type: 'warning' as const, message: NOT_REPO_MESSAGE, buttons: ['OK'] };
    if (win) await dialog.showMessageBox(win, m);
    else await dialog.showMessageBox(m);
  }
}

/** repo でサーバーを起動し直してウィンドウに表示する。失敗したら false（元の状態は保つ） */
async function openRepo(repo: string): Promise<boolean> {
  let next: Started;
  try {
    // 番号は OS に選ばせる（4317・4330 は避ける）。トークンは startServer が起動ごとにランダム生成する
    next = await startServer({ repo, port: await pickFreePort(), webRoot: join(app.getAppPath(), 'dist', 'web') });
  } catch (e) {
    dialog.showErrorBox('リポジトリを開けません', (e as Error).message);
    return false;
  }
  await stopServer();
  current = next;
  saveLastRepo(settingsFile(app.getPath('userData')), next.repo);
  if (!win) {
    // macOS は OS の窓の帯を隠し、本物の閉じる・しまう・広げるのボタンを左の欄の上の帯に置く（Linear・Cursor と同じ。12/16 CEO「三つの丸は何？」で偽物の丸を消した）
    const macFrame = process.platform === 'darwin' ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 16, y: 17 } } : {};
    win = new BrowserWindow({ width: 1400, height: 900, title: 'Lineup', backgroundColor: backgroundFor(loadTheme(settingsFile(app.getPath('userData'))), nativeTheme.shouldUseDarkColors), ...macFrame, webPreferences: { preload: join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
    // 未保存の変更があれば閉じる前に確認する（Cmd+Q・メニュー・× のどれもウィンドウの close を通る）
    let confirmed = false;
    // 画面の beforeunload（ブラウザ用）は、承認済みの close を止めさせない
    win.webContents.on('will-prevent-unload', (e) => {
      if (confirmed) e.preventDefault();
    });
    win.on('close', (e) => {
      if (confirmed || !win) return;
      e.preventDefault();
      const w = win;
      void confirmWindowClose(w, async (message) => {
        const r = await dialog.showMessageBox(w, { type: 'warning', message, buttons: ['閉じる', 'キャンセル'], defaultId: 1, cancelId: 1 });
        return r.response === 0;
      }).then((ok) => {
        if (ok) {
          confirmed = true;
          w.close();
        }
      });
    });
    // ウィンドウを閉じたらサーバーも端末・エージェントも終わらせてアプリを終了する
    win.on('closed', () => {
      win = null;
      void shutdown();
    });
    // 外部へのナビゲーションはアプリ内で開かない
    // 外部 URL（Markdown のリンクなど）は既定ブラウザで開く
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    win.webContents.on('will-navigate', (e, url) => {
      if (!url.startsWith(current?.url ?? '\0')) e.preventDefault();
    });
  }
  await win.loadURL(withToken(next.url, next.token));
  win.setTitle(`Lineup —${next.repo}`);
  return true;
}

async function switchRepo(path?: string): Promise<void> {
  // 一覧から選んだフォルダも、リポジトリのルートか確かめてから開く（消えた・移したフォルダならダイアログで選び直す）
  const root = path ? await findRepoRoot(path) : undefined;
  const repo = root ?? (await chooseRepo());
  if (repo && repo !== current?.repo) await openRepo(repo);
}

function buildMenu(): void {
  const template: MenuItemConstructorOptions[] = [
    { role: 'appMenu' },
    { label: 'ファイル', submenu: [{ label: 'リポジトリを開く…', accelerator: 'CmdOrCtrl+O', click: () => void switchRepo() }, { type: 'separator' }, { role: 'close' }] },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.whenReady().then(async () => {
  // 外観設定の通知。nativeTheme と窓の背景色を更新し、次の起動のために保存する
  nativeTheme.themeSource = loadTheme(settingsFile(app.getPath('userData')));
  ipcMain.on('theme:set', (_e, value: unknown) => {
    const pref = applyTheme(value, { nativeTheme, win });
    saveTheme(settingsFile(app.getPath('userData')), pref);
  });
  // 左上のリポジトリの切り替え（12/18 CEO「workspace のセレクトアイコンをクリックしても反応しない」）
  ipcMain.handle('repo:list', () => ({ current: current?.repo ?? null, recent: loadRecentRepos(settingsFile(app.getPath('userData'))) }));
  ipcMain.on('repo:open', (_e, path: unknown) => void switchRepo(typeof path === 'string' && path ? path : undefined));
  // GUI アプリは端末の PATH を引き継がないので、ログインシェルから取って子プロセス（端末・エージェント）へ渡す
  process.env.PATH = await resolveLoginPath();
  buildMenu();
  // 開発中（npm run app）は Electron の既定アイコンになるので、Dock に自前のアイコンを出す。ビルドしたアプリは Info.plist の icon.icns を使う
  if (!app.isPackaged) app.dock?.setIcon(join(app.getAppPath(), 'assets', 'icon.png'));
  // 最後に開いたリポジトリがあればそれを、無ければ（または開けなければ）フォルダ選択ダイアログで選ぶ
  const last = loadLastRepo(settingsFile(app.getPath('userData')));
  if (last && (await openRepo(last))) return;
  const repo = await chooseRepo();
  if (!repo || !(await openRepo(repo))) app.quit();
});

app.on('window-all-closed', () => app.quit());

// どの経路で終わるときも、サーバーを閉じて PTY を終わらせてから抜ける
app.on('before-quit', (e) => {
  if (quitting) {
    e.preventDefault();
    return;
  }
  e.preventDefault();
  // Cmd+Q などウィンドウの close を通らない終了でも、未保存なら先に確認する
  if (win && !win.isDestroyed()) {
    win.close(); // close ハンドラが確認し、承認されれば closed → shutdown へ進む
    return;
  }
  void shutdown();
});
