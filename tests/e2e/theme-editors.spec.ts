// 第5版L T5: Monaco・Diff・xterm のライト／ダーク配色と、開いたままの即時切替（再マウントなし）
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildXtermTheme, toHex } from '../../src/web/themes';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-theme-editors-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

const toRgb = (s: string): number[] => {
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const p = m[1]!.split(/[ ,/]+/).filter(Boolean).map(Number);
    return [p[0]!, p[1]!, p[2]!, p[3] ?? 1];
  }
  const h = s.trim().replace('#', '');
  const f = h.length === 3 ? [...h].map((x) => x + x).join('') : h;
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16)).concat(1);
};
const over = (f: number[], b: number[]) => [0, 1, 2].map((i) => f[i]! * f[3]! + b[i]! * (1 - f[3]!)).concat(1);
const lum = (c: number[]) => {
  const l = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * l(c[0]!) + 0.7152 * l(c[1]!) + 0.0722 * l(c[2]!);
};
const ratio = (a: number[], b: number[]) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};
const same = (a: string, b: string) => toRgb(a).slice(0, 3).join() === toRgb(b).slice(0, 3).join();

describe.skipIf(!browser)('e2e: Monaco・Diff・xterm のテーマ', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page; // Workspace 画面（editor と terminal）
  let diffPage: Page; // タスク画面（diff）
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-theme-ed-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
    page = await ctx.newPage();
    diffPage = await ctx.newPage();
    for (const p of [page, diffPage]) {
      p.setDefaultTimeout(20_000);
      p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      p.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    }
    const t = demo.tasks.find((x) => x.status === 'active' && x.demoDiff && Object.keys(x.demoDiff).length > 0)!;
    await diffPage.goto(`${server.url}tasks/${t.id}?token=${TOKEN}`);
    await diffPage.locator('.diff-editor .monaco-diff-editor').waitFor();
    // /workspaces を直接開くと、その画面の埋め込みスクリプトが CSP に止められて console error になるため、画面内の移動で開く
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.locator('a[href="/workspaces"]').first().click();
    await page.locator('td.ws-name a').first().click();
    await page.locator('.ws-bar').waitFor({ state: 'visible' });
    await page.locator('.tree-item').first().click();
    // .md が最初に開くと既定はプレビューなので、ソースへ切り替える
    await page.locator('.md-bar').getByRole('button', { name: 'ソース' }).click({ timeout: 3000 }).catch(() => undefined);
    await page.locator('.monaco-editor .monaco-editor-background').first().waitFor();
    await page.locator('.xterm-scrollable-element').first().waitFor();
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

  const both = async (scheme: 'light' | 'dark') => {
    await Promise.all([page.emulateMedia({ colorScheme: scheme }), diffPage.emulateMedia({ colorScheme: scheme })]);
    await page.waitForTimeout(500);
  };
  const diffBg = () => diffPage.evaluate(() => getComputedStyle(document.querySelector('.diff-editor .monaco-editor-background')!).backgroundColor);
  const measure = async () => ({ ...(await measureOn()), diffBg: await diffBg() });
  const measureOn = () => page.evaluate(() => {
    const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    const probe = document.createElement('i');
    document.body.appendChild(probe);
    const resolve = (v: string) => { probe.style.color = v; return getComputedStyle(probe).color; };
    const out = {
      theme: document.documentElement.getAttribute('data-theme'),
      editorBg: getComputedStyle(document.querySelector('.monaco-editor-background')!).backgroundColor,
      termBg: getComputedStyle(document.querySelector('.xterm-scrollable-element')!).backgroundColor,
      // Monaco のトークン色と、xterm の既定の前景（DOM レンダラの .xterm-rows に入る）
      editorFg: getComputedStyle(document.querySelector('.view-line span span, .view-line span')!).color,
      termFg: getComputedStyle(document.querySelector('.xterm-rows')!).color,
      canvas: resolve(css('--bg-canvas')),
      inset: resolve(css('--bg-inset')),
      add: resolve(css('--diff-add')), addBg: resolve(css('--diff-add-bg')),
      del: resolve(css('--diff-del')), delBg: resolve(css('--diff-del-bg')),
      text: resolve(css('--text-primary')),
    };
    probe.remove();
    return out;
  });

  it('ライトで Monaco と xterm の背景が背景変数と一致し、ダークでも同様', async () => {
    for (const scheme of ['light', 'dark'] as const) {
      await both(scheme);
      const m = await measure();
      expect(m.theme).toBe(scheme);
      expect(same(m.editorBg, m.canvas), `${scheme} editor ${m.editorBg} vs ${m.canvas}`).toBe(true);
      expect(same(m.diffBg, m.canvas), `${scheme} diff ${m.diffBg} vs ${m.canvas}`).toBe(true);
      expect(same(m.termBg, m.inset), `${scheme} term ${m.termBg} vs ${m.inset}`).toBe(true);
    }
  });

  it('開いたまま切り替えると、再マウントなしで背景と文字色が変わる', async () => {
    await both('dark');
    const before = await measure();
    await diffPage.evaluate(() => { (window as unknown as { __n: Element }).__n = document.querySelector('.diff-editor .monaco-diff-editor')!; });
    await page.evaluate(() => {
      (window as unknown as { __n: Element[] }).__n = [document.querySelector('.monaco-editor')!, document.querySelector('.xterm')!];
    });
    await both('light');
    const after = await measure();
    expect(after.editorBg).not.toBe(before.editorBg);
    expect(after.diffBg).not.toBe(before.diffBg);
    expect(after.termBg).not.toBe(before.termBg);
    expect(after.editorFg).not.toBe(before.editorFg);
    expect(after.termFg).not.toBe(before.termFg);
    const kept = await page.evaluate(() => {
      const n = (window as unknown as { __n: Element[] }).__n;
      return [n[0] === document.querySelector('.monaco-editor') && n[0]!.isConnected, n[1] === document.querySelector('.xterm') && n[1]!.isConnected];
    });
    expect(kept).toEqual([true, true]);
    const diffKept = await diffPage.evaluate(() => {
      const n = (window as unknown as { __n: Element }).__n;
      return n === document.querySelector('.diff-editor .monaco-diff-editor') && n.isConnected;
    });
    expect(diffKept).toBe(true);
  });

  it('ライトの Diff の追加／削除の地と文字の対比が 4.5:1 以上', async () => {
    await both('light');
    const m = await measure();
    const canvas = toRgb(m.canvas);
    for (const [name, fg, bg] of [['add', m.add, m.addBg], ['del', m.del, m.delBg]] as const) {
      const ground = over(toRgb(bg), canvas);
      expect(ratio(toRgb(fg), ground), `${name} 色`).toBeGreaterThanOrEqual(4.5);
      expect(ratio(toRgb(m.text), ground), `${name} 本文`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('xterm の ANSI 16色がライト背景で 4.5:1 以上', async () => {
    await both('light');
    const vars = await page.evaluate(() => {
      const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
      return Object.fromEntries(
        ['--bg-inset', '--bg-active', '--text-primary', '--text-secondary', '--text-tertiary', '--accent', '--accent-text', '--diff-add', '--diff-del',
          '--status-stopped', '--status-done', '--status-waiting', '--status-working', '--status-conflict', '--status-attention'].map((k) => [k, css(k)]),
      );
    });
    const t = buildXtermTheme((k) => vars[k] ?? '', 'light') as unknown as Record<string, string>;
    const names = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white', 'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightMagenta', 'brightCyan', 'brightWhite'];
    const bg = toRgb(toHex(t.background!));
    for (const n of names) {
      expect(t[n], n).toBeTruthy();
      expect(ratio(toRgb(toHex(t[n]!)), bg), n).toBeGreaterThanOrEqual(4.5);
    }
    expect(errors).toEqual([]);
  });
});
