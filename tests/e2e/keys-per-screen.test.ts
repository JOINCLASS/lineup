// 画面ごとのキー表と Agent 絞り込みメニューの閉じ方
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-keys-screen-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: 画面ごとのキー表', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  let wsId: string;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-keysscreen-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    wsId = demo.workspaces[demo.tasks.find((t) => t.status === 'active' && demo.workspaces[t.id])!.id].id;
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.locator('.sidebar').waitFor();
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

  const agentBtn = () => page.locator('.head-actions button[aria-haspopup="listbox"]').first();
  const menu = () => page.locator('[role="listbox"][aria-label="Agent"]');
  const home = async () => {
    await page.goto(server.url);
    await page.locator('.sidebar').waitFor();
    await agentBtn().waitFor();
  };
  const keyTexts = async () => (await page.locator('.shortcut-help td').allInnerTexts()).map((s) => s.replace(/\s+/g, ''));

  it('ホームの ? に C・/・↵・⌘K があり ⌘S・⌘P・⌘⇧F が無い', async () => {
    await home();
    await page.keyboard.press('?');
    await page.locator('.shortcut-help').waitFor();
    const t = (await keyTexts()).join('|');
    for (const k of ['C', '/', '↵', '⌘K']) expect(t).toContain(k);
    for (const k of ['⌘S', '⌘P', '⌘⇧F']) expect(t).not.toContain(k);
  });

  it('Workspace 画面の ? に ⌘S 等がある', async () => {
    await page.goto(`${server.url}workspaces/${wsId}`);
    await page.locator('.ws-bar').waitFor();
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('?');
    await page.locator('.shortcut-help').waitFor();
    const t = (await keyTexts()).join('|');
    for (const k of ['⌘S', '⌘P', '⌘⇧F']) expect(t).toContain(k);
  });

  it('Agent 絞り込みメニューは Esc で閉じる', async () => {
    await home();
    await agentBtn().click();
    await menu().waitFor();
    await page.keyboard.press('Escape');
    expect(await menu().count()).toBe(0);
  });

  it('Agent 絞り込みメニューは外側クリックで閉じる', async () => {
    await home();
    await agentBtn().click();
    await menu().waitFor();
    await page.mouse.click(5, 5);
    expect(await menu().count()).toBe(0);
  });

  it('メニューを開いたまま ⌘K と ? を押すと、メニューが閉じてダイアログが開く', async () => {
    const cases: Array<[string, string]> = [
      ['Control+k', '[role="combobox"][aria-label="操作・タスクを検索"]'],
      ['?', '.shortcut-help'],
    ];
    for (const [press, dialog] of cases) {
      await home();
      await agentBtn().click();
      await menu().waitFor();
      await page.keyboard.press(press);
      await page.locator(dialog).waitFor();
      expect(await menu().count()).toBe(0);
    }
  });
});
