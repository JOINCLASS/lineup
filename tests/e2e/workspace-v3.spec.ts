// T4: Workspace の上の帯は v3 の変数（他画面と同じ高さ・色）、details なし、見本 Terminal にユーザー名・ホスト名を出さない
import { hostname, tmpdir, userInfo } from 'node:os';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-wsv3-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: Workspace 画面の v3 部品', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-wsv3-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.waitForTimeout(500);
    await page.goto(`${server.url}workspaces`);
    await page.waitForTimeout(500);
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

  it('上の帯の高さ・罫線の色が他画面の見出しと一致し、details が無い', async () => {
    const measure = (sel: string) =>
      page.locator(sel).first().evaluate((e) => ({ h: e.getBoundingClientRect().height, line: getComputedStyle(e).borderBottomColor }));
    await page.locator('.page-head').first().waitFor({ state: 'visible' });
    const head = await measure('.page-head');
    await page.locator('td.ws-name a').first().click();
    await page.locator('.ws-bar').waitFor({ state: 'visible' });
    expect(await measure('.ws-bar')).toEqual(head);
    expect(await page.locator('details').count()).toBe(0);
  });

  it('見本の Terminal にユーザー名・ホスト名が出ない', async () => {
    await page.locator('.terminal-area .xterm-helper-textarea').first().waitFor({ state: 'attached' });
    await page.waitForTimeout(2500);
    const text = await page.locator('.terminal-area .xterm-rows').first().innerText();
    expect(text).not.toContain(userInfo().username);
    expect(text).not.toContain(hostname().split('.')[0]);
    expect(errors).toEqual([]);
  });
});
