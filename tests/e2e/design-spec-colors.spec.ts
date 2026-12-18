// 第5版L T7: 設計書のライト色表と、実際の CSS 変数（computed style）の突き合わせ
import { chromium, type Page } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildMonacoTheme, buildXtermTheme, toHex } from '../../src/web/themes';

const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);
const ROOT = process.cwd();
const SPEC = readFileSync(join(ROOT, 'docs/design/design-spec.md'), 'utf8');
const CSS = readFileSync(join(ROOT, 'src/web/styles.css'), 'utf8');

type RGBA = [number, number, number, number];
const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]: RGBA) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const over = (fg: RGBA, bg: RGBA): RGBA => [0, 1, 2].map((i) => fg[i]! * fg[3] + bg[i]! * (1 - fg[3])).concat(1) as RGBA;
const ratio = (a: RGBA, b: RGBA) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
const parse = (s: string): RGBA => {
  const t = s.trim();
  if (t.startsWith('#')) {
    const h = toHex(t);
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), h.length > 7 ? parseInt(h.slice(7, 9), 16) / 255 : 1];
  }
  const m = t.match(/rgba?\(([^)]+)\)/);
  if (!m) throw new Error('色でない: ' + s);
  const p = m[1]!.split(/[ ,/]+/).filter(Boolean).map(Number);
  return [p[0]!, p[1]!, p[2]!, p[3] ?? 1];
};
const same = (a: RGBA, b: RGBA) => a.every((x, i) => Math.abs(x - b[i]!) < (i === 3 ? 0.006 : 0.6));

/** 設計書の「4.3」節の本文 */
const section = () => {
  const m = SPEC.match(/### 4\.3 [\s\S]*?(?=\n### |\n## )/);
  return m ? m[0] : '';
};
const cells = (line: string) => line.split('|').slice(1, -1).map((c) => c.trim().replace(/^`|`$/g, ''));
/** 見出し「#### <name>」の下の表の行（ヘッダ・区切りを除く） */
const rows = (name: string) => {
  const m = section().match(new RegExp('#### ' + name + '[^\\n]*\\n([\\s\\S]*?)(?=\\n#### |$)'));
  return (m ? m[1]! : '').split('\n').filter((l) => l.startsWith('|')).slice(2).map(cells);
};

describe('設計書のライト色表（文面）', () => {
  it('4.3 にライトの色表があり、各トークンの値と測定比が書かれている', () => {
    expect(SPEC).toContain('lineup-light');
    const r = rows('トークン');
    expect(r.length).toBeGreaterThan(40);
    for (const c of r) {
      expect(c[0], c.join('|')).toMatch(/^--[a-z-]+$/);
      expect(c[1], c.join('|')).toMatch(/^(#[0-9a-f]{6}|rgb\([\d. /]+\))$/);
      if (c[2] !== '—') {
        expect(c[2], c.join('|')).toMatch(/^--[a-z-]+$/);
        expect(c[3], c.join('|')).toMatch(/^\d+\.\d\d$/);
        expect(c[5], c.join('|')).toBe('AA');
      }
    }
  });
  it('意図的な例外（幕）が明記されている', () => {
    const s = section();
    expect(s).toContain('意図的な例外');
    expect(s).toContain('--overlay');
    expect(s).toContain('暗');
  });
});

describe.skipIf(!browser)('設計書の表と CSS 変数の突き合わせ（computed style）', () => {
  let page: Page;
  beforeAll(async () => {
    page = await (await browser!.newContext()).newPage();
    await page.setContent('<!doctype html><html data-theme="light"><body><div id="p"></div></body></html>');
    await page.addStyleTag({ content: CSS });
  }, 60_000);
  afterAll(async () => { await browser?.close().catch(() => undefined); });

  // トークンを color として解決させた computed の rgb(a)
  const computed = (names: string[]) => page.evaluate((ns) => {
    const p = document.getElementById('p')!;
    const out: Record<string, string> = {};
    for (const n of ns) { p.style.color = ''; p.style.color = 'var(' + n + ')'; out[n] = getComputedStyle(p).color; }
    return out;
  }, names);
  const rawVars = (names: string[]) => page.evaluate((ns) => Object.fromEntries(ns.map((n) => [n, getComputedStyle(document.documentElement).getPropertyValue(n).trim()])), names);
  const reader = async () => {
    const all = [...new Set(CSS.match(/--[a-z0-9-]+(?=:)/g) ?? [])];
    const vars = await rawVars(all);
    return (n: string) => vars[n] ?? '';
  };

  it('トークンの値・測定比・判定が実際の値と一致する', async () => {
    const r = rows('トークン');
    const names = [...new Set(r.flatMap((c) => [c[0]!, c[2]!]).filter((n) => n.startsWith('--')))];
    const v = await computed([...names, '--bg-canvas']);
    const canvas = parse(v['--bg-canvas']!);
    for (const c of r) {
      const [tok, val, against, measured, need] = c;
      const actual = parse(v[tok!]!);
      expect(same(actual, parse(val!)), tok + ': 表 ' + val + ' / 実 ' + v[tok!]).toBe(true);
      if (against === '—') continue;
      const bg = over(parse(v[against!]!), canvas);
      const m = ratio(over(actual, bg), bg);
      expect(Math.abs(m - Number(measured)), tok + ' 対 ' + against + ': 表 ' + measured + ' / 実 ' + m.toFixed(2)).toBeLessThan(0.011);
      expect(m, tok + ' は ' + need + ':1 以上').toBeGreaterThanOrEqual(Number(need));
    }
  });

  it('Monaco `lineup-light` の行が、変数から作った値と一致する', async () => {
    const r = rows('Monaco');
    expect(r.length).toBeGreaterThan(30);
    const t = buildMonacoTheme(await reader(), 'light');
    expect(t.base).toBe('vs');
    for (const [key, , val] of r) {
      const color = (t.colors as Record<string, string>)[key!];
      const rule = t.rules.find((x) => x.token === key)?.foreground;
      const got = color ?? (rule ? '#' + rule : undefined);
      expect(got, key).toBe(val);
    }
  });

  it('Diff の追加／削除の地と文字の対比が 4.5:1 以上で、表に載っている', async () => {
    const r = rows('Diff');
    expect(r.map((c) => c[0])).toEqual(expect.arrayContaining(['--diff-add', '--diff-del']));
    const v = await computed(['--bg-canvas', '--diff-add', '--diff-del', '--diff-add-bg', '--diff-del-bg']);
    const canvas = parse(v['--bg-canvas']!);
    for (const [fg, bgv, measured] of r.map((c) => [c[0]!, c[1]!, c[2]!] as const)) {
      const bg = over(parse(v[bgv]!), canvas);
      const m = ratio(parse(v[fg]!), bg);
      expect(Math.abs(m - Number(measured)), fg + ' 対 ' + bgv).toBeLessThan(0.02) // 半透明の地は 8 bit に丸めた alpha で測るため少し緩い;
      expect(m).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('xterm の配色行が、変数から作った値と一致する', async () => {
    const r = rows('xterm');
    expect(r.length).toBeGreaterThanOrEqual(20);
    const read = await reader();
    const t = buildXtermTheme(read, 'light') as Record<string, string>;
    const bg = parse(toHex(read('--bg-inset')));
    for (const [key, , val, measured] of r) {
      expect(toHex(t[key!]!), key).toBe(val);
      if (measured !== '—') {
        expect(Math.abs(ratio(parse(val!), bg) - Number(measured)), key + ' 対 背景').toBeLessThan(0.011);
        expect(Number(measured)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
