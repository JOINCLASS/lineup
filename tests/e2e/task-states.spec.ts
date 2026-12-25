// T3: Workspace への遷移と、完了・競合・停止のタスク画面の整合
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { meaningfulLine } from '../../src/shared/task';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-states-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: タスク画面の状態別表示と Workspace 遷移', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-states-')));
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

  it('「Workspace で開く」でそのタスクの Workspace 画面に遷移する', async () => {
    const t = demo.tasks.find((x) => x.status === 'active' && x.demoDiff && Object.keys(x.demoDiff).length > 0)!;
    await open(`/tasks/${t.id}`);
    await page.getByRole('link', { name: 'Workspace で開く' }).first().click();
    await page.waitForURL(new RegExp(`/workspaces/${t.workspaceId}`));
    expect(new URL(page.url()).pathname).toBe(`/workspaces/${t.workspaceId}`);
  });

  it('Workspaces の行を押すとその Workspace 画面に遷移する', async () => {
    const t = demo.tasks.find((x) => x.status === 'active')!;
    await open('/workspaces');
    await page.locator('td.ws-name a', { hasText: t.title }).first().click();
    await page.waitForURL(new RegExp(`/workspaces/${t.workspaceId}`));
  });

  it('競合タスクの競合件数と帯のファイル名が一致する', async () => {
    const t = demo.tasks.find((x) => x.status === 'conflict')!;
    await open(`/tasks/${t.id}`);
    const band = page.locator('.band.conflict');
    const text = await band.innerText();
    expect(text).toMatch(new RegExp(`残り ${t.conflictFiles!.length} ファイル|${t.conflictFiles!.length} 件`));
    for (const f of t.conflictFiles!) expect(text).toContain(f);
  });

  it('完了タスクの差分件数と表示ファイル数が一致する', async () => {
    const t = demo.tasks.find((x) => x.status === 'completed')!;
    await open(`/tasks/${t.id}`);
    const n = await page.locator('ul.files li').count();
    const expected = t.finalDiff?.filesChanged ?? t.finalDiff?.files?.length ?? 0;
    expect(n).toBe(expected);
  });

  it('停止タスクに終了コードと最後の出力が表示される', async () => {
    const t = demo.tasks.find((x) => x.demoExitCode !== undefined)!;
    await open(`/tasks/${t.id}`);
    const band = page.locator('.band.stopped');
    expect(await band.innerText()).toContain(`終了コード ${t.demoExitCode}`);
    expect(await band.innerText()).toContain(meaningfulLine(t.demoLastOutput!));
    expect(errors).toEqual([]);
  });
});
