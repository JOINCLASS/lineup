import { readFileSync } from 'node:fs';
import { appKey, isTyping } from '../src/web/appKeys';
import { homeKey } from '../src/web/taskListState';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { PANE_MIN, DEFAULT_PANES, dragPane, loadPanes, savePanes, shortcutAction, SHORTCUTS } from '../src/web/paneState';
import { ShortcutHelp } from '../src/web/components/ShortcutHelp';

const key = (o: Partial<{ key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }>) => ({ key: '', metaKey: false, ctrlKey: false, shiftKey: false, ...o });

describe('ペインのリサイズ', () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  let localStorage = mem();
  beforeEach(() => {
    localStorage = mem();
  });

  test('境界のドラッグで大きさが変わる', () => {
    const p = dragPane(DEFAULT_PANES, 'tree', 50);
    expect(p.tree).toBe(DEFAULT_PANES.tree + 50);
    expect(dragPane(DEFAULT_PANES, 'changes', 30).changes).toBe(DEFAULT_PANES.changes - 30); // 右の幅は逆向き
    expect(dragPane(DEFAULT_PANES, 'terminal', -40).terminal).toBe(DEFAULT_PANES.terminal + 40); // 下の高さは上へで増える
  });

  test('最小幅/高さを下回らない', () => {
    expect(dragPane(DEFAULT_PANES, 'tree', -9999).tree).toBe(PANE_MIN.tree);
    expect(dragPane(DEFAULT_PANES, 'changes', 9999).changes).toBe(PANE_MIN.changes);
    expect(dragPane(DEFAULT_PANES, 'terminal', 9999).terminal).toBe(PANE_MIN.terminal);
  });

  test('サイズが再読込後も localStorage から復元される', () => {
    savePanes({ ...DEFAULT_PANES, tree: 333 }, localStorage);
    expect(loadPanes(localStorage).tree).toBe(333);
    localStorage.setItem('wb.panes', '{"tree":1,"changes":"x"}');
    const p = loadPanes(localStorage);
    expect(p.tree).toBe(PANE_MIN.tree); // 最小に丸める
    expect(p.changes).toBe(DEFAULT_PANES.changes); // 不正値は既定
    localStorage.setItem('wb.panes', 'not json');
    expect(loadPanes(localStorage)).toEqual(DEFAULT_PANES);
  });
});

describe('ショートカット', () => {
  test('Cmd+S/P/Shift+F/バッククォートが対応する操作になる', () => {
    expect(shortcutAction(key({ key: 's', metaKey: true }))).toBe('save');
    expect(shortcutAction(key({ key: 'p', metaKey: true }))).toBe('palette');
    expect(shortcutAction(key({ key: 'F', metaKey: true, shiftKey: true }))).toBe('search');
    expect(shortcutAction(key({ key: '`', metaKey: true }))).toBe('terminal');
    expect(shortcutAction(key({ key: '`', ctrlKey: true }))).toBe('terminal');
    expect(shortcutAction(key({ key: 'p' }))).toBeNull();
    expect(shortcutAction(key({ key: 'f', metaKey: true }))).toBeNull();
  });

  test('「？」で一覧が開き Esc で閉じる', () => {
    expect(shortcutAction(key({ key: '?' }), false)).toBe('help');
    expect(shortcutAction(key({ key: '?' }), true)).toBeNull(); // 入力中は開かない
    expect(shortcutAction(key({ key: 'Escape' }), false, true)).toBe('closeHelp');
    const html = renderToStaticMarkup(createElement(ShortcutHelp, { onClose: vi.fn() }));
    // 1 キー 1 箱: 箱のタグを除いた文字（⌘K）で確かめる
    const text = html.replace(/<[^>]+>/g, '');
    for (const s of SHORTCUTS) expect(text).toContain(s.keys);
    expect(html).toContain('role="dialog"');
  });
});

describe('1 文字ショートカットの抑止（フォーカス位置）', () => {
  const el = (tagName: string, over: Record<string, unknown> = {}, within = '') =>
    ({ tagName, isContentEditable: false, closest: (sel: string) => (within && sel.includes(within) ? {} : null), ...over }) as unknown as Element;
  const k = (key: string) => ({ key, metaKey: false, ctrlKey: false, shiftKey: false });

  test('Monaco にフォーカス中の a?b で一覧が開かない', () => {
    const monaco = el('TEXTAREA', {}, '.monaco-editor');
    expect(isTyping(monaco)).toBe(true);
    expect(shortcutAction(k('?'), isTyping(monaco))).toBeNull();
  });
  test('input・textarea・contenteditable フォーカス中は C が効かない', () => {
    for (const e of [el('INPUT'), el('TEXTAREA'), el('DIV', { isContentEditable: true })]) expect(appKey(k('c'), isTyping(e))).toBeNull();
    expect(appKey(k('c'), isTyping(el('BODY')))).toBe('create');
  });
  test('⌘K はコマンドを開き、浮く入力欄は開かない', () => {
    expect(appKey({ ...k('k'), metaKey: true }, false)).toBe('commandPalette');
    expect(appKey({ ...k('k'), ctrlKey: true }, true)).toBe('commandPalette');
    expect(appKey(k('c'), false)).toBe('create');
  });
  test('Terminal フォーカス中は ? C J K / が効かない', () => {
    const term = el('TEXTAREA', {}, '.xterm');
    const t = isTyping(term);
    for (const c of ['c', 'j', 'k']) expect(appKey(k(c), t)).toBeNull();
    expect(shortcutAction(k('?'), t)).toBeNull();
    expect(homeKey(k('/'), t)).toBeNull();
  });
  test('r4-#4: 浮く入力欄・⌘K は閉じるとフォーカスを開いた要素へ戻す', () => {
    const hook = readFileSync('src/web/useRestoreFocus.ts', 'utf8');
    expect(hook).toContain('export function useRestoreFocus(');
    expect(hook).toMatch(/\.focus\??\.?\(/);
    // ⌘K は Modal を使い、Modal が戻す。浮く入力欄は Modal を使わないので hook で戻す
    expect(readFileSync('src/web/components/QuickCompose.tsx', 'utf8')).toMatch(/useRestoreFocus\(\)/);
    expect(readFileSync('src/web/components/CommandPalette.tsx', 'utf8')).toContain('<Modal');
    expect(readFileSync('src/web/components/Modal.tsx', 'utf8')).toContain('before.focus');
  });
  test('WorkspaceView は isTyping で判定する', () => {
    const src = readFileSync('src/web/components/WorkspaceView.tsx', 'utf8');
    expect(src).toMatch(/isTyping\(/);
  });
});
