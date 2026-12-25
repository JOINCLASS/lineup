// 定額の値は費用と分離して「API 換算」「≈$」で出す。/stats・一覧・左下「今日」が API の集計と一致する。
// 1024・1440 × ライト・ダーク。全定額／API のみは /api/stats/models の応答を差し替えて作る。Chrome が無ければ skip
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';
import { settle, trackRequests } from './settle';

const TOKEN = 'e2e-billcons-token-0123456789';
const EQ_TITLE = 'API 換算（定額のため実際の支払いなし）';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

type Money = { amount: number; currency: string } | null;
type Row = { billing?: string; totalCost?: Money; apiEquivalentCost?: Money; [k: string]: unknown };
type TaskApi = { id: string; createdAt: string; billing?: string; cost?: Money; apiEquivalentCost?: Money };
type Sample = 'mixed' | 'allSub' | 'apiOnly';

/** 見本の作り方。全定額は全行を定額にし、API のみは定額の行を除く */
function transform(rows: Row[], sample: Sample): Row[] {
  // 見本の設定には単価が無く全行が定額になるので、定額は claude-max だけとして作り直す
  const isSub = (r: Row) => r.agentKind === 'claude' && r.model === 'claude-max';
  if (sample === 'mixed') return rows.map((r) => ({ ...r, billing: isSub(r) ? 'subscription' : 'api' }));
  if (sample === 'apiOnly') return rows.filter((r) => !isSub(r)).map((r) => ({ ...r, billing: 'api' }));
  return rows.map((r, i) => ({
    ...r,
    billing: 'subscription',
    totalCost: null,
    avgCost: null,
    apiEquivalentCost: r.apiEquivalentCost ?? r.totalCost ?? null,
    weightedTokensPerPass: 20_000 + i * 7_000,
  }));
}

describe.skipIf(!browser)('e2e: 定額は API 換算として費用と分離する', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  const ctxs: BrowserContext[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const api = (path: string) =>
    fetch(`${server.url}api${path}`, { headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1' } }).then((r) => r.json());

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-billcons-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
  }, 300_000);

  afterAll(async () => {
    for (const c of ctxs) await c.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  // 1 件ごとに閉じる（12 件分の文脈を最後まで開いたままにすると、負荷の高い全件の実行で遅くなり時間切れになった）
  afterEach(async () => {
    for (const c of ctxs.splice(0)) await c.close().catch(() => undefined);
  });

  const open = async (path: string, width: number, scheme: 'light' | 'dark', sample: Sample, errors: string[]): Promise<Page> => {
    const ctx = await browser!.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
    ctxs.push(ctx);
    await ctx.addInitScript((v) => { try { localStorage.setItem('lineup.theme', v); } catch { /* */ } }, scheme);
    const page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    trackRequests(page);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    await page.route('**/api/stats/models*', async (route) => {
      const res = await route.fetch();
      const rows = (await res.json()) as Row[];
      await route.fulfill({ response: res, json: transform(rows, sample) });
    });
    await page.goto(`${server.url}${path}?token=${TOKEN}`);
    return page;
  };
  const openStats = async (width: number, scheme: 'light' | 'dark', sample: Sample, errors: string[]) => {
    const page = await open('stats', width, scheme, sample, errors);
    await page.locator('.summary').waitFor();
    await page.waitForFunction(() => !document.body.innerText.includes('読み込み中'));
    await page.locator('.kind-chips .chip', { hasText: 'すべて' }).click();
    await settle(page);
    // 負荷が高いときに合計と図の描画が遅れても読み取りが空振りしないよう、出揃うまで待つ
    await page.locator('.summary .metric .v').first().waitFor();
    await page.locator('svg.scatter text.axis-title').first().waitFor();
    return page;
  };
  const metric = (page: Page, k: string) => page.locator('.summary .metric').filter({ has: page.locator('.k', { hasText: new RegExp(`^${k}$`) }) });
  const axisTitle = (page: Page) => page.locator('svg.scatter text.axis-title').first().evaluate((e) => e.textContent ?? '');
  const eqSum = (rows: Row[]) => rows.filter((r) => r.billing === 'subscription').reduce((n, r) => n + (r.apiEquivalentCost?.amount ?? 0), 0);

  for (const width of [1024, 1440]) {
    for (const scheme of ['light', 'dark'] as const) {
      const tag = `${width}px・${scheme}`;

      it(`${tag}: 全定額は「費用の合計」に定額の値を入れず、API 換算の合計（参考）と合格1件あたりのトークンを出し、横軸は重み付きトークン`, async () => {
        const errors: string[] = [];
        const page = await openStats(width, scheme, 'allSub', errors);
        const rows = transform((await api('/stats/models')) as Row[], 'allSub');
        expect(await metric(page, '費用の合計').count()).toBe(0);
        expect(await metric(page, '合格1件あたりの費用').count()).toBe(0);
        const eq = metric(page, 'API 換算の合計（参考）');
        expect(await eq.count()).toBe(1);
        expect((await eq.locator('.v').innerText()).trim()).toBe(`≈$${eqSum(rows).toFixed(2)}`);
        expect(await metric(page, '合格1件あたりのトークン').count()).toBe(1);
        expect(await axisTitle(page)).toContain('1件あたりの重み付きトークン');
        expect(await page.locator('[aria-label="横軸"]').count()).toBe(0); // 切り替えなし
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        expect(errors).toEqual([]);
      }, 90_000);

      it(`${tag}: API のみは費用の軸で、切り替えを出さない`, async () => {
        const errors: string[] = [];
        const apiOnly = await openStats(width, scheme, 'apiOnly', errors);
        expect(await metric(apiOnly, '費用の合計').count()).toBe(1);
        expect(await metric(apiOnly, 'API 換算の合計（参考）').count()).toBe(0);
        expect(await axisTitle(apiOnly)).toContain('平均費用');
        expect(await apiOnly.locator('[aria-label="横軸"]').count()).toBe(0);
        expect(errors).toEqual([]);
      }, 90_000);

      it(`${tag}: 混在は費用／トークンの切り替え（初期値は費用）`, async () => {
        const errors: string[] = [];
        const mixed = await openStats(width, scheme, 'mixed', errors);
        const rows = transform((await api('/stats/models')) as Row[], 'mixed');
        const apiTotal = rows.filter((r) => r.billing !== 'subscription').reduce((n, r) => n + (r.totalCost?.amount ?? 0), 0);
        expect((await metric(mixed, '費用の合計').locator('.v').innerText()).trim()).toBe(`$${apiTotal.toFixed(2)}`);
        expect((await metric(mixed, 'API 換算の合計（参考）').locator('.v').innerText()).trim()).toBe(`≈$${eqSum(rows).toFixed(2)}`);
        const sw = mixed.locator('[aria-label="横軸"]');
        expect(await sw.locator('[aria-pressed="true"]').innerText()).toContain('費用');
        expect(await axisTitle(mixed)).toContain('平均費用');
        await sw.getByRole('button', { name: /トークン/ }).click();
        await settle(mixed);
        expect(await sw.locator('[aria-pressed="true"]').innerText()).toContain('トークン');
        expect(await axisTitle(mixed)).toContain('1件あたりの重み付きトークン');
        expect(errors).toEqual([]);
      }, 90_000);

      it(`${tag}: 一覧の費用の列と左下「今日」で定額は ≈$ と title、数字は API と一致`, async () => {
        const errors: string[] = [];
        const page = await open('', width, scheme, 'mixed', errors);
        await page.locator('a.row').first().waitFor();
        const more = page.getByRole('button', { name: /もっと見る/ });
        if (await more.count()) await more.click();
        await settle(page);
        const tasks = (await api('/tasks')) as TaskApi[];
        const subs = tasks.filter((t) => t.billing === 'subscription' && !t.cost && t.apiEquivalentCost);
        expect(subs.length).toBeGreaterThan(0);
        for (const t of subs) {
          const cell = page.locator(`a.row[data-id="${t.id}"]`).locator('.cell.r.num').last();
          if (!(await cell.count())) continue; // 一覧に出ていない古い完了タスク
          // T2: 数字は CostDisplay の .cost-amount（title 付き）、下に小さい注記「API 換算の参考額」
          expect((await cell.locator('.cost-amount').innerText()).trim()).toBe(`≈$${t.apiEquivalentCost!.amount.toFixed(2)}`);
          expect(await cell.locator('.cost-amount').getAttribute('title')).toBe(EQ_TITLE);
        }
        expect(await page.locator(`a.row .cost-amount[title="${EQ_TITLE}"]`).count()).toBeGreaterThan(0);
        // API のタスクは従来どおり $（title に API 換算を付けない）
        const apiRow = tasks.find((t) => t.cost);
        if (apiRow) {
          const cell = page.locator(`a.row[data-id="${apiRow.id}"]`).locator('.cell.r.num').last();
          if (await cell.count()) {
            expect((await cell.innerText()).trim()).toBe(`$${apiRow.cost!.amount.toFixed(2)}`);
            expect(await cell.getAttribute('title')).not.toBe(EQ_TITLE);
          }
        }
        // 左下「今日」
        const today = (d: string) => new Date(d).toDateString() === new Date().toDateString();
        const mine = tasks.filter((t) => today(t.createdAt));
        const costSum = mine.reduce((n, t) => n + (t.cost?.amount ?? 0), 0);
        const eq = mine.reduce((n, t) => n + (t.billing === 'subscription' && !t.cost ? t.apiEquivalentCost?.amount ?? 0 : 0), 0);
        const foot = page.locator('.side-foot');
        // 1024 では左の欄が畳まれて「今日」の字が出ない。title には常に入る
        const capTitle = (await foot.locator('.capacity').getAttribute('title')) ?? '';
        if (costSum > 0) expect(capTitle).toContain(`今日 $${costSum.toFixed(2)}`);
        if (eq > 0) expect(capTitle).toContain(`≈$${eq.toFixed(2)}`);
        else expect(capTitle).not.toContain('≈');
        if (await foot.locator('.cap-l').isVisible()) {
          if (costSum > 0) expect(await foot.innerText()).toContain(`今日 $${costSum.toFixed(2)}`);
          if (eq > 0) expect((await foot.locator(`[title="${EQ_TITLE}"]`).innerText()).trim()).toContain(`≈$${eq.toFixed(2)}`);
          else expect(await foot.locator(`[title="${EQ_TITLE}"]`).count()).toBe(0);
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        expect(errors).toEqual([]);
      }, 90_000);
    }
  }
});
