// 第5版L T2: ライトの色変数一式とコントラスト（computed style から算出）。ダーク値は変更前と同一
import { chromium, type Page } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);
const CSS = join(process.cwd(), 'src/web/styles.css');

const BG = ['--bg-app', '--bg-canvas', '--bg-elevated', '--bg-hover', '--bg-active', '--bg-inset'];
const SURFACES = ['--bg-app', '--bg-canvas', '--bg-elevated', '--bg-hover', '--bg-active'];
const STATUS = ['--status-working', '--status-waiting', '--status-attention', '--status-conflict', '--status-stopped', '--status-done', '--status-neutral'];

// 変更前（main）のダークの computed 値
const DARK: Record<string, string> = {
  '--bg-app': 'rgb(14, 15, 17)', '--bg-canvas': 'rgb(19, 20, 23)', '--bg-elevated': 'rgb(26, 27, 31)', '--bg-hover': 'rgb(28, 30, 34)', '--bg-active': 'rgb(35, 37, 42)', '--bg-inset': 'rgb(11, 12, 14)',
  '--border-subtle': 'rgb(31, 33, 37)', '--border': 'rgb(42, 44, 49)', '--border-strong': 'rgb(59, 62, 69)', '--border-control': 'rgb(90, 94, 102)',
  '--text-primary': 'rgb(232, 233, 236)', '--text-secondary': 'rgb(168, 171, 179)', '--text-tertiary': 'rgb(141, 145, 154)', '--text-disabled': 'rgb(122, 126, 135)',
  '--accent': 'rgb(47, 107, 232)', '--accent-hover': 'rgb(59, 118, 238)', '--accent-subtle': 'rgba(47, 107, 232, 0.16)', '--accent-text': 'rgb(138, 176, 255)', '--on-accent': 'rgb(255, 255, 255)',
  '--danger': 'rgb(207, 58, 63)', '--danger-hover': 'rgb(219, 69, 73)', '--danger-subtle': 'rgba(229, 72, 77, 0.14)', '--danger-text': 'rgb(255, 133, 137)', '--focus-ring': 'rgb(138, 176, 255)',
  '--status-working': 'rgb(78, 161, 255)', '--status-waiting': 'rgb(229, 181, 74)', '--status-attention': 'rgb(242, 136, 75)', '--status-stopped': 'rgb(236, 90, 96)', '--status-done': 'rgb(63, 178, 127)',
  '--status-neutral': 'rgb(141, 145, 154)', '--status-conflict': 'rgb(181, 140, 245)', '--status-discarded': 'rgb(141, 145, 154)',
  '--diff-add': 'rgb(76, 195, 138)', '--diff-add-bg': 'rgba(63, 178, 127, 0.13)', '--diff-del': 'rgb(240, 113, 122)', '--diff-del-bg': 'rgba(229, 72, 77, 0.13)',
  '--overlay': 'rgba(0, 0, 0, 0.6)', '--overlay-soft': 'rgba(0, 0, 0, 0.32)',
  '--syntax-keyword': 'rgb(199, 146, 234)', '--syntax-string': 'rgb(165, 214, 167)', '--syntax-comment': 'rgb(127, 132, 142)', '--syntax-function': 'rgb(130, 170, 255)', '--syntax-number': 'rgb(247, 140, 108)', '--syntax-type': 'rgb(255, 203, 107)',
  '--term-fg': 'rgb(201, 204, 211)', '--selection': 'rgba(47, 107, 232, 0.3)',
  '--text-sub': 'rgb(160, 164, 173)', '--text-muted': 'rgb(149, 153, 162)', '--bg': 'rgb(30, 31, 34)', '--text': 'rgb(216, 218, 222)', '--focus': 'rgb(124, 183, 255)',
  '--state-running': 'rgb(111, 191, 115)', '--state-idle': 'rgb(229, 192, 123)', '--state-exited': 'rgb(139, 143, 152)', '--state-failed': 'rgb(224, 108, 117)', '--state-success': 'rgb(76, 175, 80)',
  '--replace-del-bg': 'rgba(224, 108, 117, 0.25)', '--replace-add-bg': 'rgba(111, 191, 115, 0.25)',
};
const DARK_SHADOW = '0 8px 24px rgb(0 0 0 / .45)';
const ALL = [...Object.keys(DARK), '--shadow-popover', '--status-discarded'];

type RGBA = [number, number, number, number];
const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]: RGBA) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const over = (fg: RGBA, bg: RGBA): RGBA => [0, 1, 2].map((i) => fg[i]! * fg[3] + bg[i]! * (1 - fg[3])).concat(1) as RGBA;
const ratio = (a: RGBA, b: RGBA) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
const parse = (s: string): RGBA => {
  const m = s.match(/rgba?\(([^)]+)\)/);
  if (!m) throw new Error(`色でない: ${s}`);
  const p = m[1]!.split(/[ ,/]+/).filter(Boolean).map(Number);
  return [p[0]!, p[1]!, p[2]!, p[3] ?? 1];
};

describe.skipIf(!browser)('e2e: 色変数（ライト／ダーク）', () => {
  let page: Page;
  beforeAll(async () => { page = await (await browser!.newContext()).newPage(); }, 60_000);
  afterAll(async () => { await browser?.close().catch(() => undefined); });

  const load = async (theme: 'light' | 'dark' | 'none') => {
    const attr = theme === 'none' ? '' : ` data-theme="${theme}"`;
    await page.setContent(`<!doctype html><html${attr}><body><div id="p"></div></body></html>`);
    await page.addStyleTag({ content: readFileSync(CSS, 'utf8') });
  };
  // 各トークンを color として解決させ、computed の rgb(a) を得る
  const values = (names: string[]) => page.evaluate((ns) => {
    const p = document.getElementById('p')!;
    const out: Record<string, string> = {};
    for (const n of ns) {
      p.style.color = '';
      p.style.color = `var(${n})`;
      out[n] = getComputedStyle(p).color;
    }
    return out;
  }, names);
  const raw = (n: string) => page.evaluate((v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim(), n);
  const colors = (names: string[]) => names.filter((n) => n !== '--shadow-popover');

  it('ライトで全トークンが定義され、color-scheme が light', async () => {
    await load('light');
    for (const n of ALL) expect(await raw(n), n).not.toBe('');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light');
  });

  it('ライトはダークの値をそのまま使っていない（全トークンを上書き）', async () => {
    await load('light');
    const l = await values(Object.keys(DARK));
    const same = Object.keys(DARK).filter((k) => l[k] === DARK[k] && k !== '--on-accent');
    expect(same).toEqual([]);
  });

  it('ライトの文字×背景が 4.5:1 以上', async () => {
    await load('light');
    const v = await values(colors(ALL));
    const c = (n: string) => parse(v[n]!);
    const bad: string[] = [];
    const texts = ['--text-primary', '--text-secondary', '--text-tertiary', '--accent-text', '--danger-text', ...STATUS, '--text-sub', '--text-muted', '--text', '--focus'];
    for (const b of SURFACES) for (const t of texts) {
      const r = ratio(c(t), c(b));
      if (r < 4.5) bad.push(`${t} on ${b} ${r.toFixed(2)}`);
    }
    for (const t of ['--text-primary', '--text-secondary', '--text-tertiary']) if (ratio(c(t), c('--bg-inset')) < 4.5) bad.push(`${t} on inset`);
    for (const b of SURFACES) if (ratio(c('--text-disabled'), c(b)) < 3) bad.push(`--text-disabled on ${b}`);
    for (const bg of ['--accent', '--accent-hover', '--danger', '--danger-hover']) if (ratio(c('--on-accent'), c(bg)) < 4.5) bad.push(`on-accent on ${bg}`);
    for (const [bg, fg] of [['--diff-add-bg', '--diff-add'], ['--diff-del-bg', '--diff-del']] as const) {
      const g = over(c(bg), c('--bg-canvas'));
      if (ratio(c('--text-primary'), g) < 4.5) bad.push(`text on ${bg}`);
      if (ratio(c(fg), g) < 4.5) bad.push(`${fg} on ${bg}`);
    }
    for (const bg of ['--replace-del-bg', '--replace-add-bg']) if (ratio(c('--text-primary'), over(c(bg), c('--bg-canvas'))) < 4.5) bad.push(`text on ${bg}`);
    for (const s of ['--syntax-keyword', '--syntax-string', '--syntax-comment', '--syntax-function', '--syntax-number', '--syntax-type', '--term-fg']) {
      if (ratio(c(s), c('--bg-canvas')) < 4.5) bad.push(`${s} on canvas`);
    }
    for (const s of ['--state-running', '--state-idle', '--state-exited', '--state-failed', '--state-success']) {
      if (ratio(c(s), c('--bg')) < 4.5) bad.push(`${s} on --bg`);
    }
    expect(c('--bg')).toBeDefined();
    expect(bad).toEqual([]);
  });

  it('ライトの状態色7種・線・アイコン・フォーカスリング・アクセントが 3:1 以上', async () => {
    await load('light');
    const v = await values(colors(ALL));
    const c = (n: string) => parse(v[n]!);
    const bad: string[] = [];
    for (const b of SURFACES) {
      for (const s of [...STATUS, '--status-discarded', '--focus-ring', '--accent', '--danger', '--text-tertiary', '--text-disabled']) {
        const r = ratio(c(s), c(b));
        if (r < 3) bad.push(`${s} on ${b} ${r.toFixed(2)}`);
      }
    }
    // 操作の部品の輪郭（r5 L1）は --bg-canvas・--bg-elevated の上で 3:1。--border-strong は装飾の線なので 3:1 を求めない
    for (const b of ['--bg-canvas', '--bg-elevated']) if (ratio(c('--border-control'), c(b)) < 3) bad.push(`--border-control on ${b}`);
    for (const s of ['--state-running', '--state-idle', '--state-exited', '--state-failed', '--state-success']) if (ratio(c(s), c('--bg')) < 3) bad.push(`${s} on --bg`);
    for (const b of BG.slice(0, 3)) if (ratio(c('--border'), c(b)) < 1.3) bad.push(`border on ${b}`);
    expect(bad).toEqual([]);
  });

  it('ライトの背景は明るく、overlay は暗色の半透明、影は別の値', async () => {
    await load('light');
    const v = await values(colors(ALL));
    for (const b of BG) expect(lum(parse(v[b]!)), b).toBeGreaterThan(0.8);
    for (const n of ['--overlay', '--overlay-soft']) {
      const c = parse(v[n]!);
      expect(c[3]).toBeGreaterThan(0.1);
      expect(c[3]).toBeLessThan(1);
      expect(lum(c)).toBeLessThan(0.1);
    }
    expect(await raw('--shadow-popover')).not.toBe(DARK_SHADOW);
  });

  it('ダークの変数の computed 値が変更前と同一（data-theme=dark と属性なし）', async () => {
    for (const mode of ['dark', 'none'] as const) {
      await load(mode);
      expect(await values(Object.keys(DARK))).toEqual(DARK);
      expect(await raw('--shadow-popover')).toBe(DARK_SHADOW);
      expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark');
    }
  });
});
