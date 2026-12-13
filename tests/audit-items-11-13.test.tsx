// 監査 作業項目 11〜13 の完了の条件（docs/audit-items-11-20.md）を DOM・スタイルで確かめる
//   11 パレットと右クリックメニュー … 作業場画面（⌘P のパレット・ファイルの木の右クリックメニュー）
//   12 全体検索を左の欄の「検索」表示へ … 作業場画面（左の欄の検索表示）
//   13 下のパネルのタブと起動のモーダル化 … 作業場画面（下のパネル・エージェント起動のモーダル）
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { FilePalette } from '../src/web/components/FilePalette';
import { SearchPanel } from '../src/web/components/SearchPanel';
import { AgentTabs } from '../src/web/components/AgentTabs';
import { LaunchDialog } from '../src/web/components/LaunchDialog';
import { lastKind, saveKind, orderKinds } from '../src/web/launchState';
import type { AgentKind, AgentSession } from '../src/web/types';

const css = readFileSync('src/web/styles.css', 'utf8');
const read = (p: string) => readFileSync(p, 'utf8');
const noop = () => {};
const rule = (sel: string) => {
  const esc = sel.replace(/[.*+?^${}()|[\]\\>]/g, '\\$&');
  return css.match(new RegExp(`(?:^|\\})\\s*${esc}\\s*\\{([^}]*)\\}`))?.[1] ?? '';
};

describe('項番 11: パレットと右クリックメニュー', () => {
  const html = renderToStaticMarkup(createElement(FilePalette, { files: ['a.ts', 'b.ts'], query: '', index: 1, onQuery: noop, onIndex: noop, onOpen: noop, onClose: noop }));
  test('パレットは画面上部の中央に固定で出る', () => {
    const r = rule('.palette');
    expect(r).toMatch(/position:\s*fixed/);
    expect(r).toMatch(/top:\s*[^;]+/);
    expect(r).toMatch(/left:\s*50%/);
    expect(r).toMatch(/translateX\(-50%\)/);
  });
  test('選択行（index）だけが active で、active の行は背景で分かる', () => {
    expect(html).toMatch(/<li class="active"><button[^>]*>b\.ts/);
    expect((html.match(/class="active"/g) ?? []).length).toBe(1);
    expect(css).toMatch(/\.palette li\.active[^{]*\{[^}]*background:\s*var\(--bg-select\)/);
  });
  test('.palette・.tree-menu に白背景を直書きしない', () => {
    for (const s of ['.palette', '.tree-menu']) expect(rule(s)).not.toMatch(/#fff\b|#ffffff|white/i);
    expect(css).not.toMatch(/\.palette[^{]*\{[^}]*background:\s*#/);
  });
  test('右クリックメニューは木の上に重ねる（絶対配置で、木を押し下げない）', () => {
    expect(rule('.tree-menu')).toMatch(/position:\s*absolute/);
    expect(rule('.file-tree')).toMatch(/position:\s*relative/);
    expect(read('src/web/components/FileTree.tsx')).toMatch(/Escape/);
  });
});

describe('項番 12: 全体検索を左の欄の「検索」表示へ', () => {
  const result = {
    truncated: false,
    engine: 'ripgrep' as const,
    results: [
      { file: 'a.ts', line: 1, text: 'foo bar' },
      { file: 'a.ts', line: 5, text: 'x foo' },
      { file: 'b.ts', line: 2, text: 'foo' },
    ],
  };
  const html = renderToStaticMarkup(createElement(SearchPanel, { query: 'foo', caseSensitive: false, result, onQuery: noop, onCase: noop, onSearch: noop, onOpen: noop }));
  test('結果はファイルごとにまとめ、該当語を強調する', () => {
    expect((html.match(/class="hit-group"/g) ?? []).length).toBe(2);
    expect((html.match(/<mark>foo<\/mark>/g) ?? []).length).toBe(3);
  });
  test('結果は青い主ボタンでなく一覧（li の ghost ボタン）で出る', () => {
    const list = html.slice(html.indexOf('search-results'));
    expect(list).not.toContain('primary');
    expect(list).toMatch(/<li/);
  });
  test('検索はエディタ領域に入らず、左の欄でファイルの木と切り替わる', () => {
    const w = read('src/web/components/WorkspaceView.tsx');
    const editor = w.slice(w.indexOf('className="editor-area"'), w.indexOf('className="changes-col"'));
    expect(editor).not.toContain('<SearchPanel');
    expect(w).toMatch(/searchOpen\s*\?\s*\(?\s*<SearchPanel/);
    expect(css).not.toMatch(/\.editor-area\s*>\s*\.search-panel/);
    expect(rule('.search-panel')).toMatch(/grid-column:\s*1/);
  });
});

describe('項番 13: 下のパネルのタブと起動のモーダル化', () => {
  const kinds: AgentKind[] = [
    { id: 'x', label: '未導入X', command: 'x', args: [], installed: false },
    { id: 'fake-a', label: '擬似エージェントA', command: 'a', args: [], installed: true },
    { id: 'fake-b', label: '擬似エージェントB', command: 'b', args: [], installed: true },
  ];
  const ag = (o: Partial<AgentSession> = {}): AgentSession => ({ id: 'a1', workspaceId: 'w', kindId: 'fake-a', status: 'idle', exitCode: null, startedAt: 0, lastOutput: '', ...o });
  const tabs = renderToStaticMarkup(createElement(AgentTabs, { agents: [ag()], kinds, active: 'a1', onSelect: noop, onStop: noop, onLaunch: noop }));
  const text = (h: string) => h.replace(/<[^>]*>/g, '');
  test('タブに「擬似エージェントA ● 入力待ち」と出る（表示名・状態の点・状態）', () => {
    expect(tabs).toContain('tab-dot idle');
    expect(text(tabs)).toMatch(/擬似エージェントA\s*●\s*入力待ち/);
    expect(tabs).not.toContain('fake-a');
  });
  test('小さな ■（停止）と、終了後は ×（閉じる）の操作がある', () => {
    expect(tabs).toMatch(/aria-label="停止"[^>]*><svg/);
    const done = renderToStaticMarkup(createElement(AgentTabs, { agents: [ag({ status: 'exited', exitCode: 0 })], kinds, active: 'a1', onSelect: noop, onStop: noop, onLaunch: noop }));
    expect(done).toMatch(/aria-label="閉じる"[^>]*><svg/);
  });
  test('起動はモーダルで、導入済みが上・未導入が下に並ぶ', () => {
    expect(orderKinds(kinds).map((k) => k.id)).toEqual(['fake-a', 'fake-b', 'x']);
    expect(read('src/web/components/LaunchDialog.tsx')).toContain('<Modal');
    const html = renderToStaticMarkup(createElement(LaunchDialog, { kinds, onLaunch: noop, onCancel: noop }));
    expect(html.indexOf('擬似エージェントA')).toBeLessThan(html.indexOf('未導入X'));
  });
  test('前回の種別が既定になる', () => {
    const mem = new Map<string, string>();
    const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    expect(lastKind(kinds, st)).toBe('fake-a');
    saveKind('fake-b', st);
    expect(lastKind(kinds, st)).toBe('fake-b');
    saveKind('x', st); // 未導入は既定にしない
    expect(lastKind(kinds, st)).toBe('fake-a');
  });
  test('起動しても端末が押し下がらない（モーダルは fixed で、端末の領域に差し込まない）', () => {
    expect(rule('.modal-backdrop')).toMatch(/position:\s*fixed/);
    const w = read('src/web/components/WorkspaceView.tsx');
    const term = w.slice(w.indexOf('className="terminal-area"'));
    expect(term.slice(0, term.indexOf('{termTab ?'))).not.toContain('<LaunchDialog');
  });
});
