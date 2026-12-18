// 12/18 CEO「stats メニューをクリックすると画面がチラつく」: Stats は4つの API を別々に待って届くたびに描き直し、来るたびに骨組みから始めていた
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-statsflicker-token-0123456';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: Stats を開いたときのちらつき', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-statsflk-')));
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

  // 各フレームで、Stats の本文の主な塊の位置と骨組みの有無を記録する
  async function recordFrames(): Promise<Array<{ t: number; sk: boolean; layout: string }>> {
    await page.evaluate(() => {
      const w = window as unknown as { __frames: unknown[] };
      w.__frames = [];
      const t0 = performance.now();
      const tick = () => {
        const sk = !!document.querySelector('.stats-skeleton');
        const parts = ['.kind-chips', '.stats-wrap'].map((s) => { const e = document.querySelector(s); if (!e) return '-'; const b = e.getBoundingClientRect(); return `${Math.round(b.top)}:${Math.round(b.height)}`; });
        const text = (document.querySelector('.stats-wrap') as HTMLElement | null)?.innerText.length ?? 0;
        w.__frames.push({ t: Math.round(performance.now() - t0), sk, layout: parts.join(' ') + ' ' + text });
        if (performance.now() - t0 < 2500) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.getByRole('link', { name: 'Stats' }).first().click();
    await page.waitForTimeout(2800);
    return page.evaluate(() => (window as unknown as { __frames: Array<{ t: number; sk: boolean; layout: string }> }).__frames);
  }

  it('初めて開いたとき、骨組みの後は一度に描き、届くたびに塊が動かない', async () => {
    // 遅い API を再現する（本物のデータでは集計に時間がかかる）
    await page.route('**/api/stats/recommend**', async (r) => { await new Promise((ok) => setTimeout(ok, 400)); await r.continue().catch(() => undefined); });
    await page.goto(server.url);
    await page.locator('.group-head').first().waitFor();
    const frames = await recordFrames();
    await page.unroute('**/api/stats/recommend**');
    const after = frames.slice(frames.findIndex((f) => !f.sk && f.layout.split(' ')[1] !== '-'));
    const layouts = [...new Set(after.map((f) => f.layout))];
    expect(layouts, JSON.stringify(frames.map((f) => [f.t, f.sk, f.layout]))).toHaveLength(1);
  }, 60_000);

  it('2回目に開いたときは骨組みを出さず、すぐ前回の中身を出す', async () => {
    await page.goto(server.url);
    await page.locator('.group-head').first().waitFor();
    await page.getByRole('link', { name: 'Stats' }).first().click();
    await page.locator('.kind-chips').waitFor();
    await page.waitForTimeout(800);
    await page.getByRole('link', { name: 'Tasks' }).first().click();
    await page.locator('.group-head').first().waitFor();
    const frames = await recordFrames();
    expect(frames.filter((f) => f.sk)).toHaveLength(0);
    const layouts = [...new Set(frames.filter((f) => f.layout.split(' ')[1] !== '-').map((f) => f.layout))];
    expect(layouts, JSON.stringify(frames.map((f) => [f.t, f.layout]))).toHaveLength(1);
  }, 60_000);
});
