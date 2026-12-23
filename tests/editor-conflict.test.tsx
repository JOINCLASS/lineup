import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
import { EditorTabs } from '../src/web/components/EditorTabs';
import { ConflictDialog } from '../src/web/components/ConflictDialog';
import { editTab, isDirty, loadTab, openTab, saveTab, takeDisk, overwriteTab, refreshTabs, confirmCloseTab, hasUnsaved, type Tab } from '../src/web/editorState';
import { confirmWindowClose, UNSAVED_MESSAGE } from '../src/electron/quitGuard';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

/** 簡易の「ディスク」。PUT は版が違えば 409 */
function fakeDisk(init: { content: string; version: string }) {
  const disk = { ...init };
  const puts: Array<{ content: string; baseVersion?: string }> = [];
  const f = vi.fn(async (_u: string, i?: RequestInit) => {
    if (i?.method === 'PUT') {
      const b = JSON.parse(String(i.body));
      puts.push({ content: b.content, baseVersion: b.baseVersion });
      if (b.baseVersion !== disk.version) return json({ error: 'ディスクの内容が変わりました', ...disk }, 409);
      disk.content = b.content;
      disk.version = 'v' + puts.length + '-new';
      return json({ ok: true, version: disk.version });
    }
    return json({ path: 'a.ts', ...disk });
  });
  return { disk, puts, api: createApi(f as unknown as typeof fetch) };
}

const conflicted = async () => {
  const d = fakeDisk({ content: 'base', version: 'v1' });
  let tabs = openTab([], await loadTab(d.api, 'w1', 'a.ts'));
  tabs = editTab(tabs, 'a.ts', 'mine');
  d.disk.content = 'theirs';
  d.disk.version = 'v2';
  tabs = await saveTab(d.api, 'w1', tabs, 'a.ts');
  return { ...d, tabs };
};

describe('409 の衝突', () => {
  test('409 で「ディスクの内容が変わりました」と差分が出る', async () => {
    const { tabs } = await conflicted();
    expect(tabs[0].conflict).toEqual({ content: 'theirs', version: 'v2' });
    expect(isDirty(tabs[0])).toBe(true);
    const Editor = ({ original, modified }: { original: string; modified: string }) => createElement('pre', null, `D[${original}|${modified}]`);
    const html = renderToStaticMarkup(createElement(ConflictDialog, { tab: tabs[0], Editor, onTakeDisk() {}, onOverwrite() {} }));
    expect(html).toContain('ディスクの内容が変わりました');
    expect(html).toContain('D[theirs|mine]');
    expect(html).toContain('ディスクを採る');
    expect(html).toContain('自分の変更で上書き');
    expect(html).toContain('両方を見て手で直す');
  });

  test('差分表示が十分な高さを持つ', async () => {
    const { tabs } = await conflicted();
    const Editor = () => createElement('pre', null, 'x');
    const html = renderToStaticMarkup(createElement(ConflictDialog, { tab: tabs[0], Editor, onTakeDisk() {}, onOverwrite() {}, onEdit() {} }));
    const m = /class="conflict-diff"[^>]*style="[^"]*height:\s*(\d+)vh/.exec(html);
    expect(m).not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(40);
  });

  test('「両方を見て手で直す」で差分エディタが編集可能になり保存できる', async () => {
    const { tabs } = await conflicted();
    const Editor = ({ editable }: { original: string; modified: string; editable?: boolean }) => createElement('pre', null, `E[${editable ? 'rw' : 'ro'}]`);
    const render = (mode?: 'manual') =>
      renderToStaticMarkup(createElement(ConflictDialog, { tab: tabs[0], Editor, onTakeDisk() {}, onOverwrite() {}, onEdit() {}, initialMode: mode }));
    expect(render()).toContain('E[ro]');
    const manual = render('manual');
    expect(manual).toContain('E[rw]');
    expect(manual).toContain('保存');
    // 編集して保存すると、最新の版を付けてディスクが編集内容になる
    const d = fakeDisk({ content: 'theirs', version: 'v2' });
    const edited = editTab(tabs, 'a.ts', 'merged');
    const out = await overwriteTab(d.api, 'w1', edited, 'a.ts');
    expect(d.disk.content).toBe('merged');
    expect(out[0].conflict).toBeUndefined();
    expect(isDirty(out[0])).toBe(false);
  });

  test('「ディスクを採る」でディスクの内容に置き換わる', async () => {
    const { tabs } = await conflicted();
    const next = takeDisk(tabs, 'a.ts');
    expect(next[0]).toMatchObject({ content: 'theirs', saved: 'theirs', version: 'v2' });
    expect(next[0].conflict).toBeUndefined();
    expect(isDirty(next[0])).toBe(false);
  });

  test('「自分の変更で上書き」で最新の版を付けて再送される', async () => {
    const { tabs } = await conflicted();
    const d = fakeDisk({ content: 'theirs', version: 'v2' });
    const out = await overwriteTab(d.api, 'w1', tabs, 'a.ts');
    expect(d.puts).toEqual([{ content: 'mine', baseVersion: 'v2' }]);
    expect(d.disk.content).toBe('mine');
    expect(out[0].conflict).toBeUndefined();
    expect(isDirty(out[0])).toBe(false);
  });
});

describe('未保存の保護', () => {
  const dirty = editTab(openTab([], { path: 'a.ts', content: 'x', saved: 'x' }), 'a.ts', 'y');
  test('未保存タブに印が出て、閉じるときに確認が出る', () => {
    const html = renderToStaticMarkup(createElement(EditorTabs, { tabs: dirty, active: 'a.ts', onSelect() {}, onClose() {} }));
    expect(html).toContain('●');
    const confirm = vi.fn(() => false);
    expect(confirmCloseTab(dirty[0], confirm)).toBe(false);
    expect(confirm).toHaveBeenCalledOnce();
    const clean = { path: 'b', content: 'x', saved: 'x' };
    const c2 = vi.fn(() => false);
    expect(confirmCloseTab(clean, c2)).toBe(true);
    expect(c2).not.toHaveBeenCalled();
    expect(hasUnsaved(dirty)).toBe(true);
    expect(hasUnsaved([clean])).toBe(false);
  });
});

describe('files-changed の自動更新', () => {
  test('未編集タブは読み直され、編集中タブは衝突表示になる', async () => {
    const d = fakeDisk({ content: 'old', version: 'v1' });
    const clean = await loadTab(d.api, 'w1', 'a.ts');
    const editing = editTab([{ ...clean, path: 'b.ts' }], 'b.ts', 'mine')[0];
    const tabs: Tab[] = [clean, editing];
    d.disk.content = 'new';
    d.disk.version = 'v2';
    const out = await refreshTabs(d.api, 'w1', tabs);
    expect(out[0]).toMatchObject({ content: 'new', saved: 'new', version: 'v2' });
    expect(out[0].conflict).toBeUndefined();
    expect(out[1].content).toBe('mine');
    expect(out[1].conflict).toEqual({ content: 'new', version: 'v2' });
  });
  test('版が同じなら何も変えない', async () => {
    const d = fakeDisk({ content: 'old', version: 'v1' });
    const tabs = [await loadTab(d.api, 'w1', 'a.ts')];
    expect(await refreshTabs(d.api, 'w1', tabs)).toEqual(tabs);
  });
});

describe('Electron の終了確認', () => {
  const mk = (unsaved: unknown) => ({ webContents: { executeJavaScript: vi.fn(async () => unsaved) } });
  test('未保存があり「やめる」を選ぶと閉じない', async () => {
    const ask = vi.fn(async () => false);
    expect(await confirmWindowClose(mk(true), ask)).toBe(false);
    expect(ask).toHaveBeenCalledWith(UNSAVED_MESSAGE);
  });
  test('未保存があり「閉じる」を選ぶと閉じる', async () => {
    expect(await confirmWindowClose(mk(true), async () => true)).toBe(true);
  });
  test('未保存が無ければ確認せず閉じる', async () => {
    const ask = vi.fn(async () => false);
    expect(await confirmWindowClose(mk(false), ask)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });
  test('状態を取れなくても閉じられる', async () => {
    const win = { webContents: { executeJavaScript: vi.fn(async () => { throw new Error('x'); }) } };
    expect(await confirmWindowClose(win, async () => false)).toBe(true);
  });
});

// r10-#5: 競合の Diff
import { splitConflict } from '../src/web/diffLayout';
describe('競合の Diff は左 main・右 タスクの2列で、印を追加行にしない', () => {
  // タスクの Workspace で Base を merge するので、HEAD（ours）= タスク側、theirs = Base 側
  const marked = 'a\n<<<<<<< HEAD\n// タスクの変更\n=======\n// base 側\n>>>>>>> main\nz\n';
  test('左右の中身に分け、印の行は消える（左 = Base 側 = theirs、右 = タスク側 = ours）', () => {
    const s = splitConflict('', marked);
    expect(s.original).toBe('a\n// base 側\nz\n');
    expect(s.modified).toBe('a\n// タスクの変更\nz\n');
    for (const t of [s.original, s.modified]) expect(t).not.toMatch(/^(<<<<<<<|=======|>>>>>>>)/m);
  });
  test('印が無ければそのまま', () => {
    expect(splitConflict('x', 'y')).toEqual({ original: 'x', modified: 'y' });
  });
});

// ---- T5: CodeLens 風ボタン・⌘K・Diff 見出し ----
import { readFileSync, existsSync } from 'node:fs';
import { paletteItems } from '../src/web/components/CommandPalette';
describe('T5 競合の塊の操作', () => {
  test('⌘K に競合の 3 コマンドが出る（塊のあるときだけ）', () => {
    const labels = (c: boolean) => paletteItems([], '', false, false, false, c).map((i) => i.label);
    expect(labels(true)).toEqual(expect.arrayContaining(['競合: main 側を使う', '競合: タスク側を使う', '競合: 両方を使う']));
    expect(labels(false).some((l) => l.startsWith('競合:'))).toBe(false);
  });
  test('ボタンは枠ありの btn sm で、塊の上に横一列（折り返さない）', () => {
    const src = readFileSync('src/web/components/MonacoPanes.tsx', 'utf8');
    expect(src).toContain("'btn sm'");
    expect(src).not.toContain('btn ghost sm');
    const css = readFileSync('src/web/styles.css', 'utf8');
    expect(css).toMatch(/\.conflict-actions\s*\{[^}]*white-space:\s*nowrap/);
    expect(css).toMatch(/\.conflict-actions\s*\{[^}]*width:\s*max-content/);
  });
  test('競合 Diff の「左 main 側 · 右 タスク側」の見出しが無い', () => {
    for (const f of ['src/web/components/TaskView.tsx', 'src/web/components/DiffViewer.tsx', 'src/shared/conflictSides.ts', 'src/web/diffLayout.ts']) {
      expect(readFileSync(f, 'utf8')).not.toMatch(/左 main 側|conflictNote/);
    }
  });
  test('Editor 下の素の diff 欄が無い', () => {
    expect(existsSync('src/web/components/DiffPanel.tsx')).toBe(false);
    expect(readFileSync('src/web/styles.css', 'utf8')).not.toMatch(/\.diff-panel\s*\{/);
  });
});

import { taskElapsedMs, taskWorkMs } from '../src/shared/task';
describe('競合中の経過時間は進行する', () => {
  test('conflict は終了扱いにせず now まで数える', () => {
    const t = { status: 'conflict' as const, createdAt: '2026-01-01T00:00:00Z', finishedAt: '2026-01-01T00:10:00Z' };
    expect(taskElapsedMs(t, Date.parse('2026-01-01T01:00:00Z'))).toBe(3600000);
  });
  test('完了は終了時刻で止まる', () => {
    const t = { status: 'completed' as const, createdAt: '2026-01-01T00:00:00Z', finishedAt: '2026-01-01T00:10:00Z' };
    expect(taskElapsedMs(t, Date.parse('2026-01-01T01:00:00Z'))).toBe(600000);
  });
  test('作業時間も conflict 中は進む', () => {
    const t = { status: 'conflict' as const, createdAt: '2026-01-01T00:00:00Z', finishedAt: '2026-01-01T00:10:00Z', stateHistory: [{ state: 'working', at: '2026-01-01T00:00:00Z' }] };
    expect(taskWorkMs(t, Date.parse('2026-01-01T01:00:00Z'))).toBe(3600000);
  });
});
