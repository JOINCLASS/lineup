// 画面遷移時のちらつきと偽の表示: タスク画面は骨格を出し、左の欄は /api/repo と件数が届くまで偽の「repository」「0」を出さない
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-loadskel-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: 読み込み中の骨格表示', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-loadskel-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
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

  it('左の欄: 届く前は「repository」も「0」の件数も無く、届いた後は実際の名前と件数が出る', async () => {
    const delay = async (r: import('playwright-core').Route) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue().catch(() => undefined); };
    for (const p of ['**/api/repo', '**/api/tasks', '**/api/workspaces']) await page.route(p, delay);
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.locator('.sidebar').waitFor();
    await page.waitForTimeout(300);
    const before = await page.locator('.sidebar .titlebar, .sidebar .side-body').allInnerTexts();
    const text = before.join('\n');
    expect(text).not.toContain('repository');
    expect(await page.locator('.sidebar .nav-item .count').allInnerTexts()).not.toContain('0');
    for (const p of ['**/api/repo', '**/api/tasks', '**/api/workspaces']) await page.unroute(p, delay);
    await page.locator('.sidebar .nav-item .count').first().waitFor();
    const name = (await page.locator('.sidebar .repo-name').innerText()).trim();
    expect(name).not.toBe('');
    expect(name).not.toBe('repository');
    const counts = await page.locator('.sidebar .nav-item .count').allInnerTexts();
    expect(counts.length).toBeGreaterThan(0);
    expect(Number(counts[0])).toBeGreaterThan(0);
  }, 60_000);

  it('タスク画面: 遷移の 120ms 後にパンくず・.task-head・.diff-skeleton があり、本文が「読み込み中…」だけではない', async () => {
    await page.goto(server.url);
    await page.locator('a.side-task, .row a').first().waitFor();
    const href = await page.locator('a.side-task').first().getAttribute('href');
    expect(href).toMatch(/^\/tasks\//);
    const delay = async (r: import('playwright-core').Route) => { await new Promise((ok) => setTimeout(ok, 800)); await r.continue().catch(() => undefined); };
    await page.route('**/api/tasks/**', delay);
    await page.route('**/api/workspaces/**', delay);
    await page.locator(`a.side-task[href="${href}"]`).click();
    await page.waitForTimeout(120);
    expect(await page.locator('.task-head').count()).toBe(1);
    expect(await page.locator('.crumb').count()).toBe(1);
    expect(await page.locator('.diff-skeleton').count()).toBe(1);
    const body = (await page.locator('main').innerText()).trim();
    expect(body).not.toBe('読み込み中…');
    await page.unroute('**/api/tasks/**', delay);
    await page.unroute('**/api/workspaces/**', delay);
    await page.locator('.task-grid').waitFor();
  }, 60_000);

  it('エラーなし: console error・pageerror・エラートーストが無い', async () => {
    expect(errors).toEqual([]);
    expect(await page.locator('[role="alert"].toast, .toast.error, .toast-error').count()).toBe(0);
  });
});
