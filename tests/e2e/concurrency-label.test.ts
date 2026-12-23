// 第5版U FR-3: 左下は「同時実行 n / 上限」。見本では demoState の作業中・入力待ち・要対応を数え、title に内訳を出す
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-concurrency-label-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: 同時実行の表記と見本の数え方', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const headers = { 'x-workbench': '1', authorization: `Bearer ${TOKEN}` };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-concurrency-label-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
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

  it('見本で左下の n が 作業中＋入力待ち＋要対応 に等しく、title に内訳が出る。表記は「同時実行 n / 上限」', async () => {
    const tasks = (await (await fetch(`${server.url}api/tasks`, { headers })).json()) as Array<{ status: string; state?: string }>;
    const live = tasks.filter((t) => t.status === 'active');
    const x = live.filter((t) => t.state === 'working').length;
    const y = live.filter((t) => t.state === 'waiting').length;
    const z = live.filter((t) => t.state === 'attention').length;
    expect(x + y + z).toBeGreaterThan(0);
    const conc = (await (await fetch(`${server.url}api/concurrency`, { headers })).json()) as { running: number; limit: number };
    const c = tasks.filter((t) => t.status === 'conflict').length; // 見本では競合中も数える
    expect(conc.running).toBe(x + y + z + c);

    await page.goto(`${server.url}?token=${TOKEN}`);
    const cap = page.locator('.sidebar .capacity');
    await cap.waitFor();
    await expect.poll(async () => (await cap.locator('.cap-l').innerText()).replace(/\s+/g, ' ').trim()).toBe(`同時実行 ${x + y + z + c} / ${conc.limit}`);
    const title = (await cap.getAttribute('title')) ?? '';
    expect(title).toContain(`作業中 ${x}・入力待ち ${y}・要対応 ${z}`);
  });
});
