import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
import { FileTree } from '../src/web/components/FileTree';
import { editTab, openTab, isDirty, type Tab } from '../src/web/editorState';
import { createFileAt, deleteFileAt, renameFileAt, deleteFolderAt, applyDelete, applyRename } from '../src/web/fileTreeOps';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const setup = (respond: (u: string, init?: RequestInit) => Response = () => json({ ok: true })) => {
  const calls: string[] = [];
  const f = vi.fn(async (u: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${u} ${init?.body ?? ''}`.trim());
    return respond(u, init);
  });
  return { api: createApi(f as unknown as typeof fetch), calls };
};
const tabsOf = (...paths: string[]): Tab[] => paths.reduce((t, p) => openTab(t, { path: p, content: 'x', saved: 'x' }), [] as Tab[]);

describe('ファイルの木: 新規・削除・名前変更', () => {
  test('作業場の画面の木に新規ファイルのボタンが出る', () => {
    const html = renderToStaticMarkup(
      createElement(FileTree, { entries: { '': [] }, expanded: new Set(['']), onToggle() {}, onOpen() {}, onCreate() {}, onDelete() {}, onRename() {} }),
    );
    expect(html).toContain('新規ファイル');
  });

  test('新規ボタンでパス入力して作成すると木に現れる', async () => {
    const { api, calls } = setup();
    const loadDir = vi.fn(async () => {});
    const path = await createFileAt(api, 'w1', 'src/new.ts', loadDir);
    expect(path).toBe('src/new.ts');
    expect(calls[0]).toBe('POST /api/workspaces/w1/file/create ' + JSON.stringify({ path: 'src/new.ts' }));
    expect(loadDir).toHaveBeenCalledWith('');
    expect(loadDir).toHaveBeenCalledWith('src');
  });

  test('既存パスのエラーが表示される', async () => {
    const { api } = setup(() => json({ error: '既に存在します' }, 409));
    await expect(createFileAt(api, 'w1', 'a.ts', async () => {})).rejects.toThrow('既に存在します');
  });

  test('削除は確認ダイアログの後に実行され、開いているタブが閉じる', async () => {
    const { api, calls } = setup();
    const deny = vi.fn(() => false);
    expect(await deleteFileAt(api, 'w1', 'a.ts', deny)).toBe(false);
    expect(deny).toHaveBeenCalled();
    expect(calls).toEqual([]);
    const ok = vi.fn(() => true);
    expect(await deleteFileAt(api, 'w1', 'a.ts', ok)).toBe(true);
    expect(calls[0]).toBe('DELETE /api/workspaces/w1/file?path=a.ts');
    const r = applyDelete(tabsOf('a.ts', 'b.ts', 'dir/c.ts'), 'a.ts', 'b.ts');
    expect(r.tabs.map((t) => t.path)).toEqual(['b.ts', 'dir/c.ts']);
    expect(r.active).toBe('b.ts');
    const r2 = applyDelete(tabsOf('a.ts', 'b.ts'), 'a.ts', 'a.ts');
    expect(r2.tabs.map((t) => t.path)).toEqual(['b.ts']);
    expect(r2.active).toBe('b.ts');
    expect(applyDelete(tabsOf('dir/c.ts', 'd.ts'), 'dir', 'dir/c.ts').tabs.map((t) => t.path)).toEqual(['d.ts']);
  });

  test('名前変更で開いているタブが新パスへ追従する', async () => {
    const { api, calls } = setup();
    await renameFileAt(api, 'w1', 'a.ts', 'b/a2.ts');
    expect(calls[0]).toBe('POST /api/workspaces/w1/file/rename ' + JSON.stringify({ from: 'a.ts', to: 'b/a2.ts' }));
    const r = applyRename(tabsOf('a.ts', 'z.ts'), 'a.ts', 'b/a2.ts', 'a.ts');
    expect(r.tabs.map((t) => t.path)).toEqual(['b/a2.ts', 'z.ts']);
    expect(r.active).toBe('b/a2.ts');
    expect(applyRename(tabsOf('d/x.ts'), 'd', 'e', null).tabs[0].path).toBe('e/x.ts');
  });

  test('名前変更しても未保存の変更が保持される', () => {
    const tabs = editTab(tabsOf('a.ts'), 'a.ts', 'edited');
    const r = applyRename(tabs, 'a.ts', 'n.ts', 'a.ts');
    expect(r.tabs[0]).toMatchObject({ path: 'n.ts', content: 'edited', saved: 'x' });
    expect(isDirty(r.tabs[0])).toBe(true);
  });

  test('同名への変更はエラー表示で拒否される', async () => {
    const { api, calls } = setup(() => json({ error: '同名のファイルが存在します' }, 409));
    await expect(renameFileAt(api, 'w1', 'a.ts', 'b.ts')).rejects.toThrow('同名のファイルが存在します');
    await expect(renameFileAt(setup().api, 'w1', 'a.ts', 'a.ts')).rejects.toThrow('同名');
    expect(calls.length).toBe(1);
  });

  test('フォルダの名前変更ができる', async () => {
    const { api, calls } = setup();
    await renameFileAt(api, 'w1', 'src', 'lib');
    expect(calls[0]).toBe('POST /api/workspaces/w1/file/rename ' + JSON.stringify({ from: 'src', to: 'lib' }));
    expect(applyRename(tabsOf('src/x.ts'), 'src', 'lib', null).tabs[0].path).toBe('lib/x.ts');
  });

  const folderApi = () => setup((u) => (u.includes('/folder?') && !u.includes('DELETE') ? json({ files: 5, folders: 2 }) : json({ ok: true })));

  test('フォルダ削除の確認に中身のファイル数とフォルダ数が出る', async () => {
    const { api } = folderApi();
    const msgs: string[] = [];
    await deleteFolderAt(api, 'w1', 'src', (m) => (msgs.push(m), false));
    expect(msgs[0]).toContain('ファイル 5');
    expect(msgs[0]).toContain('フォルダ 2');
  });

  test('キャンセルするとフォルダが削除されない', async () => {
    const { api, calls } = folderApi();
    expect(await deleteFolderAt(api, 'w1', 'src', () => false)).toBe(false);
    expect(calls.some((c) => c.startsWith('DELETE'))).toBe(false);
  });

  test('確定するとフォルダが削除される', async () => {
    const { api, calls } = folderApi();
    expect(await deleteFolderAt(api, 'w1', 'src', () => true)).toBe(true);
    expect(calls).toContain('DELETE /api/workspaces/w1/folder?path=src');
  });

  test('setup.txt を Setup.txt に変更できる', async () => {
    const { api, calls } = setup();
    await renameFileAt(api, 'w1', 'setup.txt', 'Setup.txt');
    expect(calls[0]).toBe('POST /api/workspaces/w1/file/rename ' + JSON.stringify({ from: 'setup.txt', to: 'Setup.txt' }));
  });
});
