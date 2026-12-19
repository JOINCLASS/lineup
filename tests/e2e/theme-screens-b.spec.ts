// 第5版L T3: ホーム／New task／タスク画面各状態の直書き色の変数化（ライトに暗い面・読めない文字を残さない）
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';
import { settle, trackRequests } from './settle';

const TOKEN = 'e2e-theme-a-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

type Box = [string, number, number, number, number];
interface Scan { dark: string[]; text: string[]; boxes: Box[]; hscroll: boolean }

describe.skipIf(!browser)('e2e: ライト／ダークの画面（ホーム・New task・タスク）', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  const ctxs: BrowserContext[] = [];
  const pages: Record<'light' | 'dark', Page> = {} as never;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-theme-a-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    for (const t of ['light', 'dark'] as const) {
      const ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
      await ctx.addInitScript((v) => { try { localStorage.setItem('lineup.theme', v); } catch { /* */ } }, t);
      const p = await ctx.newPage();
      trackRequests(p);
      p.setDefaultTimeout(20_000);
      p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      p.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
      await p.goto(`${server.url}?token=${TOKEN}`);
      ctxs.push(ctx);
      pages[t] = p;
    }
  }, 300_000);

  afterAll(async () => {
    for (const c of ctxs) await c.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (prevFlag === undefined) delete process.env.LINEUP_DEMO_AGENTS;
    else process.env.LINEUP_DEMO_AGENTS = prevFlag;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  const scan = async (page: Page, path: string, w: number, act?: (p: Page) => Promise<void>): Promise<Scan> => {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(`${server.url}${path.replace(/^\//, '')}`);
    await settle(page);
    if (act) { await act(page); await settle(page); }
    // 負荷で描画が遅れても、寸法が 2 回続けて同じになるまで待ってから測る
    let prev = '';
    for (let i = 0; i < 10; i++) {
      const cur = await page.evaluate(() => JSON.stringify(Array.from(document.querySelectorAll('.row, .group-head, .quick-compose, .modal, .toggle, .stepper, .subnav')).map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })));
      if (cur === prev) break;
      prev = cur;
      await page.waitForTimeout(300);
    }
    return page.evaluate(() => {
      const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
      const lum = (c: number[]) => 0.2126 * lin(c[0]!) + 0.7152 * lin(c[1]!) + 0.0722 * lin(c[2]!);
      const parse = (s: string): number[] => {
        const m = s.match(/rgba?\(([^)]+)\)/);
        if (!m) return [0, 0, 0, 0];
        const p = m[1]!.split(/[ ,/]+/).filter(Boolean).map(Number);
        return [p[0]!, p[1]!, p[2]!, p[3] ?? 1];
      };
      const mix = (f: number[], b: number[]) => [0, 1, 2].map((i) => f[i]! * f[3]! + b[i]! * (1 - f[3]!)).concat(1);
      // 要素の背景を、祖先を重ねて不透明にする
      const bgOf = (el: Element): number[] => {
        const chain: number[][] = [];
        for (let e: Element | null = el; e; e = e.parentElement) chain.push(parse(getComputedStyle(e).backgroundColor));
        let acc = [255, 255, 255, 1];
        for (const c of chain.reverse()) if (c[3]! > 0) acc = mix(c, acc);
        return acc;
      };
      const skip = (el: Element) => !!el.closest('.xterm, .monaco-editor, .monaco-diff-editor, .overlay-layer, .modal-backdrop, .config-trust-backdrop, canvas');
      const dark: string[] = []; const text: string[] = [];
      const desc = (el: Element) => `${el.tagName.toLowerCase()}.${String((el as HTMLElement).className).split(' ')[0]}`;
      for (const el of Array.from(document.body.querySelectorAll('*'))) {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2 || skip(el)) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        const own = parse(cs.backgroundColor);
        const eb = bgOf(el);
        // アクセント・状態色の塗り（彩度あり）は意図した暗さ。無彩色に近い暗い面だけを見る
        if (own[3]! >= 0.5 && lum(eb) < 0.2 && Math.max(...eb.slice(0, 3)) - Math.min(...eb.slice(0, 3)) < 40) dark.push(desc(el));
        const hasText = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim());
        if (hasText && !(el as HTMLButtonElement).disabled && el.getAttribute('aria-disabled') !== 'true' && Number(cs.opacity) === 1) {
          const bg = bgOf(el);
          const fg = mix(parse(cs.color), bg);
          const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
          const ratio = (a! + 0.05) / (b! + 0.05);
          if (ratio < 4.5) text.push(`${desc(el)} ${ratio.toFixed(2)}`);
        }
      }
      const sel = ['.modal', '[role="dialog"]', '[role="switch"]', '.toggle', '.stepper', '.subnav', '.nav-item', '.settings-main', 'table', '.ws-bar', 'td.ws-name a','.sidebar', '.titlebar', '.list-head', '.group-head', '.row', '.quick-compose', '.quick-compose textarea', '.composer-bar', '.composer-bar button.opt', '[role="listbox"]', '[role="option"]'];
      const boxes: Box[] = [];
      for (const s of sel) Array.from(document.querySelectorAll(s)).slice(0, 6).forEach((e, i) => { const r = e.getBoundingClientRect(); boxes.push([`${s}#${i}`, Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]); });
      document.documentElement.classList.add('mac-app');
      const tb = document.querySelector('.titlebar');
      if (tb) for (const e of Array.from(tb.querySelectorAll('button, .repo-switch')).slice(0, 4)) { const r = e.getBoundingClientRect(); boxes.push(['mac:' + desc(e), Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]); }
      document.documentElement.classList.remove('mac-app');
      return { dark: [...new Set(dark)], text: [...new Set(text)], boxes, hscroll: document.documentElement.scrollWidth > window.innerWidth };
    });
  };

  type Case = { name: string; path: string; act?: (p: Page) => Promise<void> };
  const paths = (): Case[] => {
    const openWs = async (p: Page) => { await p.locator('td.ws-name a').first().click(); await p.locator('.ws-bar').waitFor({ state: 'visible' }); };
    return [
      { name: 'Stats', path: '/stats' },
      { name: 'Workspaces', path: '/workspaces' },
      { name: 'Workspace', path: '/workspaces', act: openWs },
      ...['general', 'agents', 'tasks', 'config-files', 'keys'].map((s) => ({ name: `Settings ${s}`, path: `/settings/${s}` })),
      { name: '?キー表', path: '/', act: async (p: Page) => { await p.keyboard.press('?'); await p.locator('.shortcut-help').waitFor(); } },
      { name: '⌘K', path: '/', act: async (p: Page) => { await p.keyboard.press('Meta+k'); await p.getByRole('combobox', { name: '操作・タスクを検索' }).waitFor(); } },
    ];
  };

  for (const w of [1024, 1440]) {
    it(`ライトに暗い面・読めない文字が無く、ダークと寸法・配置が一致し、横スクロールが無い（${w}）`, async () => {
      for (const { name, path, act } of paths()) {
        const [l, d] = await Promise.all([scan(pages.light, path, w, act), scan(pages.dark, path, w, act)]);
        expect(l.dark, `${name} 暗い面`).toEqual([]);
        expect(l.text, `${name} 文字の対比`).toEqual([]);
        expect(l.hscroll, `${name} 横スクロール(ライト)`).toBe(false);
        expect(d.hscroll, `${name} 横スクロール(ダーク)`).toBe(false);
        expect(l.boxes, `${name} 寸法・配置`).toEqual(d.boxes);
      }
      expect(errors).toEqual([]);
    }, 240_000);
  }

  it('ダークの computed style が変更前と同一（直書きだった文字色）', async () => {
    const p = pages.dark;
    await p.goto(`${server.url}`);
    await p.waitForTimeout(500);
    const v = await p.evaluate(() => {
      const probe = (css: string) => { const e = document.createElement('div'); e.style.color = css; document.body.appendChild(e); const c = getComputedStyle(e).color; e.remove(); return c; };
      return { termFg: probe('var(--term-fg)'), syn: probe('var(--syntax-comment)') };
    });
    expect(v).toEqual({ termFg: 'rgb(201, 204, 211)', syn: 'rgb(127, 132, 142)' });
  });
});
