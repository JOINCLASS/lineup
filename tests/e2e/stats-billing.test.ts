// Stats の定額表示: 見出しを省略せず、1024・1440 × ライト・ダークで横にはみ出さない。費用の合計は API の Agent だけ。Chrome が無ければ skip
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';
import { settle, trackRequests } from './settle';

const TOKEN = 'e2e-statsbill-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

type Row = { billing?: string; totalCost?: { amount: number } | null; apiEquivalentCost?: { amount: number } | null };

describe.skipIf(!browser)('e2e: Stats の定額表示', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  const ctxs: BrowserContext[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const api = (path: string) =>
    fetch(`${server.url}api${path}`, { headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1' } }).then((r) => r.json());

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-statsbill-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
  }, 300_000);

  afterAll(async () => {
    for (const c of ctxs) await c.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  const open = async (width: number, scheme: 'light' | 'dark', errors: string[]): Promise<Page> => {
    const ctx = await browser!.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
    ctxs.push(ctx);
    await ctx.addInitScript((v) => { try { localStorage.setItem('lineup.theme', v); } catch { /* */ } }, scheme);
    const page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    trackRequests(page);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    await page.goto(`${server.url}stats?token=${TOKEN}`);
    await page.locator('.sub-rec-table').waitFor();
    await page.waitForFunction(() => !document.body.innerText.includes('読み込み中'));
    await settle(page);
    return page;
  };

  for (const width of [1024, 1440]) {
    for (const scheme of ['light', 'dark'] as const) {
      it(`${width}px・${scheme}: 見出しが省略されず、はみ出さず、費用の合計は API の分だけ`, async () => {
        const errors: string[] = [];
        const page = await open(width, scheme, errors);
        // 見出し（省略記号なし）
        const texts = await page.locator('.sub-rec-table th').allInnerTexts();
        const joined = texts.join('|');
        expect(joined).toContain('トークン/合格');
        expect(joined).toContain('作業時間/合格');
        expect(joined).toContain('上限停止');
        expect(joined).not.toContain('…');
        const clipped = await page.locator('table th, table td').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
        expect(clipped).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        // API 換算の見出し
        expect(await page.locator('table th', { hasText: 'API 換算' }).count()).toBeGreaterThan(0);
        // 定額の行の値
        const subRow = page.locator('table tbody tr', { has: page.locator('.badge', { hasText: '定額' }) }).first();
        const cells = (await subRow.locator('td').allInnerTexts()).map((c) => c.trim());
        expect(cells.some((c) => /^\d[\d,]*$/.test(c))).toBe(true); // 重み付きトークン
        expect(cells.some((c) => /\d+ ?(分|時間|m|h|秒|s)/.test(c))).toBe(true); // 作業時間
        expect(cells.some((c) => /^\d+回$/.test(c))).toBe(true); // 上限停止
        // 費用の合計は API の Agent だけ
        await page.locator('.kind-chips .chip', { hasText: 'すべて' }).click();
        await settle(page);
        const rows = (await api('/stats/models')) as Row[];
        // 見本の設定は定額（claude-max）と単価のある API が混ざる: 「費用の合計」は API の行だけ、API 換算の合計（参考）は定額の値
        expect(rows.some((r) => r.billing === 'subscription') && rows.some((r) => r.billing === 'api')).toBe(true);
        const apiTotal = rows.filter((r) => r.billing === 'api').reduce((n, r) => n + (r.totalCost?.amount ?? 0), 0);
        const costShown = await page.locator('.metric', { has: page.locator('.k', { hasText: /^費用の合計$/ }) }).locator('.v').first().innerText();
        expect(Number(costShown.replace(/[^0-9.]/g, ''))).toBeCloseTo(apiTotal, 2);
        const eqTotal = rows.reduce((n, r) => n + (r.apiEquivalentCost?.amount ?? 0), 0);
        const shown = await page.locator('.metric', { hasText: 'API 換算の合計（参考）' }).locator('.v').innerText();
        expect(shown.trim()).toBe(`≈$${eqTotal.toFixed(2)}`);
        expect(errors).toEqual([]);
      }, 90_000);
    }
  }
});
