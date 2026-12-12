// FR-0: 本物の Chrome（playwright-core + channel: 'chrome'）で、トークン付きの実サーバーを一気通貫に操作する。
// Chrome が起動できない環境では全体を skip する。各段階で pageerror と console error が 0 件であることを確かめる。
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';

const sh = promisify(execFile);
const TOKEN = 'e2e-token-0123456789';
const STEP = 60_000;

/** Chrome の有無は実際に起動を試して判定する */
async function launchChrome(): Promise<Browser | null> {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 });
  } catch {
    return null;
  }
}
const browser = await launchChrome();

/** Playwright 標準の expect は使えないので、vitest の expect.poll で同じ待ちを書く */
const textOf = (l: Locator) => l.allInnerTexts().then((a) => a.join('\n'));
const seesText = (l: Locator, text: string, timeout = 20_000) => expect.poll(() => textOf(l), { timeout }).toContain(text);
const hasCount = (l: Locator, n: number, timeout = 20_000) => expect.poll(() => l.count(), { timeout }).toBe(n);

const git = (cwd: string, ...args: string[]) => sh('git', args, { cwd }).then((r) => r.stdout.trim());

describe.skipIf(!browser)('e2e: 作業場の作成から commit まで', () => {
  let tmp: string;
  let repo: string;
  let cfgDir: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  let errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;

  /** 段階ごとに pageerror / console error を確認して空にする */
  const expectNoErrors = (stage: string) => {
    const got = errors;
    errors = [];
    expect(got, `${stage}: ページエラー`).toEqual([]);
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-')));
    repo = join(tmp, 'repo');
    cfgDir = join(tmp, 'userconfig');
    mkdirSync(repo);
    process.env.WORKBENCH_CONFIG_DIR = cfgDir;
    await git(repo, 'init', '-q', '-b', 'main');
    await git(repo, 'config', 'user.email', 'e2e@example.com');
    await git(repo, 'config', 'user.name', 'e2e');
    writeFileSync(join(repo, 'README.md'), '# e2e\n');
    // 擬似エージェント（sh）。ファイルを書いてから「ready> 」で入力を待つ
    const fake = (id: string) => ({
      id: `fake-${id}`,
      label: `Fake ${id.toUpperCase()}`,
      command: 'sh',
      args: ['-c', `echo made-by-${id} > agent-${id}.txt; printf 'ready> '; read l; printf 'ready> '; read m`],
      idlePattern: 'ready> $',
    });
    writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ agents: [fake('a'), fake('b')] }, null, 2));
    await git(repo, 'add', '-A');
    await git(repo, 'commit', '-q', '-m', 'init');

    // 画面は一時フォルダへビルドする（dist を汚さない）
    const webRoot = join(tmp, 'web');
    await sh(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'build', '--outDir', webRoot, '--emptyOutDir'], { cwd: resolve('.'), maxBuffer: 64 * 1024 * 1024 });
    expect(existsSync(join(webRoot, 'index.html'))).toBe(true);

    server = await startServer({ repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1400, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/favicon/.test(m.location().url ?? '')) errors.push(`console: ${m.text()}`);
    });
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  const workspacePath = async (branch: string) => {
    const list = await git(repo, 'worktree', 'list', '--porcelain');
    const block = list.split('\n\n').find((b) => b.includes(`branch refs/heads/${branch}`));
    return block!.split('\n')[0].replace('worktree ', '');
  };

  const authHeaders = { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' };
  const apiJson = async <T = any>(method: string, path: string, body?: unknown): Promise<T> => {
    const res = await fetch(`${server.url}${path.replace(/^\//, '')}`, { method, headers: authHeaders, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return (await res.json()) as T;
  };
  // 単体（-t で 1 件だけ）でも動くよう、前のテストが作る状態は各テストの冒頭で整える（済んでいれば何もしない）
  const ensureApp = async () => {
    await page.goto(page.url().startsWith(server.url) ? server.url : `${server.url}?token=${TOKEN}`);
    await page.getByRole('link', { name: '＋ 並列で試す' }).waitFor();
    errors = [];
  };
  const ensureTrusted = async () => {
    const st = await apiJson<{ required: boolean; approved: boolean; hash: string | null }>('GET', '/api/config-trust');
    if (st.required && !st.approved) await apiJson('POST', '/api/config-trust', { hash: st.hash });
  };
  const ensureWorkspace = async () => {
    const list = await apiJson<Array<{ branch: string }>>('GET', '/api/workspaces');
    if (!list.some((w) => w.branch === 'feature-e2e')) await apiJson('POST', '/api/workspaces', { branch: 'feature-e2e' });
  };

  it('トークン付きで開くと URL からトークンが消えダッシュボードが表示される', async () => {
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.getByRole('link', { name: '＋ 並列で試す' }).waitFor();
    await expect.poll(() => page.url(), { timeout: 20_000 }).toBe(server.url);
    expect(page.url()).not.toContain('token');
    // 保持したトークンで API が動いている
    await page.getByRole('button', { name: '＋作業場' }).waitFor();
    expectNoErrors('ダッシュボード');
  }, STEP);

  it('作業場を作成し、未承認設定の承認ダイアログで承認できる', async () => {
    await page.getByRole('button', { name: '＋作業場' }).click();
    await page.getByLabel('ブランチ名（新規または既存）').fill('feature-e2e');
    await page.getByRole('button', { name: '作成', exact: true }).click();
    // 作成後はその作業場へ移る
    await page.locator('.workspace-view').waitFor();
    const dlg = page.getByRole('alertdialog', { name: 'このリポジトリの設定を実行してよいですか' });
    await dlg.waitFor();
    await seesText(dlg, 'fake-a');
    await seesText(dlg, 'fake-b');
    await dlg.getByRole('button', { name: '承認' }).click();
    await dlg.waitFor({ state: 'hidden' });
    // 承認記録はリポジトリ外のユーザー設定に残る
    expect(readFileSync(join(cfgDir, 'config-trust.json'), 'utf8')).toContain(repo);
    expect(existsSync(join(repo, 'config-trust.json'))).toBe(false);
    // 種別は画面の読み込み時に取得するので、承認後に読み直す
    await page.reload();
    await page.locator('.workspace-view').waitFor();
    expectNoErrors('作業場・承認ダイアログ');
  }, STEP);

  it('ファイルを開いて編集・保存できる', async () => {
    await ensureTrusted();
    await ensureWorkspace();
    await ensureApp();
    await page.locator('.sidebar a', { hasText: 'feature-e2e' }).click();
    await page.locator('.workspace-view').waitFor();
    await page.locator('.tree-item', { hasText: 'README.md' }).click();
    const lines = page.locator('.monaco-editor .view-lines').first();
    await lines.waitFor({ timeout: 40_000 });
    // 外枠ではなく本文をクリックし、入力欄にフォーカスが入ってから打つ（すぐ打つと入力が捨てられる）
    await lines.click();
    await page.waitForFunction(() => document.activeElement?.closest('.monaco-editor') != null);
    await page.keyboard.press('ControlOrMeta+End');
    // 1 文字ずつ打つと、負荷時に画面の再描画と競合して文字が欠ける（edited-b-e2e）。1 回の入力で渡す
    await page.keyboard.insertText('edited-by-e2e');
    await seesText(lines, 'edited-by-e2e');
    await page.keyboard.press('ControlOrMeta+s');
    const file = join(await workspacePath('feature-e2e'), 'README.md');
    await expect.poll(() => readFileSync(file, 'utf8'), { timeout: 20_000 }).toContain('edited-by-e2e');
    expectNoErrors('エディタ');
  }, STEP);

  it('エディタの1行目がエディタ領域の上端近く（タブ行の直下）にある', async () => {
    // 負荷時はレイアウトが落ち着くまで時間がかかるので、位置が収まるまで待つ
    await expect
      .poll(
        async () => {
          const area = await page.locator('.editor-area').boundingBox();
          const tabs = await page.locator('.editor-tabs').boundingBox();
          const line = await page.locator('.monaco-editor .view-line').first().boundingBox();
          if (!(area && tabs && line)) return false;
          return line.y - area.y < tabs.height + 40;
        },
        { timeout: 20_000 },
      )
      .toBe(true);
    expectNoErrors('エディタ配置');
  }, STEP);

  it('端末で echo を打つと出力が画面に出る', async () => {
    const term = page.locator('.xterm-host .xterm');
    await term.waitFor();
    await term.click();
    // 入力のエコーには「$((」が残るので、計算結果 e2e-42 が見えれば出力が画面に出ている
    await page.keyboard.type('echo e2e-$((20+22))\n');
    await seesText(page.locator('.xterm-rows'), 'e2e-42');
    expectNoErrors('端末');
  }, STEP);

  it('擬似エージェント（sh）起動で入力待ちになる', async () => {
    await page.getByRole('button', { name: /^(＋エージェント|エージェントを起動)$/ }).click();
    const form = page.locator('.launch-dialog');
    await form.locator('select').selectOption('fake-a');
    await form.getByRole('button', { name: '起動' }).click();
    await seesText(page.locator('.agent-tabs'), 'Fake A ● 入力待ち', 30_000);
    // ダッシュボードにも入力待ちが出る
    await page.goto(server.url);
    await seesText(page.locator('.cell.idle'), '入力待ち', 30_000);
    expectNoErrors('エージェント・入力待ち');
  }, STEP);

  it('並列で試す→比較→採用が通る', async () => {
    await ensureTrusted();
    await ensureApp();
    await page.getByRole('link', { name: '＋ 並列で試す' }).click();
    await page.getByRole('heading', { name: '並列で試す' }).waitFor();
    await page.locator('textarea').fill('make a file');
    await seesText(page.locator('.run-new'), '本数');
    await page.getByLabel('Fake A を増やす').click();
    await page.getByLabel('Fake A を増やす').click();
    await page.getByLabel('Fake B を増やす').click();
    await page.getByRole('button', { name: '3本で開始' }).click();
    // 成功すると 3 候補の比較画面へ遷移する
    const board = page.locator('.compare-page');
    await board.waitFor();
    expect(page.url()).toContain('/compare');
    await hasCount(board.locator('.cand-col'), 3, 40_000);
    await seesText(board, '未実行');
    expectNoErrors('並列で試す');

    // 各エージェントがファイルを書くまで待ってから検証する（片側にしか無いファイルも左右に出る）
    await board.getByPlaceholder('検証コマンド（例: npm test）').fill('test -f README.md');
    await board.getByRole('button', { name: '検証を実行' }).click();
    await hasCount(board.locator('.verify-passed'), 3, 60_000);
    await seesText(board, '成功');
    expectNoErrors('検証');

    // 比較画面の左右差分
    // 左を Fake A、右を Fake B の候補にする（agent-a.txt は左にだけある）
    await board.locator('.cand-col').first().getByRole('button', { name: '左に表示' }).click();
    await board.locator('.cand-col').nth(2).getByRole('button', { name: '右に表示' }).click();
    await expect.poll(() => page.url(), { timeout: 20_000 }).toContain('left=');
    await expect.poll(() => board.locator('.compare-files li', { hasText: 'agent-a.txt' }).count(), { timeout: 40_000 }).toBeGreaterThan(0);
    await board.locator('.compare-files li', { hasText: 'agent-a.txt' }).first().click();
    await hasCount(board.locator('.compare-diff .diff-body'), 1, 20_000);
    expectNoErrors('比較');

    // 採用 → 印が付き、再読み込み後も残る
    page.once('dialog', (d) => void d.accept()); // 採用の確認
    await board.locator('.cand-col').first().getByRole('button', { name: '採用' }).click();
    await hasCount(board.locator('.adopted-badge'), 1, 30_000);
    await page.reload();
    await hasCount(page.locator('.compare-page .adopted-badge'), 1, 30_000);
    expect(await git(repo, 'log', '--format=%s', '-1')).toContain('採用');
    expectNoErrors('採用');
  }, 180_000);

  it('画面確認: ダッシュボード・並列で試す・比較に戻れる', async () => {
    await page.goto(server.url);
    await seesText(page.locator('.tabs, nav, body'), 'ダッシュボード');
    await page.goto(`${server.url}runs/new`);
    await seesText(page.locator('.run-new'), '本数');
    expectNoErrors('画面確認');
  }, STEP);

  it('画面確認: 比較画面（採用後の再訪で 3 候補・採用の印・検証結果が出る）', async () => {
    await ensureTrusted();
    await ensureApp();
    // 採用済みの run が無ければ（単体実行）API で 3 候補の run を作り、検証して採用しておく
    let runs = await apiJson<Array<{ id: string; adopted?: unknown }>>('GET', '/api/runs');
    let target = runs.find((r) => r.adopted);
    if (!target) {
      const { run } = await apiJson<{ run: { id: string; items: Array<{ workspaceId: string }> } }>('POST', '/api/runs', {
        instruction: 'make a file', baseBranch: 'main', shortName: 'rev',
        agents: [{ kind: 'fake-a', count: 2 }, { kind: 'fake-b', count: 1 }],
      });
      expect(run.items.length).toBe(3);
      await apiJson('POST', `/api/runs/${run.id}/verify`, { command: 'test -f README.md' });
      await apiJson('POST', `/api/runs/${run.id}/adopt`, { workspaceId: run.items[0].workspaceId });
      runs = await apiJson('GET', '/api/runs');
      target = runs.find((r) => r.id === run.id);
    }
    expect(target, '採用済みの run').toBeTruthy();
    await page.goto(`${server.url}runs/${target!.id}/compare`);
    const board = page.locator('.compare-page');
    await board.waitFor();
    await hasCount(board.locator('.cand-col'), 3);
    await hasCount(board.locator('.adopted-badge'), 1);
    await seesText(board, '成功');
    expectNoErrors('比較画面');
  }, STEP);

  it('画面確認: 作業場と、設定の承認ダイアログ・トークン保存の切り替え', async () => {
    const cfgFile = join(repo, 'workbench.config.json');
    const original = readFileSync(cfgFile, 'utf8');
    const cfg = JSON.parse(original) as { agents: Array<Record<string, unknown>> };
    writeFileSync(cfgFile, JSON.stringify({ ...cfg, agents: [...cfg.agents, { id: 'fake-c', label: 'Fake C', command: 'sh', args: ['-c', 'true'] }] }));
    try {
      await page.goto(server.url);
      await page.locator('.sidebar a', { hasText: 'feature-e2e' }).click();
      await page.locator('.workspace-view').waitFor();
      const dlg = page.getByRole('alertdialog', { name: 'このリポジトリの設定を実行してよいですか' });
      await dlg.waitFor();
      await seesText(dlg, 'fake-c');
      await dlg.getByRole('button', { name: '承認' }).click();
      await dlg.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: '設定' }).click();
      await page.getByRole('dialog', { name: '設定' }).getByLabel('トークンを保存する').waitFor();
      await page.getByRole('button', { name: '閉じる', exact: true }).click();
      expectNoErrors('作業場・設定の承認ダイアログ');
    } finally {
      writeFileSync(cfgFile, original);
    }
  }, STEP);

  it('作業場で変更を選んで commit できる', async () => {
    await page.locator('.sidebar a', { hasText: 'feature-e2e' }).click();
    await page.locator('.workspace-view').waitFor();
    const row = page.locator('.git-changes li', { hasText: 'README.md' });
    // チェックはサーバーで stage できてから付く（画面の状態は git の状態に従う）ので、押してから付くのを待つ
    const box = row.getByRole('checkbox');
    await box.click();
    await expect.poll(() => box.isChecked(), { timeout: 20_000 }).toBe(true);
    await page.getByPlaceholder('コミットメッセージ').fill('e2e commit');
    await page.getByRole('button', { name: 'コミット', exact: true }).click();
    const wt = await workspacePath('feature-e2e');
    await expect.poll(() => git(wt, 'log', '--format=%s', '-1'), { timeout: 20_000 }).toBe('e2e commit');
    expectNoErrors('commit');
  }, STEP);
});
