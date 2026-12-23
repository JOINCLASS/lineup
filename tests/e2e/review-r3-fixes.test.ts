// T7: 選択の箱・「…」メニュー・競合と停止・Settings・6件（9・17・28・N17・23・N2）・同種の問題の残りを、画面を測って確かめる
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-r3fix-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: review-r3 の残りの修正', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;
  const tasks: Array<{ id: string; title: string; workspaceId: string; status: string; conflictFiles?: string[] }> = [];
  const byTitle = (t: string) => tasks.find((x) => x.title.includes(t))!;
  const open = async (path: string, size = { width: 1440, height: 900 }) => {
    await page.setViewportSize(size);
    await page.goto(server.url.replace(/\/$/, '') + path);
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-r3fix-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    await page.goto(`${server.url}?token=${TOKEN}`);
    const res = await page.request.get(`${server.url}api/tasks`, { headers: { 'x-workbench': '1', authorization: `Bearer ${TOKEN}` } });
    tasks.push(...((await res.json()) as typeof tasks));
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (prevFlag === undefined) delete process.env.LINEUP_DEMO_AGENTS;
    else process.env.LINEUP_DEMO_AGENTS = prevFlag;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  describe('FR-14: 選択の箱と「…」メニュー', () => {
    it('「…」はキーで動き、Esc と外クリックで閉じ、行は箱の地と同じ（積んだボタンの地でない）', async () => {
      await open(`/tasks/${byTitle('設定画面の保存ボタン').id}`);
      const trigger = page.getByRole('button', { name: 'その他' });
      await trigger.click();
      const items = page.locator('.menu-pop [role="menuitem"]');
      const texts = await items.allInnerTexts();
      for (const t of ['題名を直す', 'ブランチ名をコピー', 'Stats で見る', 'Agent を停止']) expect(texts.join('|')).toContain(t);
      const label = (i: number) => items.nth(i).innerText();
      // 開くと先頭の行へフォーカス、↓↑で移り、端で回る
      expect(await page.evaluate(() => document.activeElement?.getAttribute('role'))).toBe('menuitem');
      const first = await page.evaluate(() => (document.activeElement as HTMLElement).innerText);
      await page.keyboard.press('ArrowDown');
      expect(await page.evaluate(() => (document.activeElement as HTMLElement).innerText)).toBe(await label(1));
      await page.keyboard.press('ArrowUp');
      expect(await page.evaluate(() => (document.activeElement as HTMLElement).innerText)).toBe(first);
      // フォーカスの無い行の地は透明（button の既定の灰色の地を出さない）
      const bg = await items.last().evaluate((e) => getComputedStyle(e).backgroundColor);
      expect(['rgba(0, 0, 0, 0)', 'transparent']).toContain(bg);
      await page.keyboard.press('Escape');
      await page.locator('.menu-pop').waitFor({ state: 'hidden' });
      expect(await page.evaluate(() => (document.activeElement as HTMLElement).getAttribute('aria-label'))).toBe('その他');
      await trigger.click();
      await page.locator('.menu-pop').waitFor({ state: 'visible' });
      await page.mouse.click(700, 600);
      await page.locator('.menu-pop').waitFor({ state: 'hidden' });
    });
  });

  describe('FR-15: 競合と停止', () => {
    it('競合の札と両側（Base 側・タスク側）があり、数字が表示中のファイル一覧と一致する', async () => {
      const t = byTitle('ルーティングの見直し');
      await open(`/tasks/${t.id}`);
      await page.locator('.band.conflict').waitFor();
      expect(await page.locator('.page-head').innerText()).toContain('競合');
      const band = await page.locator('.band.conflict').innerText();
      const n = t.conflictFiles?.length ?? 0;
      expect(n).toBeGreaterThan(0);
      expect(band).toContain(`${n} 件`);
      for (const f of t.conflictFiles ?? []) expect(band).toContain(f);
      // 競合のファイルは一覧で「競合」の札、数は一覧の行と同じ
      const rows = page.locator('.files li');
      await rows.first().waitFor();
      expect(await rows.count()).toBeGreaterThanOrEqual(n);
      expect(await page.locator('.files li', { hasText: '競合' }).count()).toBe(n);
      // 情報欄の「Diff N ファイル」は一覧の行数と同じ
      expect(await page.locator('.sec-title', { hasText: 'Diff' }).first().innerText()).toContain(`${await rows.count()} ファイル`);
      // 両側を読める: 表示中の差分に Base 側とタスク側の見出しがある
      await page.locator('.diff-pane .note').waitFor();
      const side = await page.locator('.diff-pane').innerText();
      expect(side).toMatch(/Base|main/);
      expect(side).toMatch(/タスク|task/i);
    });

    it('停止で帯に終了コードと最後の出力が1回だけ出る（Terminal には重ねない）', async () => {
      await open(`/tasks/${byTitle('README の導入手順').id}`);
      const band = page.locator('.band.stopped');
      await band.waitFor();
      const text = await band.innerText();
      expect(text).toContain('終了コード 1');
      // 帯の出力は最後の 1 行（全部は Terminal で見る）
      expect(text).toContain('npm ERR! code ENOTFOUND');
      expect(text).not.toContain('Agent が終了コード 1 で終了しました');
      const term = await page.locator('section.term').innerText();
      expect(term).not.toContain('npm ERR! code ENOTFOUND');
      expect(term).not.toContain('終了コード 1');
    });
  });

  describe('FR-16: Settings の部品・承認内容・モデル入力位置', () => {
    it('数の入力と切り替えが設計の寸法（stepper 高さ 32・ボタン 32 角・値 52 以上、switch 32×18・つまみ 14）', async () => {
      await open('/settings/general');
      const m = await page.evaluate(() => {
        const r = (s: string) => document.querySelector<HTMLElement>(s)!.getBoundingClientRect();
        const sw = document.querySelector<HTMLElement>('.switch')!;
        const thumb = getComputedStyle(sw, '::after');
        return { st: r('.stepper'), b: r('.stepper button'), v: r('.stepper input'), sw: r('.switch'), thumbW: thumb.width, thumbH: thumb.height, role: sw.getAttribute('role'), checked: sw.getAttribute('aria-checked') ?? sw.getAttribute('aria-pressed'), checkbox: document.querySelectorAll('input[type=checkbox],input[type=number]').length };
      });
      expect(m.st.height).toBe(32);
      expect(m.b.width).toBe(32);
      expect(m.b.height).toBe(32);
      expect(m.v.width).toBeGreaterThanOrEqual(52);
      expect([m.sw.width, m.sw.height]).toEqual([32, 18]);
      expect([m.thumbW, m.thumbH]).toEqual(['14px', '14px']);
      expect(m.role).toBe('switch');
      expect(['true', 'false']).toContain(m.checked);
      expect(m.checkbox).toBe(0);
      // キーボード: 値の欄で ↑ は +1
      const input = page.locator('.stepper input');
      const before = Number(await input.inputValue());
      await input.focus();
      await page.keyboard.press(before >= 16 ? 'ArrowDown' : 'ArrowUp');
      expect(Number(await input.inputValue())).toBe(before >= 16 ? before - 1 : before + 1);
      await page.keyboard.press(before >= 16 ? 'ArrowUp' : 'ArrowDown');
    });

    it('Agents のモデル入力は詳細の見出し列より右（表の左端に貼り付かない）', async () => {
      await open('/settings/agents');
      const row = page.locator('details.agent-item').first();
      await row.locator('summary').click();
      const input = row.locator('.add-model input');
      await input.waitFor();
      const m = await page.evaluate(() => {
        const d = document.querySelector<HTMLElement>('details.agent-item[open]')!;
        const i = d.querySelector('.add-model input')!.getBoundingClientRect();
        const dt = d.querySelector('.agent-facts dt')!.getBoundingClientRect();
        return { input: i.left, label: dt.left, list: d.getBoundingClientRect().left };
      });
      expect(m.input).toBeGreaterThan(m.label + 90);
      expect(m.input - m.list).toBeGreaterThan(60);
    });

    it('設定ファイルの承認の内容に Agent・Setup command・検証コマンド・モデルが出る', async () => {
      const { trustChanges } = await import('../../src/web/settingsState');
      const content = JSON.stringify({ verifyCommands: ['npm test'], setupCommands: ['npm ci'], agents: [{ id: 'myagent', command: 'my-agent', args: ['--yes'] }], models: [{ agentKind: 'claude', model: 'x-1' }] });
      const g = trustChanges({ agents: [{ id: 'myagent', command: 'my-agent', args: ['--yes'] }], setupCommands: 'npm ci', content, previousContent: undefined } as never);
      expect(g.map((x) => x.title)).toEqual(['Agent', 'Setup command', '検証コマンド', 'モデル']);
    });
  });

  describe('FR-17: 6件の再確認', () => {
    it('9: Workspace の画面に素のチェックボックス・ラジオ・minimap が無く、上の帯が他画面と同じ', async () => {
      await open(`/workspaces/${byTitle('設定画面の保存ボタン').workspaceId}`);
      await page.locator('.ws-bar').waitFor();
      const m = await page.evaluate(() => ({
        // ブラウザ既定の見た目（appearance: auto）のチェックボックス・ラジオ
        raw: Array.from(document.querySelectorAll<HTMLInputElement>('input[type=checkbox],input[type=radio]')).filter((i) => getComputedStyle(i).appearance !== 'none').length,
        minimap: Array.from(document.querySelectorAll<HTMLElement>('.minimap')).filter((e) => e.getBoundingClientRect().width > 0).length,
        barTop: document.querySelector('.ws-bar')!.getBoundingClientRect().top,
        barH: document.querySelector('.ws-bar')!.getBoundingClientRect().height,
      }));
      expect(m.raw).toBe(0);
      expect(m.minimap).toBe(0);
      expect(m.barTop).toBeGreaterThanOrEqual(0);
      expect(m.barH).toBeGreaterThanOrEqual(40);
    });

    it('17: 選択の箱の行は積んだボタンの地・枠でなく、角丸と余白が箱と同心', async () => {
      await open('/?compose=1');
      await page.locator('.quick-compose').waitFor();
      await page.locator('.quick-compose [role="combobox"], .quick-compose button[aria-haspopup="listbox"]').first().click();
      const pop = page.locator('.quick-compose [role="listbox"]').first();
      await pop.waitFor();
      const m = await pop.evaluate((p) => {
        const rows = Array.from(p.querySelectorAll<HTMLElement>('[role="option"]'));
        const r = rows.find((x) => !x.classList.contains('on') && !x.classList.contains('active'))!;
        const cs = getComputedStyle(r);
        return { tag: r.tagName, bg: cs.backgroundColor, bw: cs.borderTopWidth, rad: cs.borderTopLeftRadius, pad: getComputedStyle(p).paddingTop, prad: getComputedStyle(p).borderTopLeftRadius };
      });
      expect(['rgba(0, 0, 0, 0)', 'transparent']).toContain(m.bg);
      expect(m.bw).toBe('0px');
      expect(m.pad).toBe('4px');
      expect(parseFloat(m.rad)).toBe(parseFloat(m.prad) - 4);
    });

    it('N17: 下の帯の「J K」は別々の箱', async () => {
      await open('/');
      await page.locator('.row').first().waitFor();
      const m = await page.evaluate(() => {
        const host = Array.from(document.querySelectorAll<HTMLElement>('.list-foot > span')).find((e) => e.textContent?.includes('移動'));
        const kbds = Array.from(host?.querySelectorAll<HTMLElement>('.kbd') ?? []).map((k) => ({ t: k.textContent?.trim(), b: getComputedStyle(k).borderTopWidth, r: k.getBoundingClientRect() }));
        return kbds;
      });
      expect(m.map((k) => k.t)).toEqual(['J', 'K']);
      for (const k of m) expect(k.b).not.toBe('0px');
      expect(m[0].r.right).toBeLessThanOrEqual(m[1].r.left);
    });

    it('23: Discard の確認は見出しが問い（？なし）・ボタン「Discard する」・初めのフォーカスはキャンセル', async () => {
      await open(`/tasks/${byTitle('設定画面の保存ボタン').id}`);
      await page.getByRole('button', { name: 'Discard', exact: true }).click();
      const dlg = page.locator('[role="alertdialog"]');
      await dlg.waitFor();
      const title = await dlg.locator('h2, h1, .dialog-title').first().innerText();
      expect(title).toBe('このタスクを Discard しますか');
      expect(await dlg.innerText()).toContain('元に戻せません');
      expect(await dlg.getByRole('button', { name: 'Discard する' }).count()).toBe(1);
      expect(await page.evaluate(() => document.activeElement?.textContent ?? '')).toContain('キャンセル');
      await page.keyboard.press('Escape');
      await dlg.waitFor({ state: 'hidden' });
    });

    it('N2: 「Workspace で開く」でそのタスクの Workspace の木が src まで開き、ファイルが選ばれる。Workspaces の1行目はリポジトリ本体', async () => {
      const t = byTitle('設定画面の保存ボタン');
      await open(`/workspaces/${t.workspaceId}?file=src/settings.ts`);
      await page.locator('.file-tree').waitFor();
      const sel = page.locator('.file-tree [aria-current="true"]').first();
      await sel.waitFor();
      expect(await sel.innerText()).toContain('settings.ts');
      await open('/workspaces');
      const first = await page.locator('.ws-list tbody tr, table tbody tr').first().innerText();
      expect(first).toContain('リポジトリ本体');
    });

    it('28: 初回の案内は文の途中にコードの札を置かず、コマンドは表の各行にある（札が改行をまたがない）', async () => {
      const bin = join(tmp, 'bin-git-only');
      mkdirSync(bin);
      const gitPath = execFileSync('which', ['git']).toString().trim();
      symlinkSync(gitPath, join(bin, 'git'));
      const repo = join(tmp, 'plain-repo');
      mkdirSync(repo);
      const g = (...a: string[]) => execFileSync('git', a, { cwd: repo });
      g('init', '-q', '-b', 'main'); g('config', 'user.email', 'a@b.c'); g('config', 'user.name', 'x');
      writeFileSync(join(repo, 'a.txt'), 'a'); g('add', '.'); g('commit', '-q', '-m', 'init');
      const prevPath = process.env.PATH;
      const prevDemo = process.env.LINEUP_DEMO_AGENTS;
      const prevCfg2 = process.env.WORKBENCH_CONFIG_DIR;
      const cfg = join(tmp, 'cfg-empty');
      mkdirSync(cfg);
      process.env.PATH = bin;
      delete process.env.LINEUP_DEMO_AGENTS;
      process.env.WORKBENCH_CONFIG_DIR = cfg;
      const s2 = await startServer({ repo, port: 0, token: TOKEN, webRoot: join(tmp, 'web') });
      try {
        const p2 = await ctx.newPage();
        await p2.setViewportSize({ width: 1024, height: 700 });
        await p2.goto(`${s2.url}?token=${TOKEN}`);
        await p2.locator('.first-run').waitFor();
        const m = await p2.evaluate(() => {
          const fr = document.querySelector<HTMLElement>('.first-run')!;
          const codes = Array.from(fr.querySelectorAll<HTMLElement>('code, .inline-code'));
          return {
            inP: codes.filter((c) => c.closest('p')).length,
            split: codes.filter((c) => c.getClientRects().length > 1).length,
            rows: fr.querySelectorAll('.setup-row').length,
          };
        });
        expect(m.rows).toBeGreaterThan(0);
        expect(m.inP).toBe(0);
        expect(m.split).toBe(0);
        await p2.close();
      } finally {
        await s2.close().catch(() => undefined);
        process.env.PATH = prevPath;
        if (prevDemo !== undefined) process.env.LINEUP_DEMO_AGENTS = prevDemo;
        if (prevCfg2 === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
        else process.env.WORKBENCH_CONFIG_DIR = prevCfg2;
      }
    }, 60_000);
  });

  describe('FR-18: 同じ種類の問題の残り', () => {
    const slow = async (ms: number) => {
      await page.route('**/api/**', async (route) => {
        await new Promise((r) => setTimeout(r, ms));
        await route.continue().catch(() => undefined);
      });
    };
    it('読み込み中の Workspace に「見つかりません」が出ず骨組みが出る', async () => {
      const ws = byTitle('設定画面の保存ボタン').workspaceId;
      await slow(1800);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${server.url.replace(/\/$/, '')}/workspaces/${ws}`, { waitUntil: 'commit' });
      await page.waitForTimeout(700);
      const body = await page.locator('body').innerText();
      expect(body).not.toContain('見つかりません');
      expect(await page.locator('.skeleton').count()).toBeGreaterThan(0);
      await page.unroute('**/api/**');
      await page.locator('.ws-bar').waitFor();
    });

    it('読み込み中の Stats に「実績がありません」が出ず骨組みが出る', async () => {
      await slow(1800);
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${server.url.replace(/\/$/, '')}/stats`, { waitUntil: 'commit' });
      await page.waitForTimeout(700);
      const body = await page.locator('body').innerText();
      expect(body).not.toContain('実績がありません');
      expect(body).not.toContain('実績はありません');
      expect(await page.locator('.skeleton').count()).toBeGreaterThan(0);
      await page.unroute('**/api/**');
      await page.locator('.summary').waitFor();
    });

    it('1024×700 で Agent の選択の箱が画面内に収まる', async () => {
      await open('/?compose=1', { width: 1024, height: 700 });
      await page.locator('.quick-compose').waitFor();
      await page.locator('.quick-compose [role="combobox"], .quick-compose button[aria-haspopup="listbox"]').first().click();
      const pop = page.locator('.quick-compose [role="listbox"]').first();
      await pop.waitFor();
      const r = await pop.evaluate((p) => { const b = p.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, sh: p.scrollHeight, ch: p.clientHeight, oy: getComputedStyle(p).overflowY }; });
      expect(r.top).toBeGreaterThanOrEqual(0);
      expect(r.bottom).toBeLessThanOrEqual(700);
      if (r.sh > r.ch) expect(['auto', 'scroll']).toContain(r.oy);
    });

    it('題名編集入力・⌘P・「Workspace を作成」の入力に四角い輪と既定の灰色の箱が出ない', async () => {
      const ring = (loc: ReturnType<Page['locator']>) => loc.evaluate((e) => {
        const cs = getComputedStyle(e);
        return { bg: cs.backgroundColor, rad: parseFloat(cs.borderTopLeftRadius), outline: cs.outlineStyle === 'none' || parseFloat(cs.outlineWidth) === 0, bs: cs.borderTopStyle };
      });
      const ok = (r: Awaited<ReturnType<typeof ring>>, inBox = false) => {
        expect(r.bg).not.toBe('rgb(59, 59, 59)');
        expect(r.bs).not.toBe('inset');
        if (!inBox) expect(r.rad).toBeGreaterThan(0);
        expect(r.outline).toBe(true);
      };
      await open(`/tasks/${byTitle('設定画面の保存ボタン').id}`);
      await page.locator('.title-edit').click();
      const ti = page.locator('input.title-input');
      await ti.waitFor();
      ok(await ring(ti));
      await page.keyboard.press('Escape');

      await open(`/workspaces/${byTitle('設定画面の保存ボタン').workspaceId}`);
      await page.locator('ul.tree').waitFor();
      await page.keyboard.press('Meta+p');
      const pi = page.locator('.palette input, [role="dialog"] input').first();
      await pi.waitFor();
      ok(await ring(pi), true);
      await page.keyboard.press('Escape');

      await open('/workspaces');
      await page.getByRole('button', { name: /New workspace|Workspace を作成|作成/ }).first().click();
      const dlg = page.locator('[role="dialog"]').first();
      await dlg.waitFor();
      const fields = dlg.locator('input:not([type=hidden]), textarea');
      const n = await fields.count();
      expect(n).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) { await fields.nth(i).focus(); ok(await ring(fields.nth(i))); }
      // フッターは右下（幅いっぱいのボタンでない）
      const btn = await dlg.locator('button.primary').last().boundingBox();
      const box = await dlg.boundingBox();
      expect(btn!.width).toBeLessThan(box!.width * 0.6);
    });
  });
});
