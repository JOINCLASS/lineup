// 監査 作業項目 19〜20 の完了の条件（docs/audit-items-11-20.md）を DOM・ソースで確かめる
//   20 Git の欄の整理・コントラスト・空の案内 … 変更0でコミット欄が出ない・4.5:1 以上
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { GitPanel } from '../src/web/components/GitPanel';
import { SplitEditor } from '../src/web/components/SplitEditor';

const css = readFileSync('src/web/styles.css', 'utf8');
const noop = () => {};

const git = (changes: unknown[]) =>
  renderToStaticMarkup(createElement(GitPanel, { changes, message: '', mergeMode: 'ff', conflicts: [], caps: null, onToggle: noop, onMessage: noop, onCommit: noop, onMergeMode: noop, onMerge: noop, onPush: noop, onPr: noop } as never));

describe('項番 20: Git の欄', () => {
  test('変更0ならコミット欄が出ず、案内が出る', () => {
    const h = git([]);
    expect(h).not.toContain('commit-box');
    expect(h).not.toContain('コミットメッセージ');
    expect(h).toContain('変更はありません');
  });
  test('変更があればコミット欄が出て、取り込みの方式は radiogroup（details は使わない）', () => {
    const h = git([{ path: 'a.ts', status: 'M', staged: true }]);
    expect(h).toContain('class="commit-box"');
    expect(h).toMatch(/role="radiogroup"[\s\S]*早送り/);
    expect(h.replace(/<[^>]+>/g, ' ')).toMatch(/Stage 済み\s+1/);
  });
  test('作業場画面の空の状態に中央の案内が出る', () => {
    const h = renderToStaticMarkup(createElement(SplitEditor, { split: false, left: { tabs: [], active: null }, right: { tabs: [], active: null }, focus: 'left', Editor: () => null, DiffEditor: () => null, onFocus: noop, onSelect: noop, onClose: noop, onChange: noop, onSave: noop, onTakeDisk: noop, onOverwrite: noop } as never));
    expect(h.replace(/<[^>]+>/g, '')).toContain('⌘P'); // 1 キー 1 箱（⌘ と P）
    expect(h).toContain('Agent');
    expect(h).toContain('最近の変更');
  });
});

// コントラスト（WCAG）
const tok = (n: string): string => {
  const m = css.match(new RegExp('--' + n + ':\\s*(#[0-9a-fA-F]{6}|var\\(--[a-z-]+\\))'))![1];
  return m.startsWith('var(') ? tok(m.slice(6, -1)) : m; // 旧名は v3 トークンの別名。1 段たどる
};
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const rule = (sel: string) => {
  const esc = sel.replace(/[.[\]]/g, (m) => '\\' + m);
  return css.match(new RegExp('(^|\\n)' + esc + '\\s*\\{([^}]*)\\}'))?.[2] ?? '';
};

describe('項番 20: コントラスト 4.5:1 以上', () => {
  test('placeholder は --text-muted で背景に対し 4.5:1 以上', () => {
    expect(css).toMatch(/::placeholder\s*\{[^}]*color:\s*var\(--text-muted\)/);
    expect(ratio(tok('text-muted'), tok('bg'))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(tok('text-muted'), tok('bg-raised'))).toBeGreaterThanOrEqual(4.5);
  });
  test('無視ファイルは opacity でなく色トークン', () => {
    const r = rule('.tree-item.ignored');
    expect(r).not.toMatch(/opacity/);
    expect(r).toMatch(/color:\s*var\(--text-tertiary\)/);
    expect(ratio(tok('text-tertiary'), tok('bg-app'))).toBeGreaterThanOrEqual(4.5);
  });
  test('12px 未満の文字が無い', () => {
    const small = (css.match(/font-size:\s*\d+(\.\d+)?px/g) ?? []).filter((m) => parseFloat(m.split(':')[1]) < 12);
    expect(small).toEqual([]);
  });
});
