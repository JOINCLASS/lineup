// 第5版U FR-4: .fstat.m と .count-pill.attn の文字色が、--bg-active 上でも 4.5:1 以上（getComputedStyle と下地の合成で測る）
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-contrast-real-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

type Probe = { name: string; ratio: number };

/** 実ページに札を置き、祖先の背景を重ねた下地の上で文字色を測る */
async function measure(page: Page, theme: 'light' | 'dark'): Promise<Probe[]> {
  return page.evaluate((th) => {
    document.documentElement.setAttribute('data-theme', th);
    type C = [number, number, number, number];
    const parse = (s: string): C => {
      const m = s.match(/[\d.]+/g)!.map(Number);
      return [m[0], m[1], m[2], m[3] ?? 1];
    };
    const over = (f: C, b: C): C => {
      const a = f[3] + b[3] * (1 - f[3]);
      const ch = (i: number) => (f[i] * f[3] + b[i] * b[3] * (1 - f[3])) / (a || 1);
      return [ch(0), ch(1), ch(2), a];
    };
    const lin = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
    const lum = (c: C) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
    const ratio = (a: C, b: C) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const measureEl = (el: Element) => {
      const chain: C[] = [];
      for (let e: Element | null = el; e; e = e.parentElement) chain.push(parse(getComputedStyle(e).backgroundColor));
      let base: C = [255, 255, 255, 1];
      for (const bg of chain.reverse()) base = over(bg, base);
      const fg = over(parse(getComputedStyle(el).color), base);
      return ratio(fg, base);
    };
    const host = document.createElement('div');
    document.body.appendChild(host);
    const out: Array<{ name: string; ratio: number }> = [];
    const surfaces: Array<[string, string]> = [['canvas', 'var(--bg-canvas)'], ['app', 'var(--bg-app)'], ['active', 'var(--bg-active)']];
    for (const [sn, bg] of surfaces) {
      const row = document.createElement('div');
      row.style.background = bg;
      row.innerHTML = '<span class="fstat m"><b>M</b> 変更</span><span class="count-pill attn">3</span>';
      host.appendChild(row);
      out.push({ name: `fstat.m on ${sn}`, ratio: measureEl(row.querySelector('.fstat.m')!) });
      out.push({ name: `count-pill.attn on ${sn}`, ratio: measureEl(row.querySelector('.count-pill.attn')!) });
    }
    const sel = document.createElement('div');
    sel.className = 'row selected';
    sel.innerHTML = '<span class="fstat m">M</span>';
    host.appendChild(sel);
    out.push({ name: 'fstat.m on .row.selected', ratio: measureEl(sel.querySelector('.fstat.m')!) });
    host.remove();
    return out;
  }, theme);
}

describe.skipIf(!browser)('e2e: 札の文字コントラスト 4.5:1', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-contrast-real-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.locator('.sidebar').waitFor();
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  for (const theme of ['light', 'dark'] as const) {
    it(`${theme}: .fstat.m と .count-pill.attn が canvas・app・--bg-active・選択行の上で 4.5 以上`, async () => {
      const res = await measure(page, theme);
      expect(res.length).toBeGreaterThanOrEqual(7);
      for (const r of res) expect(r.ratio, `${theme} ${r.name}`).toBeGreaterThanOrEqual(4.5);
    });
  }
});
