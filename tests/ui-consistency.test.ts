// 第5版Q Q0: ダイアログ・ボタンの部品統一（素の <button> と .modal-actions を残さない）
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = 'src/web/components';
const files = readdirSync(DIR).filter((f) => f.endsWith('.tsx')).map((f) => [f, readFileSync(join(DIR, f), 'utf8')] as const);

/** `<button` から開きタグの終わり（`=>` を除く最初の `>`）まで */
const openTags = (src: string) =>
  [...src.matchAll(/<button\b/g)].map((m) => {
    const rest = src.slice(m.index!);
    const end = rest.search(/(?<!=)>/);
    return rest.slice(0, end < 0 ? 400 : end);
  });

/** `<Modal ...>` の開きタグの後ろ（子要素）。属性の `{}` の中の `>` は数えない */
function modalChildren(src: string): string | null {
  const at = src.indexOf('<Modal');
  if (at < 0) return null;
  let depth = 0;
  for (let i = at + 6; i < src.length; i++) {
    const c = src[i];
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0 && src[i - 1] !== '=') return src.slice(i + 1, src.indexOf('</Modal>', i));
  }
  return null;
}

describe('部品の統一', () => {
  it('Button.tsx 以外の <button は className を持つ', () => {
    const bad = files.filter(([f]) => f !== 'Button.tsx').flatMap(([f, s]) => openTags(s).filter((t) => !/className=/.test(t)).map((t) => `${f}: ${t.slice(0, 80)}`));
    expect(bad).toEqual([]);
  });

  it('modal-actions という文字列がどこにも無い', () => {
    const all = [...files, ['styles.css', readFileSync('src/web/styles.css', 'utf8')] as const];
    expect(all.filter(([, s]) => s.includes('modal-actions')).map(([f]) => f)).toEqual([]);
  });

  it('<Modal を使うファイルのボタンは footer 内にある', () => {
    for (const [f, s] of files) {
      if (f === 'Modal.tsx') continue;
      const children = modalChildren(s);
      if (children === null) continue;
      // switch・radio は操作ボタンではなく入力部品（選択肢）なので対象外
      const plain = children.replace(/<button\b(?:(?!role=|<button)[\s\S])*?role="(?:switch|radio)"/g, '');
      expect(/<Button\b|<button\b/.test(plain), `${f}: footer の外にボタンがある`).toBe(false);
    }
  });

  it('Agent を起動・競合・ショートカット・検索の各ファイルが Button を使う', () => {
    for (const f of ['LaunchDialog', 'ConflictDialog', 'ShortcutHelp', 'SearchPanel']) {
      expect(readFileSync(join(DIR, `${f}.tsx`), 'utf8'), f).toContain("from './Button'");
    }
  });
});

// 第5版V2 T7: D8 部品の統一・E10 小さな残り
describe('D8 部品の統一（r11 上位8）', () => {
  it('「未導入」の札は .badge.warn ではなく灰色の共通の札（.pill.muted）', () => {
    const launch = readFileSync(join(DIR, 'LaunchDialog.tsx'), 'utf8');
    expect(launch).not.toMatch(/badge warn">未導入/);
    expect(launch).toMatch(/className="pill muted"[^>]*>未導入/);
    expect(readFileSync('src/web/styles.css', 'utf8')).toMatch(/\.pill\.muted\s*\{/);
  });

  it('選んだ行に ✓ を出す（Launch の Agent の行）', () => {
    expect(readFileSync(join(DIR, 'LaunchDialog.tsx'), 'utf8')).toMatch(/<Check\b/);
  });
});

describe('E10 小さな残り', () => {
  it('Settings › Agents: 版が読めているときは「版を確かめられない」を出さない', () => {
    const src = readFileSync(join(DIR, 'AgentsView.tsx'), 'utf8');
    expect(src).toMatch(/a\.status === 'unknown' && !ver\b/);
  });
});
