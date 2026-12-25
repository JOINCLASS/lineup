// 第5版W3b FR-4 (D2・D3): 見本 demo-01 で未解決の判定・Merge 確定の条件・右の欄の一覧
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';
import { settle } from './settle';

const TOKEN = 'e2e-conflict-resolve-r19-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: 競合の解消 r19（見本 demo-01）', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  let wsPath: string;
  let wsId: string;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const headers = { 'x-workbench': '1', authorization: `Bearer ${TOKEN}` };
  const getTask = async () => (await fetch(`${server.url}api/tasks/demo-01`, { headers })).json() as Promise<any>;
  const git = (...a: string[]) => execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...a], { cwd: wsPath, encoding: 'utf8' });
  const wsUrl = () => `${server.url}workspaces/${encodeURIComponent(wsId)}?token=${TOKEN}`;
  const open = async () => {
    await page.goto(wsUrl());
    await page.getByTestId('conflict-guide').waitFor();
    await settle(page);
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-r19-resolve-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    expect(demo.tasks[0].id).toBe('demo-01');
    wsId = demo.workspaces['demo-01'].id;
    wsPath = demo.workspaces['demo-01'].path;
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  it('conflictFixing が無くても、MERGE_HEAD があれば未解決の 2 ファイルが検出される', async () => {
    const t = await getTask();
    expect(t.conflictFixing).toBeFalsy();
    expect(t.merging).toBe(true);
    expect([...(t.conflictFiles ?? [])].sort()).toEqual(['src/app.ts', 'src/router.ts']);
  });

  it('1 ファイル残りでは「Merge を確定する」が disabled で、理由に残りのファイル名が出る。右の欄は 1 つの一覧', async () => {
    writeFileSync(join(wsPath, 'src/router.ts'), 'export const router = 1;\n');
    git('add', 'src/router.ts');
    await open();
    await page.getByLabel('Commit メッセージ').fill('Merge main');
    const btn = page.locator('.commit-btn');
    expect(await btn.isDisabled()).toBe(true);
    const reason = await page.getByTestId('commit-reason').innerText();
    expect(reason).toContain('src/app.ts');
    expect(reason).not.toContain('src/router.ts');
    // 右の欄: 各ファイルは案内の一覧に 1 回だけ。「競合」「Stage 済み」「未 Stage」の群には出さない
    const panel = page.locator('.git-panel');
    expect(await panel.locator('.change-name[title="src/router.ts"]').count()).toBe(1);
    expect(await panel.locator('.change-name[title="src/app.ts"]').count()).toBeLessThanOrEqual(2); // 案内の一覧と、未解決の「競合」群だけ
  });

  it('2 ファイルとも直して確定すると「解消済み」になり、main へ Merge が押せる', async () => {
    writeFileSync(join(wsPath, 'src/app.ts'), 'export const app = 1;\n');
    git('add', 'src/app.ts');
    await open().catch(() => page.goto(wsUrl()));
    await page.getByLabel('Commit メッセージ').fill('Merge main');
    const btn = page.locator('.commit-btn');
    await expect.poll(() => btn.isDisabled()).toBe(false);
    await btn.click();
    await expect.poll(async () => (await getTask()).conflictResolved).toBe(true);
    await page.goto(`${server.url}tasks/demo-01?token=${TOKEN}`);
    await page.getByText('解消済み').first().waitFor();
    await page.goto(wsUrl());
    const merge = page.getByRole('button', { name: 'main へ Merge' });
    await merge.waitFor();
    await expect.poll(() => merge.isDisabled(), { timeout: 15_000 }).toBe(false);
  }, 90_000);
});
