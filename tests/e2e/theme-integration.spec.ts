// 第5版L T8: 統合確認。本物の依存（サーバー・ビルド済み画面・Chrome）で、設定変更から全画面・エディタ面・比較画像までを通す
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-theme-integration-token-0123456789';
const SHOTS = join(process.cwd(), 'docs', 'screenshots', 'light');
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: テーマ統合（設定→全画面→エディタ面→比較画像）', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  const hook = (p: Page) => {
    p.setDefaultTimeout(20_000);
    p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    p.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-theme-int-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
    page = await ctx.newPage();
    hook(page);
    await page.goto(`${server.url}?token=${TOKEN}`);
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

  const theme = (p: Page = page) => p.evaluate(() => document.documentElement.getAttribute('data-theme'));
  const group = (p: Page = page) => p.getByRole('group', { name: '外観' });
  const openGeneral = async (p: Page = page) => {
    await p.goto(`${server.url}settings/general`);
    await p.getByRole('heading', { name: '外観' }).waitFor();
  };
  const choose = async (label: 'System' | 'Light' | 'Dark') => {
    await openGeneral();
    await group().getByRole('button', { name: label }).click();
  };

  type Case = { name: string; path: string; act?: (p: Page) => Promise<void> };
  const cases = (): Case[] => {
    const by = (f: (t: LineupDemo['tasks'][number]) => boolean) => demo.tasks.find(f)!;
    const openWs = async (p: Page) => { await p.locator('td.ws-name a').first().click(); await p.locator('.ws-bar').waitFor({ state: 'visible' }); };
    return [
      { name: 'home', path: '/' },
      { name: 'new-task', path: '/?compose=1' },
      { name: 'task-working', path: `/tasks/${by((t) => t.status === 'active').id}` },
      { name: 'task-conflict', path: `/tasks/${by((t) => t.status === 'conflict').id}` },
      { name: 'task-completed', path: `/tasks/${by((t) => t.status === 'completed').id}` },
      { name: 'task-stopped', path: `/tasks/${by((t) => t.demoExitCode !== undefined).id}` },
      { name: 'stats', path: '/stats' },
      { name: 'workspaces', path: '/workspaces' },
      { name: 'workspace', path: '/workspaces', act: openWs },
      ...['general', 'agents', 'tasks', 'config-files', 'keys'].map((s) => ({ name: `settings-${s}`, path: `/settings/${s}` })),
      { name: 'help-keys', path: '/', act: async (p: Page) => { await p.keyboard.press('?'); await p.locator('.shortcut-help').waitFor(); } },
      { name: 'command-k', path: '/', act: async (p: Page) => { await p.keyboard.press('Meta+k'); await p.waitForTimeout(300); } },
    ];
  };

  const visit = async (p: Page, c: Case, w: number) => {
    await p.setViewportSize({ width: w, height: 900 });
    await p.goto(`${server.url}${c.path.replace(/^\//, '')}`);
    await p.waitForLoadState('networkidle').catch(() => undefined);
    await p.waitForTimeout(300);
    if (c.act) { await c.act(p); await p.waitForTimeout(200); }
  };

  // 暗い無彩色の面（幕・エディタ面を除く）と横スクロールを測る
  const darkSurfaces = (p: Page) => p.evaluate(() => {
    const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    const lum = (c: number[]) => 0.2126 * lin(c[0]!) + 0.7152 * lin(c[1]!) + 0.0722 * lin(c[2]!);
    const parse = (s: string): number[] => {
      const m = s.match(/rgba?\(([^)]+)\)/);
      if (!m) return [0, 0, 0, 0];
      const q = m[1]!.split(/[ ,/]+/).filter(Boolean).map(Number);
      return [q[0]!, q[1]!, q[2]!, q[3] ?? 1];
    };
    const mix = (f: number[], b: number[]) => [0, 1, 2].map((i) => f[i]! * f[3]! + b[i]! * (1 - f[3]!)).concat(1);
    const bgOf = (el: Element) => {
      const chain: number[][] = [];
      for (let e: Element | null = el; e; e = e.parentElement) chain.push(parse(getComputedStyle(e).backgroundColor));
      let acc = [255, 255, 255, 1];
      for (const c of chain.reverse()) if (c[3]! > 0) acc = mix(c, acc);
      return acc;
    };
    const skip = (el: Element) => !!el.closest('.xterm, .monaco-editor, .monaco-diff-editor, .overlay-layer, .modal-backdrop, .config-trust-backdrop, canvas');
    const dark: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || skip(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const eb = bgOf(el);
      if (parse(cs.backgroundColor)[3]! >= 0.5 && lum(eb) < 0.2 && Math.max(...eb.slice(0, 3)) - Math.min(...eb.slice(0, 3)) < 40) dark.push(el.tagName.toLowerCase() + '.' + String((el as HTMLElement).className).split(' ')[0]);
    }
    return { dark: [...new Set(dark)], hscroll: document.documentElement.scrollWidth > window.innerWidth, bodyLum: lum(bgOf(document.body)) };
  });

  it('General で Light を選ぶと全画面がライトで表示され、暗い面が残らない', async () => {
    await choose('Light');
    expect(await theme()).toBe('light');
    expect(await group().getByRole('button', { name: 'Light' }).getAttribute('aria-pressed')).toBe('true');
    for (const c of cases()) {
      await visit(page, c, 1440);
      expect(await theme(), c.name).toBe('light');
      const s = await darkSurfaces(page);
      expect(s.dark, c.name + ' 暗い面').toEqual([]);
      expect(s.bodyLum, c.name + ' 背景').toBeGreaterThan(0.5);
    }
  }, 240_000);

  it('System は emulateMedia に開いたまま追従し、Light／Dark の明示は再読み込み後も保持される', async () => {
    await choose('System');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
    await page.emulateMedia({ colorScheme: 'light' });
    await page.reload();
    await page.getByRole('heading', { name: '外観' }).waitFor();
    expect(await theme()).toBe('light');
    expect(await group().getByRole('button', { name: 'System' }).getAttribute('aria-pressed')).toBe('true');
    // 明示した Dark は OS がライトでも保持される
    await group().getByRole('button', { name: 'Dark' }).click();
    await page.reload();
    await page.getByRole('heading', { name: '外観' }).waitFor();
    expect(await theme()).toBe('dark');
    await page.emulateMedia({ colorScheme: 'dark' });
  }, 120_000);

  it('タスク画面の diff・terminal と Workspace の editor を開いたまま切り替えると、即時に背景と文字色が変わる', async () => {
    await choose('System');
    const diffPage = await ctx.newPage();
    hook(diffPage);
    const t = demo.tasks.find((x) => x.status === 'active' && x.demoDiff && Object.keys(x.demoDiff).length > 0)!;
    await diffPage.goto(`${server.url}tasks/${t.id}?token=${TOKEN}`);
    await diffPage.locator('.diff-editor .monaco-diff-editor').waitFor();
    await page.goto(`${server.url}workspaces`);
    await page.locator('td.ws-name a').first().click();
    await page.locator('.ws-bar').waitFor({ state: 'visible' });
    await page.locator('.tree-item').first().click();
    // .md が最初に開くと既定はプレビューなので、ソースへ切り替える
    await page.locator('.md-bar').getByRole('button', { name: 'ソース' }).click({ timeout: 3000 }).catch(() => undefined);
    await page.locator('.monaco-editor .monaco-editor-background').first().waitFor();
    await page.locator('.xterm-scrollable-element').first().waitFor();

    const snap = async () => ({
      editorBg: await page.evaluate(() => getComputedStyle(document.querySelector('.monaco-editor-background')!).backgroundColor),
      termBg: await page.evaluate(() => getComputedStyle(document.querySelector('.xterm-scrollable-element')!).backgroundColor),
      editorFg: await page.evaluate(() => getComputedStyle(document.querySelector('.view-line span span, .view-line span')!).color),
      termFg: await page.evaluate(() => getComputedStyle(document.querySelector('.xterm-rows')!).color),
      diffBg: await diffPage.evaluate(() => getComputedStyle(document.querySelector('.diff-editor .monaco-editor-background')!).backgroundColor),
    });
    const set = async (s: 'light' | 'dark') => {
      await Promise.all([page.emulateMedia({ colorScheme: s }), diffPage.emulateMedia({ colorScheme: s })]);
      await page.waitForFunction((v) => document.documentElement.getAttribute('data-theme') === v, s);
      await page.waitForTimeout(500);
    };
    await set('dark');
    const before = await snap();
    await page.evaluate(() => { (window as unknown as { __n: Element }).__n = document.querySelector('.monaco-editor')!; });
    await set('light');
    const after = await snap();
    expect(after.editorBg).not.toBe(before.editorBg);
    expect(after.termBg).not.toBe(before.termBg);
    expect(after.diffBg).not.toBe(before.diffBg);
    expect(after.editorFg).not.toBe(before.editorFg);
    expect(after.termFg).not.toBe(before.termFg);
    expect(await page.evaluate(() => (window as unknown as { __n: Element }).__n === document.querySelector('.monaco-editor'))).toBe(true);
    await diffPage.close();
    await page.emulateMedia({ colorScheme: 'dark' });
  }, 180_000);

  // 全画面の撮影と比較画像の書き出し（docs/screenshots/light/）。全件の実行で最も重いテストのため、撮り直すときだけ動かす（npm run screenshots:light）。
  // 各画面のテーマ・暗い面・文字の対比・横スクロールは theme-screens-a（ホーム・タスク）と theme-screens-b（その他）が 1024・1440 で毎回検査する。
  it.runIf(process.env.LINEUP_SHOTS === '1')('1024・1440 でライト／ダークの全画面を撮り、並べた比較画像を docs/screenshots/light/ に保存する。横スクロール 0', async () => {
    mkdirSync(SHOTS, { recursive: true });
    // 幅ごとに別 context（localStorage が別）で並列に撮る
    const run = async (w: number) => {
      const wctx = await browser!.newContext({ viewport: { width: w, height: 900 } });
      const shot = await wctx.newPage();
      hook(shot);
      await shot.goto(`${server.url}?token=${TOKEN}`);
      for (const c of cases()) {
        const png: Record<string, Buffer> = {};
        for (const t of ['light', 'dark'] as const) {
          // 保存値（localStorage のミラー）を切り替えてから開く
          await shot.evaluate((v) => localStorage.setItem('lineup.theme', v), t);
          await visit(shot, c, w);
          expect(await theme(shot), c.name + ' ' + t).toBe(t);
          expect((await darkSurfaces(shot)).hscroll, c.name + ' ' + t + ' ' + w + ' 横スクロール').toBe(false);
          png[t] = await shot.screenshot();
        }
        writeFileSync(join(SHOTS, c.name + '-light-' + w + '.png'), png.light!);
        writeFileSync(join(SHOTS, c.name + '-dark-' + w + '.png'), png.dark!);
        const cmp = await wctx.newPage();
        const src = (b: Buffer) => 'data:image/png;base64,' + b.toString('base64');
        await cmp.setViewportSize({ width: w * 2 + 8, height: 900 });
        await cmp.setContent('<body style="margin:0;display:flex;gap:8px;background:#888"><img style="width:50%" src="' + src(png.light!) + '"><img style="width:50%" src="' + src(png.dark!) + '"></body>');
        writeFileSync(join(SHOTS, c.name + '-compare-' + w + '.png'), await cmp.screenshot());
        await cmp.close();
      }
      await wctx.close();
    };
    await Promise.all([run(1024), run(1440)]);
    expect(readFileSync(join(SHOTS, 'settings-general-compare-1440.png')).length).toBeGreaterThan(1000);
  }, 600_000);

  it('全画面で console error・pageerror が出ない', () => {
    expect(errors).toEqual([]);
  });
});
