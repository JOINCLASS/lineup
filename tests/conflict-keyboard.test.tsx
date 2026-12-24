// T6: 競合画面（r12 D4 / N170）をキーボードだけで解決まで操作できる。既存ショートカットと衝突しない
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { GitPanel } from '../src/web/components/GitPanel';
import { paletteItems } from '../src/web/components/CommandPalette';
import { OPEN_PALETTE_EVENT, registerConflictKeys, silenceConflictMarkers } from '../src/web/conflictKeys';
import { appKey } from '../src/web/appKeys';
import { shortcutAction } from '../src/web/paneState';
import { KEY_DEFS, helpRows } from '../src/web/keyDefs';

const noop = () => {};
const base = {
  changes: [] as never[], message: '', mergeMode: 'ff' as const, conflicts: [] as string[], caps: { remote: false, gh: false },
  onToggle: noop, onMessage: noop, onCommit: noop, onMergeMode: noop, onMerge: noop, onPush: noop, onPr: noop,
};
const render = (o: Record<string, unknown>) => renderToStaticMarkup(createElement(GitPanel, { ...base, ...o } as never));
const k = (o: Partial<{ key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }>) => ({ key: '', metaKey: false, ctrlKey: false, shiftKey: false, ...o });

describe('マウスなしで競合を解決まで操作できる', () => {
  test('右の欄の競合ファイル名・Stage は Tab で届くボタンで、tabindex が負でない', () => {
    const html = render({
      conflictFiles: ['a.ts', 'b.ts'], merging: true, onSelect: noop, onStageConflict: noop,
      conflictGuide: [{ path: 'a.ts', marks: 0, blocks: [] }, { path: 'b.ts', marks: 1, blocks: [] }],
      changes: [{ path: 'a.ts', status: 'U' }, { path: 'b.ts', status: 'U' }],
    });
    expect(html).toMatch(/<button[^>]*class="change-name"[^>]*title="a\.ts"/);
    expect(html).toMatch(/<button[^>]*>Stage<\/button>/);
    const guide = html.split('data-testid="conflict-guide"')[1].split('</section>')[0];
    expect(guide).not.toMatch(/tabindex="-1"/);
  });
  test('Editor の中で ⌘K / Ctrl+K が Lineup のパレットを開く（Monaco の和音に取られない）', () => {
    const calls: Array<[number, () => void]> = [];
    const ed = { addCommand: (key: number, fn: () => void) => void calls.push([key, fn]) };
    const monaco = { KeyMod: { CtrlCmd: 2048 }, KeyCode: { KeyK: 41 } };
    const target = new EventTarget();
    registerConflictKeys(ed as never, monaco as never, target);
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe(2048 | 41);
    const seen = vi.fn();
    target.addEventListener(OPEN_PALETTE_EVENT, seen);
    calls[0][1]();
    expect(seen).toHaveBeenCalledTimes(1);
  });
  test('パレットの「競合: …」3 つは矢印と Enter だけで選べる並びで出る', () => {
    const only = (c: boolean) => paletteItems([], '競合', false, true, false, c).map((i) => i.label).filter((l) => l.startsWith('競合:'));
    expect(only(true)).toEqual(['競合: main 側を使う', '競合: タスク側を使う', '競合: 両方を使う']);
    expect(only(false)).toHaveLength(0);
  });
  test('競合のモデルの診断（赤い波線）を消す', () => {
    const setModelMarkers = vi.fn();
    const model = { id: 'm' };
    silenceConflictMarkers({ editor: { setModelMarkers } } as never, model as never);
    expect(setModelMarkers).toHaveBeenCalledWith(model, 'typescript', []);
    expect(setModelMarkers).toHaveBeenCalledWith(model, 'javascript', []);
  });
});

describe('既存ショートカットと衝突しない', () => {
  test('⌘K は従来どおりパレット。競合の操作は新しい 1 文字キーを奪わない', () => {
    expect(appKey(k({ key: 'k', metaKey: true }), false)).toBe('commandPalette');
    expect(appKey(k({ key: 'k', ctrlKey: true }), true)).toBe('commandPalette');
    expect(appKey(k({ key: 'k' }), true)).toBeNull(); // Editor の中の K は文字
  });
  test('Workspace のキー（保存・⌘P・検索・Terminal・分割）が従来どおり', () => {
    expect(shortcutAction(k({ key: 's', metaKey: true }))).toBe('save');
    expect(shortcutAction(k({ key: 'p', metaKey: true }))).toBe('palette');
    expect(shortcutAction(k({ key: 'F', metaKey: true, shiftKey: true }))).toBe('search');
    expect(shortcutAction(k({ key: 'j', metaKey: true }))).toBe('terminal');
    expect(shortcutAction(k({ key: '\\', metaKey: true }))).toBe('split');
  });
  test('キー定義に同じ組み合わせの重複が無く、⌘K は 1 つだけ', () => {
    const combos = Object.values(KEY_DEFS).filter((d) => 'key' in d && d.key).map((d) => `${'mod' in d && d.mod ? 'mod+' : ''}${(d as { key: string }).key}`);
    expect(new Set(combos).size).toBe(combos.length);
    expect(helpRows('workspace').filter((r) => r.keys.join('') === '⌘K')).toHaveLength(1);
  });
});
