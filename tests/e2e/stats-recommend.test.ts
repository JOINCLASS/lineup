// Stats の「種類ごとの推奨」の表が GET /api/stats/recommend と同じ推奨を表示し、全画面で console error が 0 件であること。Chrome が無ければ skip
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-statsrec-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: Stats の推奨と console error', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const api = (path: string) =>
    fetch(`${server.url}api${path}`, { headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1' } }).then((r) => r.json());

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-statsrec-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    // favicon も含めて 1 件も許さない
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()} (${m.location().url ?? ''})`);
    });
    page.on('response', (r) => {
      if (r.status() === 404) errors.push(`404: ${r.url()}`);
    });
    await page.goto(`${server.url}?token=${TOKEN}`);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  it('推奨の表が API の推奨と同じで、「推奨なし」にならず、散布図の推奨の点とも一致する', async () => {
    const rec = (await api(`/stats/recommend?kind=${encodeURIComponent('不具合修正')}`)) as { recommendation: { agentKind: string; model: string } | null };
    expect(rec.recommendation).toMatchObject({ agentKind: 'claude', model: 'sonnet' });
    await page.goto(`${server.url}stats`);
    await page.locator('.kind-cell', { hasText: '不具合修正' }).first().waitFor();
    // 推奨の取得が終わるのを待つ
    await page.waitForFunction(() => !!document.querySelector('.table .agent'));
    const row = page.locator('tr', { has: page.locator('.kind-cell', { hasText: '不具合修正' }) }).first();
    const text = await row.innerText();
    expect(text).not.toContain('推奨なし');
    expect(text).toContain('Claude Code');
    expect(text).toContain('sonnet');
    // 見本データは各種類に 4 組合せあるため、「費用と合格率」の図が出て、1 文表示（組み合わせ 1 つのとき）は出ない
    expect(await page.locator('svg.scatter').count()).toBeGreaterThan(0);
    expect(await page.locator('.chart-one').count()).toBe(0);
  }, 60_000);

  it('1024 幅で上の帯が 48px に収まり横スクロールが無く、期間は選択の箱で、種類と期間がアドレスに残り再読込で戻る', async () => {
    await page.setViewportSize({ width: 1024, height: 700 });
    await page.goto(`${server.url}stats`);
    await page.locator('.page-head .select.sm').waitFor();
    const head = await page.locator('.page-head').boundingBox();
    expect(head!.height).toBeLessThanOrEqual(48);
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    expect(o.sw).toBeLessThanOrEqual(o.cw);
    // 種類のチップはすべて帯の中（上にはみ出さない）
    for (const b of await page.locator('.page-head .chip').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top))) expect(b).toBeGreaterThanOrEqual(head!.y);
    await page.locator('.page-head .select-trigger').click();
    await page.locator('.select-list li', { hasText: '7日' }).click();
    await page.waitForFunction(() => location.search.includes('range=7d'));
    await page.locator('.page-head .chip', { hasText: '機能追加' }).click();
    await page.waitForFunction(() => location.search.includes('kind=%E6%A9%9F%E8%83%BD%E8%BF%BD%E5%8A%A0'));
    await page.reload();
    await page.locator('.page-head .select-trigger').waitFor();
    expect(await page.locator('.page-head .select-trigger').innerText()).toContain('7日');
    expect(await page.locator('.page-head .chip[aria-pressed="true"]').innerText()).toContain('機能追加');
    await page.setViewportSize({ width: 1440, height: 900 });
  }, 60_000);

  it('全画面で console error・404 が 0 件', async () => {
    for (const p of ['/', `/tasks/${demo.tasks[4].id}`, '/stats', '/workspaces', '/settings/agents']) {
      await page.goto(`${server.url}${p.replace(/^\//, '')}`);
      await page.waitForTimeout(1000);
    }
    const res = await page.request.get(`${server.url}favicon.ico`);
    expect(res.status()).toBe(200);
    expect(errors).toEqual([]);
  }, 60_000);
});
