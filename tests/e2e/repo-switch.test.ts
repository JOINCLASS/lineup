// 12/18 CEO「workspace のセレクトアイコンをクリックしても反応しない」: 左上のリポジトリ名の ⌄ は飾りで、押しても何も起きなかった
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-reposwitch-token-012345678';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: 左上のリポジトリの切り替え', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-reposw-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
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

  async function withBridge(recent: string[]) {
    const c = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    await c.addInitScript((list) => {
      const w = window as unknown as { __opened: Array<string | null>; lineupElectron: unknown };
      w.__opened = [];
      w.lineupElectron = {
        setTheme() {},
        listRepos: async () => ({ current: list[0], recent: list }),
        openRepo: (p?: string) => { w.__opened.push(p ?? null); },
      };
    }, recent);
    const p = await c.newPage();
    p.setDefaultTimeout(20_000);
    await p.goto(server.url);
    await p.locator('.titlebar .repo-switch').waitFor();
    return { c, p };
  }

  it('アプリでは押すとメニューが開き、最近のリポジトリへ切り替え・フォルダを選んで開ける', async () => {
    const { c, p } = await withBridge(['/work/demo-repo', '/work/other-app']);
    const sw = p.getByRole('button', { name: /リポジトリ: .*（切り替え）/ });
    await sw.click();
    const menu = p.getByRole('menu', { name: 'リポジトリ' });
    await menu.waitFor();
    const items = menu.getByRole('menuitem');
    await expect.poll(() => items.count()).toBe(3);
    expect(await items.nth(0).getAttribute('aria-current')).toBe('true');
    await expect.poll(() => p.evaluate(() => document.activeElement?.getAttribute('role'))).toBe('menuitem');
    // メニューは窓の中に収まり、左の欄から始まる
    const box = (await menu.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1440);
    // ↓ で次の行、Enter で別のリポジトリへ
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('Enter');
    await expect.poll(() => p.evaluate(() => (window as unknown as { __opened: unknown[] }).__opened)).toEqual(['/work/other-app']);
    expect(await menu.count()).toBe(0);
    // 「リポジトリを開く…」はフォルダを選ぶダイアログ（引数なし）
    await sw.click();
    await menu.getByRole('menuitem', { name: /リポジトリを開く/ }).click();
    await expect.poll(() => p.evaluate(() => (window as unknown as { __opened: unknown[] }).__opened)).toEqual(['/work/other-app', null]);
    // Esc で閉じ、フォーカスは元のボタンへ戻る
    await sw.click();
    await menu.waitFor();
    await p.keyboard.press('Escape');
    expect(await menu.count()).toBe(0);
    expect(await p.evaluate(() => document.activeElement?.classList.contains('repo-switch'))).toBe(true);
    // 外を押しても閉じる
    await sw.click();
    await menu.waitFor();
    await p.mouse.click(800, 500);
    expect(await menu.count()).toBe(0);
    await c.close();
  }, 60_000);

  it('Web 単体（切り替えが無い）では押せる見た目にしない', async () => {
    await page.goto(server.url);
    await page.locator('.titlebar .repo-switch').waitFor();
    const m = await page.evaluate(() => {
      const el = document.querySelector('.titlebar .repo-switch')!;
      return { tag: el.tagName, chevron: !!el.querySelector('svg'), cursor: getComputedStyle(el).cursor };
    });
    expect(m).toEqual({ tag: 'DIV', chevron: false, cursor: 'default' });
  }, 60_000);
});
