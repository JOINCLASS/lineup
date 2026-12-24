// 第5版T2 T7: 4 箇所の文字コントラストを 4.5:1 以上にする（ライト／ダーク両方で、ダークは悪化させない）
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/web/styles.css', 'utf8');

/** `:root {` / `[data-theme="light"] {` ブロックの変数を後勝ちで集める */
function vars(selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/^(:root|\[data-theme="light"\]) \{([\s\S]*?)^\}/gm)) {
    if (m[1] !== selector) continue;
    for (const v of m[2].matchAll(/(--[\w-]+):\s*([^;]+);/g)) out[v[1]] = v[2].trim();
  }
  return out;
}
const dark = vars(':root');
const light = { ...dark, ...vars('[data-theme="light"]') };

type RGB = [number, number, number];
function parse(c: string): { rgb: RGB; a: number } {
  const hex = c.match(/^#([0-9a-f]{6})$/i);
  if (hex) return { rgb: [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) as RGB, a: 1 };
  const f = c.match(/^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([\d.]+))?\)$/);
  if (!f) throw new Error(`色を読めない: ${c}`);
  return { rgb: [+f[1], +f[2], +f[3]], a: f[4] === undefined ? 1 : +f[4] };
}
const lum = ([r, g, b]: RGB) => {
  const [R, G, B] = [r, g, b].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
};
const ratio = (fg: RGB, bg: RGB) => { const a = lum(fg), b = lum(bg); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
/** 色の文字列を、下地 bg の上に重ねた不透明色にする */
function over(c: string, bg: RGB): RGB {
  const { rgb, a } = parse(c);
  return rgb.map((v, i) => Math.round(v * a + bg[i] * (1 - a))) as RGB;
}
const val = (t: Record<string, string>, name: string) => { const v = t[name]; if (!v) throw new Error(name); return v; };
const solid = (t: Record<string, string>, name: string) => over(val(t, name), [255, 255, 255]);

/** 文字 fg を、下地（変数の並び＝上に重なる順に最後が手前）の上で測る */
function measure(t: Record<string, string>, fg: string, ...bgs: string[]) {
  let base: RGB = solid(t, bgs[0]);
  for (const b of bgs.slice(1)) base = over(b.startsWith('rgb') ? b : val(t, b), base);
  return ratio(over(val(t, fg), base), base);
}

// 札・行番号などが載る下地
const SURFACES = ['--bg-canvas', '--bg-app', '--bg-inset', '--bg-elevated', '--bg-hover', '--bg-active'];

describe('文字コントラスト 4.5:1（r15 上位9）', () => {
  it('ライトの「M 変更」の札（.change-kind の既定色）', () => {
    for (const s of SURFACES) expect(measure(light, '--text-secondary', s), s).toBeGreaterThanOrEqual(4.5);
    // 変更の札の色は専用の変数に寄せて測る
    expect(css).toMatch(/\.change-kind\s*\{[^}]*var\(--text-secondary\)/);
  });

  it('Settings › Agents の数の札（.count-pill.attn）', () => {
    const m = css.match(/\.count-pill\.attn\s*\{[^}]*background:\s*([^;]+);\s*color:\s*var\((--[\w-]+)\)/);
    expect(m).toBeTruthy();
    for (const s of ['--bg-canvas', '--bg-app', '--bg-elevated']) {
      expect(measure(light, m![2], s, m![1].trim()), `light ${s}`).toBeGreaterThanOrEqual(4.5);
      expect(measure(dark, m![2], s, m![1].trim()), `dark ${s}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('Markdown のコードのキーワード（--syntax-keyword）', () => {
    for (const s of SURFACES) {
      expect(measure(light, '--syntax-keyword', s), `light ${s}`).toBeGreaterThanOrEqual(4.5);
      expect(measure(dark, '--syntax-keyword', s), `dark ${s}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('Diff の行番号（.ln .n と Monaco は --text-tertiary）', () => {
    expect(css).toMatch(/\.ln \.n\s*\{\s*color:\s*var\(--text-tertiary\)/);
    for (const t of [light, dark]) {
      for (const s of ['--bg-canvas', '--bg-inset', '--bg-elevated']) {
        expect(measure(t, '--text-tertiary', s), s).toBeGreaterThanOrEqual(4.5);
      }
      // 追加・削除行の地の上でも
      expect(measure(t, '--text-tertiary', '--bg-canvas', val(t, '--diff-add-bg'))).toBeGreaterThanOrEqual(4.5);
      expect(measure(t, '--text-tertiary', '--bg-canvas', val(t, '--diff-del-bg'))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('ダークの同じ箇所が悪化していない（現状の値以上）', () => {
    expect(measure(dark, '--syntax-keyword', '--bg-canvas')).toBeGreaterThanOrEqual(4.5);
    expect(measure(dark, '--text-secondary', '--bg-canvas')).toBeGreaterThanOrEqual(4.5);
  });
});

// 第5版V2 T7: D10 ダークの Diff・Terminal の配色はトークンで定義する
describe('D10 ダークの Diff・Terminal の配色トークン', () => {
  it('Terminal の地と文字が両テーマのトークンで定義され 4.5:1 以上', () => {
    for (const [name, t] of [['dark', dark], ['light', light]] as const) {
      expect(t['--term-bg'], `${name} --term-bg`).toBeTruthy();
      expect(measure(t, '--term-fg', '--term-bg'), name).toBeGreaterThanOrEqual(4.5);
    }
    expect(css).toMatch(/\.term-out\s*\{[^}]*background:\s*var\(--term-bg\)/);
  });

  it('ダークの Diff の地は 1 段（不透明度 .10 以下）で、本文・+ − は 4.5:1 以上', () => {
    for (const k of ['--diff-add-bg', '--diff-del-bg']) {
      expect(parse(val(dark, k)).a, k).toBeLessThanOrEqual(0.1);
    }
    for (const [fg, bg] of [['--diff-add', '--diff-add-bg'], ['--diff-del', '--diff-del-bg'], ['--text-primary', '--diff-add-bg'], ['--text-primary', '--diff-del-bg']]) {
      for (const t of [dark, light]) expect(measure(t, fg, '--bg-canvas', val(t, bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('競合行の地がトークンで、斜線の地がない', () => {
    expect(dark['--diff-conflict-bg']).toBeTruthy();
    expect(css).toMatch(/\.ln\.x\s*\{\s*background:\s*var\(--diff-conflict-bg\)/);
    expect(css).not.toMatch(/repeating-linear-gradient/);
  });
});

// T5: 競合の札の文字 --text-primary が塊の地・印の行の上で 4.5:1 以上（ライト・ダーク）
describe('D3 競合の札のコントラスト', () => {
  for (const [name, t] of [['light', light], ['dark', dark]] as const) {
    it(`${name}: 札の文字が 4.5:1 以上`, () => {
      for (const bg of ['--conflict-task-bg', '--conflict-main-bg', '--conflict-mark-bg']) {
        for (const s of ['--bg-canvas', '--bg-app', '--bg-elevated']) {
          expect(measure(t, '--text-primary', s, val(t, bg)), `${name} ${bg} on ${s}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  }
});
