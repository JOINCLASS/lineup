// Workspace 画面の作り直し（review-r5 の上位4番・review-r4 の 9・N23・N62・設計 9.9）
// 1024 / 1440 × ライト / ダークで実際の画面を測る: Git の欄の部品が欄の右端からはみ出さない・Merge の方式が欠けない・
// Commit の入力が欄の幅いっぱい・上の帯がタスク画面の page-head と同じ形・Terminal の地が外枠いっぱい・横スクロール 0・console error 0
// WS_SHOTS_DIR を渡すと各組み合わせの画面を撮って保存する（docs/design/workspace-redesign/ の before / after）
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-ws-redesign-token-0123456789';
const SHOTS = process.env.WS_SHOTS_DIR;
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: Workspace 画面の作り直し', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  let wsId: string;
  let taskId: string;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-wsredesign-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    // Commit の欄が出るよう、未 commit の変更（Stage 済み 1・未 Stage 2）を作る
    const task = demo.tasks.find((t) => t.status === 'active' && demo.workspaces[t.id])!;
    taskId = task.id;
    const ws = demo.workspaces[task.id];
    wsId = ws.id;
    mkdirSync(join(ws.path, 'src/auth'), { recursive: true });
    writeFileSync(join(ws.path, 'src/auth/redirect.ts'), 'export const a = 1;\n');
    writeFileSync(join(ws.path, 'src/auth/a-very-long-file-name-for-the-narrow-panel.test.ts'), 'export {};\n');
    writeFileSync(join(ws.path, 'README.md'), '# Lineup 見本\n変更\n');
    execFileSync('git', ['add', 'src/auth/redirect.ts'], { cwd: ws.path, stdio: 'ignore' });
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.waitForTimeout(500);
    if (SHOTS) mkdirSync(SHOTS, { recursive: true });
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

  const open = async (width: number, theme: 'light' | 'dark', changesWidth?: number) => {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(([t, w]) => {
      localStorage.setItem('lineup.theme', t as string);
      if (w) localStorage.setItem('wb.panes', JSON.stringify({ tree: 240, changes: w, terminal: 260 }));
      else localStorage.removeItem('wb.panes');
    }, [theme, changesWidth ?? 0] as const);
    await page.goto(`${server.url}workspaces/${wsId}`);
    await page.locator('.ws-bar').waitFor({ state: 'visible' });
    await page.locator('.git-panel').getByText('redirect.ts').first().waitFor();
    await page.locator('.terminal-area .xterm-screen').first().waitFor({ state: 'attached' });
    await page.waitForTimeout(400);
  };

  /** Git の欄の中で、欄の左右からはみ出す部品（途中で切り取る祖先があるものはその祖先で判定する） */
  const overflowInPanel = () =>
    page.evaluate(() => {
      const col = document.querySelector<HTMLElement>('.changes-col')!;
      const box = col.getBoundingClientRect();
      const bad: string[] = [];
      for (const el of Array.from(col.querySelectorAll<HTMLElement>('*'))) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        let clipped = false;
        for (let p = el.parentElement; p && p !== col; p = p.parentElement) {
          if (getComputedStyle(p).overflowX !== 'visible') clipped = true;
        }
        if (clipped) continue;
        if (r.left < box.left - 0.5 || r.right > box.right + 0.5) bad.push(`${el.tagName.toLowerCase()}.${String(el.className)} ${Math.round(r.left)}-${Math.round(r.right)} / ${Math.round(box.left)}-${Math.round(box.right)}`);
      }
      return bad;
    });

  for (const width of [1024, 1440]) {
    for (const theme of ['light', 'dark'] as const) {
      it(`${width} ${theme}: Git の欄・上の帯・Terminal の形`, async () => {
        errors.length = 0;
        // タスク画面の上の帯を基準にする
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate((t) => localStorage.setItem('lineup.theme', t), theme);
        await page.goto(`${server.url}tasks/${taskId}`);
        await page.locator('.page-head .crumb').waitFor();
        await page.locator('.task-grid .info').waitFor(); // 骨格ではなく本体が出てから測る
        const head = await page.locator('.page-head').first().evaluate((e) => {
          const cs = getComputedStyle(e);
          const here = e.querySelector('.crumb')!;
          return { h: e.getBoundingClientRect().height, pl: cs.paddingLeft, line: cs.borderBottomColor, bg: cs.backgroundColor, crumbSize: getComputedStyle(here).fontSize };
        });

        await open(width, theme);
        if (SHOTS) await page.screenshot({ path: join(SHOTS, `workspace-${theme}-${width}.png`) });

        // 上の帯: page-head と同じ高さ・左の余白・線・パンくず
        const bar = await page.locator('.ws-bar').evaluate((e) => {
          const cs = getComputedStyle(e);
          const crumb = e.querySelector('.crumb');
          return { h: e.getBoundingClientRect().height, pl: cs.paddingLeft, line: cs.borderBottomColor, bg: cs.backgroundColor, crumb: crumb?.textContent ?? '', crumbSize: crumb ? getComputedStyle(crumb).fontSize : '' };
        });
        expect(bar.h).toBe(head.h);
        expect(bar.pl).toBe(head.pl);
        expect(bar.line).toBe(head.line);
        expect(bar.crumbSize).toBe(head.crumbSize);
        expect(bar.crumb).toContain('Workspaces');
        // 帯の右のアイコンボタンは 28px 四方で、文字の「…」を使わない
        const icons = await page.locator('.ws-bar .head-actions button').evaluateAll((els) => els.map((e) => ({ w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height, text: (e.textContent ?? '').trim(), svg: !!e.querySelector('svg') })));
        expect(icons.length).toBeGreaterThan(0);
        for (const b of icons) {
          expect(b.svg).toBe(true);
          expect(b.text).not.toBe('…');
          if (!b.text) expect([b.w, b.h]).toEqual([28, 28]);
        }

        // Git の欄: はみ出し 0
        expect(await overflowInPanel()).toEqual([]);
        // Merge の方式（radio）が欠けない: 欄の中に収まり、文字が切れていない
        const radios = await page.locator('.changes-col [role="radio"]').evaluateAll((els) => {
          const box = document.querySelector('.changes-col')!.getBoundingClientRect();
          return els.map((e) => {
            const r = e.getBoundingClientRect();
            return { inside: r.left >= box.left - 0.5 && r.right <= box.right + 0.5, cut: (e as HTMLElement).scrollWidth > (e as HTMLElement).clientWidth + 1 };
          });
        });
        expect(radios.length).toBe(2);
        for (const r of radios) expect(r).toEqual({ inside: true, cut: false });
        // Commit の入力と Commit・Merge のボタンが欄の幅いっぱい（左右 12px の余白）
        const fill = await page.evaluate(() => {
          const col = document.querySelector('.changes-col')!.getBoundingClientRect();
          const w = (sel: string) => document.querySelector(sel)?.getBoundingClientRect().width ?? 0;
          return { col: col.width, input: w('.changes-col .commit-msg'), commit: w('.changes-col .commit-btn'), merge: w('.changes-col .merge-btn') };
        });
        const inner = fill.col - 1 - 24; // 左の線 1px と左右 12px
        expect(fill.input).toBeGreaterThanOrEqual(inner - 1);
        expect(fill.commit).toBeGreaterThanOrEqual(inner - 1);
        expect(fill.merge).toBeGreaterThanOrEqual(inner - 1);

        // Terminal の地が外枠いっぱい（余白で浮かせない）で、地の色が外枠と同じ
        const term = await page.evaluate(() => {
          const area = document.querySelector('.terminal-area')!;
          const host = area.querySelector('.xterm-host')!;
          const a = area.getBoundingClientRect();
          const h = host.getBoundingClientRect();
          const vp = area.querySelector('.xterm-viewport');
          return { dl: h.left - a.left, dr: a.right - h.right, db: a.bottom - h.bottom, hostPad: getComputedStyle(host).padding, areaBg: getComputedStyle(area).backgroundColor, termBg: vp ? getComputedStyle(vp).backgroundColor : '' };
        });
        expect(Math.abs(term.dl)).toBeLessThanOrEqual(1);
        expect(Math.abs(term.dr)).toBeLessThanOrEqual(1);
        expect(Math.abs(term.db)).toBeLessThanOrEqual(1);
        expect(term.termBg).toBe(term.areaBg);

        // 横スクロール 0
        const scroll = await page.evaluate(() => ({ doc: document.scrollingElement!.scrollWidth - document.scrollingElement!.clientWidth, view: (() => { const v = document.querySelector('.workspace-view')!; return v.scrollWidth - v.clientWidth; })() }));
        expect(scroll).toEqual({ doc: 0, view: 0 });
        expect(errors).toEqual([]);
      }, 90_000);
    }
  }

  for (const changesWidth of [240, 320]) {
    it(`Git の欄の幅 ${changesWidth}px でも崩れない`, async () => {
      await open(1024, 'dark', changesWidth);
      if (SHOTS) await page.locator('.changes-col').screenshot({ path: join(SHOTS, `git-panel-${changesWidth}.png`) });
      expect(await page.locator('.changes-col').evaluate((e) => Math.round(e.getBoundingClientRect().width))).toBe(changesWidth);
      expect(await overflowInPanel()).toEqual([]);
      const cut = await page.locator('.changes-col [role="radio"]').evaluateAll((els) => els.filter((e) => (e as HTMLElement).scrollWidth > (e as HTMLElement).clientWidth + 1).length);
      expect(cut).toBe(0);
    }, 90_000);
  }

  it('Merge の方式は ←→ で動き、変更の行は 30px（設計 9.9）で Stage の切り替えができる', async () => {
    await open(1440, 'dark');
    const ff = page.locator('.changes-col [role="radio"][data-value="ff"]');
    await ff.click();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => page.locator('.changes-col [role="radio"][data-value="merge"]').getAttribute('aria-checked')).toBe('true');
    expect(await page.evaluate(() => document.activeElement?.getAttribute('data-value'))).toBe('merge');
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => ff.getAttribute('aria-checked')).toBe('true');
    const rowH = await page.locator('.changes-col .chg-row').first().evaluate((e) => e.getBoundingClientRect().height);
    expect(rowH).toBe(30);
    // 未 Stage の README.md を Stage する
    const readme = page.locator('.changes-col .chg-row', { hasText: 'README.md' });
    await readme.getByRole('checkbox').click();
    await expect.poll(() => page.locator('.changes-col .chg-group', { hasText: 'Stage 済み' }).textContent()).toContain('2');
    expect(errors).toEqual([]);
  }, 90_000);

  it('左の木は見出し行に新規ファイルのアイコンボタン、行は 26px（設計 9.9）', async () => {
    await open(1440, 'light');
    const head = page.locator('.file-tree .side-head');
    await expect.poll(() => head.textContent()).toContain('ファイル');
    const btn = head.getByRole('button', { name: '新規ファイル' });
    expect(await btn.evaluate((e) => [e.getBoundingClientRect().width, e.getBoundingClientRect().height])).toEqual([24, 24]);
    const rowH = await page.locator('.file-tree .tree-item').first().evaluate((e) => e.getBoundingClientRect().height);
    expect(rowH).toBe(26);
  }, 90_000);
});
