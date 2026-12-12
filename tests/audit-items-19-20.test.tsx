// 監査 作業項目 19〜20 の完了の条件（docs/audit-items-11-20.md）を DOM・ソースで確かめる
//   19 並列で試すの本数入力 … 未導入が既定で見えない・ボタンに本数が出る
//   20 Git の欄の整理・コントラスト・空の案内 … 変更0でコミット欄が出ない・4.5:1 以上
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { RunNew } from '../src/web/components/Runs';
import { GitPanel } from '../src/web/components/GitPanel';
import { SplitEditor } from '../src/web/components/SplitEditor';

const css = readFileSync('src/web/styles.css', 'utf8');
const noop = () => {};

const kinds = [
  { id: 'claude', label: 'Claude', installed: true },
  { id: 'codex', label: 'Codex', installed: false },
];
const runNew = (counts: Record<string, number>) =>
  renderToStaticMarkup(createElement(RunNew, { kinds, branches: ['main'], instruction: 'x', baseBranch: 'main', shortName: '', counts, verifyCommand: '', busy: false, error: '', onChange: noop, onStart: noop } as never));

describe('項番 19: 並列で試すの本数入力', () => {
  test('未導入は既定で折りたたまれ（details に open なし）、導入済みは − / ＋ で並ぶ', () => {
    const h = runNew({ claude: 2 });
    const before = h.split('<details')[0];
    expect(before).toContain('Claude');
    expect(before).not.toContain('Codex');
    expect(h).toMatch(/<details(?![^>]*\bopen\b)[^>]*>[\s\S]*Codex[\s\S]*<\/details>/);
    expect(before).toContain('−');
    expect(before).toContain('＋');
    expect(before).not.toContain('type="number"');
  });
  test('開始ボタンに本数が出る', () => {
    expect(runNew({ claude: 2 })).toContain('2本で開始');
    expect(runNew({ claude: 3 })).toContain('3本で開始');
  });
});

const git = (changes: unknown[]) =>
  renderToStaticMarkup(createElement(GitPanel, { changes, message: '', mergeMode: 'ff', conflicts: [], caps: null, onToggle: noop, onMessage: noop, onCommit: noop, onMergeMode: noop, onMerge: noop, onPush: noop, onPr: noop } as never));

describe('項番 20: Git の欄', () => {
  test('変更0ならコミット欄が出ず、案内が出る', () => {
    const h = git([]);
    expect(h).not.toContain('git-commit');
    expect(h).not.toContain('コミットメッセージ');
    expect(h).toContain('変更はありません');
  });
  test('変更があればコミット欄が出て、取り込みの方式は details の中', () => {
    const h = git([{ path: 'a.ts', status: 'M', staged: true }]);
    expect(h).toContain('git-commit');
    expect(h).toMatch(/<details(?![^>]*\bopen\b)[\s\S]*早送り[\s\S]*<\/details>/);
    expect(h).toContain('ステージ済み 1');
  });
  test('作業場画面の空の状態に中央の案内が出る', () => {
    const h = renderToStaticMarkup(createElement(SplitEditor, { split: false, onToggleSplit: noop, left: { tabs: [], active: null }, right: { tabs: [], active: null }, focus: 'left', Editor: () => null, DiffEditor: () => null, onFocus: noop, onSelect: noop, onClose: noop, onChange: noop, onSave: noop, onTakeDisk: noop, onOverwrite: noop } as never));
    expect(h).toContain('⌘P');
    expect(h).toContain('エージェント');
    expect(h).toContain('最近の変更');
  });
});

// コントラスト（WCAG）
const tok = (n: string) => css.match(new RegExp('--' + n + ':\\s*(#[0-9a-fA-F]{6})'))![1];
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
  test('採用バッジ', () => {
    const r = rule('.adopted-badge');
    expect(r).not.toMatch(/#fff|#2e7d32/i);
    const fg = r.match(/color:\s*var\(--([\w-]+)\)/)![1];
    const bg = r.match(/background:\s*var\(--([\w-]+)\)/)![1];
    expect(ratio(tok(fg), tok(bg))).toBeGreaterThanOrEqual(4.5);
    expect(r).toMatch(/font-size:\s*var\(--font-xs\)/);
  });
  test('placeholder は --text-muted で背景に対し 4.5:1 以上', () => {
    expect(css).toMatch(/::placeholder\s*\{[^}]*color:\s*var\(--text-muted\)/);
    expect(ratio(tok('text-muted'), tok('bg'))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(tok('text-muted'), tok('bg-raised'))).toBeGreaterThanOrEqual(4.5);
  });
  test('無視ファイルは opacity でなく色トークン', () => {
    const r = rule('.tree-item.ignored');
    expect(r).not.toMatch(/opacity/);
    expect(r).toMatch(/color:\s*var\(--text-muted\)/);
    expect(ratio(tok('text-muted'), tok('bg-panel'))).toBeGreaterThanOrEqual(4.5);
  });
  test('12px 未満の文字が無い', () => {
    const small = (css.match(/font-size:\s*\d+(\.\d+)?px/g) ?? []).filter((m) => parseFloat(m.split(':')[1]) < 12);
    expect(small).toEqual([]);
  });
});
