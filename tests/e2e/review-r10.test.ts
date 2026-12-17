// 外部評価 第10回: 競合から Workspace への遷移と、要対応・作業中の Merge 禁止を実画面で測る
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-r10-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: review-r10 #1 #2', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;
  const tasks: Array<{ id: string; title: string; workspaceId: string; status: string; conflictFiles?: string[] }> = [];
  const byTitle = (t: string) => tasks.find((x) => x.title.includes(t))!;
  const open = async (path: string) => {
    await page.goto(server.url.replace(/\/$/, '') + path);
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-r10-')));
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

  it('r10-#1: 競合タスクで「Workspace で直す」をクリックすると Workspace 画面に着き対象ファイルが開く', async () => {
    const t = byTitle('ルーティングの見直し');
    await open(`/tasks/${t.id}`);
    await page.getByRole('button', { name: 'Workspace で直す' }).click();
    await page.waitForURL(/\/workspaces\//);
    const u = new URL(page.url());
    expect(u.pathname).toBe(`/workspaces/${encodeURIComponent(t.workspaceId)}`);
    expect(u.searchParams.get('file')).toBeTruthy();
    expect(await page.locator('.page-head').count()).toBeLessThanOrEqual(1);
    expect(await page.getByRole('button', { name: 'Workspace で直す' }).count()).toBe(0);
  });

  it('r10-#2: 要対応のタスク画面で Merge が無効になり理由が出る', async () => {
    await open(`/tasks/${byTitle('設定画面の保存ボタン').id}`);
    const merge = page.getByRole('button', { name: 'Merge', exact: true });
    await merge.waitFor();
    expect(await merge.isDisabled()).toBe(true);
    expect(await page.locator('.merge-reason').innerText()).toContain('Merge');
  });
});
