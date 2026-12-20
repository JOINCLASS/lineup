// Stats 図: 名前（text）同士・名前と他の円が交差しない。同座標のまとめ名はモデルごとに件数を数える
// 1024・1440 × ライト・ダーク。見本と、同値 3 点以上・同座標 2 点のデータ。Chrome が無ければ skip
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';
import { settle, trackRequests } from './settle';

const TOKEN = 'e2e-statslbl-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

type Row = Record<string, unknown>;
type Sample = 'demo' | 'crowded';

/** 同値 3 点以上（0.2 / 0.8）と、同座標 2 点（gemini-2.5-pro 3件 · gpt-5 2件）を含むデータ */
function crowded(tpl: Row): Row[] {
  const mk = (agentKind: string, model: string, count: number, cost: number, pass: number): Row => ({
    ...tpl, agentKind, model, count, billing: 'api', passRate: pass, completionRate: 1,
    verifiedCount: count, passCount: Math.round(count * pass), avgCost: { amount: cost, currency: 'USD' },
    totalCost: { amount: cost * count, currency: 'USD' }, apiEquivalentCost: null, insufficient: false,
    weightedTokensPerPass: null, workMsPerPass: null, limitHits: 0, noChangeCount: 0,
  });
  return [
    mk('gemini', 'gemini-2.5-pro', 3, 0.5, 0.9),
    mk('codex', 'gpt-5', 2, 0.5, 0.9),
    mk('claude', 'claude-sonnet-4-5', 4, 0.2, 0.8),
    mk('codex', 'gpt-5-mini', 4, 0.2, 0.8),
    mk('gemini', 'gemini-2.5-flash', 4, 0.2, 0.8),
    mk('claude', 'claude-opus-4-1', 5, 0.9, 0.95),
    mk('codex', 'gpt-4.1', 5, 0.25, 0.82),
  ];
}

describe.skipIf(!browser)('e2e: Stats 図のラベルが重ならない', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  const ctxs: BrowserContext[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-statslbl-')));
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

  const openStats = async (width: number, scheme: 'light' | 'dark', sample: Sample): Promise<Page> => {
    const ctx = await browser!.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
    ctxs.push(ctx);
    await ctx.addInitScript((v) => { try { localStorage.setItem('lineup.theme', v); } catch { /* */ } }, scheme);
    const page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    trackRequests(page);
    if (sample === 'crowded') {
      await page.route('**/api/stats/models*', async (route) => {
        const res = await route.fetch();
        const rows = (await res.json()) as Row[];
        await route.fulfill({ response: res, json: crowded(rows[0] ?? {}) });
      });
    }
    await page.goto(`${server.url}stats?token=${TOKEN}`);
    await page.locator('.summary').waitFor();
    await page.waitForFunction(() => !document.body.innerText.includes('読み込み中'));
    await page.locator('.kind-chips .chip', { hasText: 'すべて' }).click();
    await settle(page);
    return page;
  };

  /** text 同士、text と自分以外の circle の交差の一覧 */
  const overlaps = (page: Page) => page.evaluate(() => {
    const svg = document.querySelector('svg.scatter')!;
    const texts = [...svg.querySelectorAll('text')].map((t) => ({ el: t, r: t.getBoundingClientRect(), s: t.textContent ?? '' }));
    const circles = [...svg.querySelectorAll('circle')].map((c) => ({ el: c, r: c.getBoundingClientRect() }));
    const hit = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
    const out: string[] = [];
    texts.forEach((a, i) => {
      for (const b of texts.slice(i + 1)) if (hit(a.r, b.r)) out.push(`text×text: ${a.s} | ${b.s}`);
      for (const c of circles) if (c.el.parentElement !== a.el.parentElement && hit(a.r, c.r)) out.push(`text×circle: ${a.s}`);
    });
    return { out, texts: texts.map((t) => t.s), circles: circles.length };
  });

  for (const width of [1024, 1440]) {
    for (const scheme of ['light', 'dark'] as const) {
      const tag = `${width}px・${scheme}`;

      it(`${tag}: 見本データで名前同士・他の円と交差しない`, async () => {
        const page = await openStats(width, scheme, 'demo');
        const r = await overlaps(page);
        expect(r.circles).toBeGreaterThan(1);
        expect(r.out).toEqual([]);
      }, 90_000);

      it(`${tag}: 同値 3 点以上・同座標 2 点でも交差せず、まとめ名はモデルごとの件数`, async () => {
        const page = await openStats(width, scheme, 'crowded');
        const r = await overlaps(page);
        expect(r.out).toEqual([]);
        const merged = r.texts.find((s) => s.includes('gemini-2.5-pro'));
        expect(merged?.replace(/\s+/g, ' ').trim()).toContain('gemini-2.5-pro 3件 · gpt-5 2件');
        for (const m of ['sonnet 4.5 4件', 'gpt-5-mini 4件', 'gemini-2.5-flash 4件']) expect(r.texts.join('\n')).toContain(m);
      }, 90_000);
    }
  }
});
