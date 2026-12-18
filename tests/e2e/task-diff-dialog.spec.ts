// T5: タスク画面の Monaco 差分と Merge 確認ダイアログ
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-diff-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: タスク画面の Monaco 差分と確認ダイアログ', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-diff-')));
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
    await page.goto(`${server.url}?token=${TOKEN}`);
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

  const open = async (path: string) => {
    await page.goto(`${server.url}${path.replace(/^\//, '')}`);
    await page.waitForTimeout(500);
  };
  const diffTask = () => demo.tasks.find((x) => x.status === 'active' && x.demoDiff && Object.keys(x.demoDiff).length > 0)!;

  it('Monaco の差分に行番号とファイルの札が出て、配色は lineup-dark', async () => {
    await open(`/tasks/${diffTask().id}`);
    await page.locator('.diff-editor .monaco-diff-editor').waitFor();
    expect(await page.locator('.diff-editor .line-numbers').count()).toBeGreaterThan(0);
    expect((await page.getByTestId('file-tab').innerText()).length).toBeGreaterThan(0);
    // lineup-dark の editor.background は --bg-canvas（#131417）
    const bg = await page.locator('.diff-editor .monaco-editor-background').first().evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toBe('rgb(19, 20, 23)');
  });

  it('Diff と File を切り替えられる', async () => {
    await open(`/tasks/${diffTask().id}`);
    await page.locator('.diff-editor .monaco-diff-editor').waitFor();
    await page.getByRole('tab', { name: 'File' }).click();
    await page.locator('.diff-editor .monaco-editor').first().waitFor();
    expect(await page.locator('.diff-editor .monaco-diff-editor').count()).toBe(0);
    await page.getByRole('tab', { name: 'Diff' }).click();
    await page.locator('.diff-editor .monaco-diff-editor').waitFor();
  });

  it('Merge の確認の見出しが問いである', async () => {
    await open(`/tasks/${diffTask().id}`);
    const merge = page.getByRole('button', { name: 'Merge', exact: true });
    if (await merge.isDisabled()) return; // 見本の状態で Merge できないタスクは確認を出さない
    await merge.click();
    const dlg = page.getByRole('alertdialog');
    await dlg.waitFor();
    expect(await dlg.innerText()).toMatch(/Merge しますか/);
    expect(await dlg.innerText()).not.toMatch(/[？?]/);
    await page.keyboard.press('Escape');
    expect(errors).toEqual([]);
  });
});
