import type { createApi } from './api';
import type { Tab } from './editorState';

type Api = ReturnType<typeof createApi>;

const parentOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const within = (p: string, base: string) => p === base || p.startsWith(base + '/');

/** 新規作成。成功したら親ディレクトリ（と ''）の一覧を取り直す。作成したパスを返す */
export async function createFileAt(api: Api, id: string, path: string, loadDir: (dir: string) => Promise<unknown>): Promise<string> {
  await api.createFile(id, path);
  const parent = parentOf(path);
  await loadDir('');
  if (parent) await loadDir(parent);
  return path;
}

/** 確認 → 削除。キャンセルなら false */
export async function deleteFileAt(api: Api, id: string, path: string, confirmFn: (m: string) => boolean | Promise<boolean>): Promise<boolean> {
  if (!(await confirmFn(`「${path}」を削除しますか？ この操作は元に戻せません。`))) return false;
  await api.deleteFile(id, path);
  return true;
}

/** 中身の数を取得 → 確認（数を表示）→ 削除。キャンセルなら false */
export async function deleteFolderAt(api: Api, id: string, path: string, confirmFn: (m: string) => boolean | Promise<boolean>): Promise<boolean> {
  const { files, folders } = await api.folderSummary(id, path);
  if (!(await confirmFn(`フォルダ「${path}」を中身ごと削除しますか？\nファイル ${files} 個・フォルダ ${folders} 個が削除されます。この操作は元に戻せません。`))) return false;
  await api.deleteFolder(id, path);
  return true;
}

export async function renameFileAt(api: Api, id: string, from: string, to: string): Promise<void> {
  if (from === to) throw new Error('同名のパスには変更できません');
  await api.renameFile(id, from, to);
}

/** 削除したパス（ディレクトリなら配下も）のタブを閉じる */
export function applyDelete(tabs: Tab[], path: string, active: string | null): { tabs: Tab[]; active: string | null } {
  const rest = tabs.filter((t) => !within(t.path, path));
  const keep = active && rest.some((t) => t.path === active) ? active : (rest[0]?.path ?? null);
  return { tabs: rest, active: keep };
}

/** 名前変更にタブを追従させる。内容・未保存の差分はそのまま */
export function applyRename(tabs: Tab[], from: string, to: string, active: string | null): { tabs: Tab[]; active: string | null } {
  const map = (p: string) => (within(p, from) ? to + p.slice(from.length) : p);
  return { tabs: tabs.map((t) => (within(t.path, from) ? { ...t, path: map(t.path) } : t)), active: active ? map(active) : active };
}

export interface TreeNavItem {
  path: string;
  isDir: boolean;
}

/**
 * 木のキー操作。items は見えている行を上から順に並べたもの。
 * ↑↓ で前後へ、Home/End で先頭・末尾へ、→ でフォルダを開く（開いていれば最初の子へ）、← で閉じる（ファイル・閉じたフォルダは親へ）
 */
export function treeNav(items: TreeNavItem[], expanded: Set<string>, from: string, key: string): { focus?: string; expand?: string; collapse?: string } {
  const i = items.findIndex((x) => x.path === from);
  if (i < 0) return {};
  const cur = items[i];
  if (key === 'ArrowDown') return i + 1 < items.length ? { focus: items[i + 1].path } : {};
  if (key === 'ArrowUp') return i > 0 ? { focus: items[i - 1].path } : {};
  if (key === 'Home') return { focus: items[0].path };
  if (key === 'End') return { focus: items[items.length - 1].path };
  if (key === 'ArrowRight') {
    if (!cur.isDir) return {};
    if (!expanded.has(cur.path)) return { expand: cur.path };
    return i + 1 < items.length && items[i + 1].path.startsWith(`${cur.path}/`) ? { focus: items[i + 1].path } : {};
  }
  if (key === 'ArrowLeft') {
    if (cur.isDir && expanded.has(cur.path)) return { collapse: cur.path };
    const parent = cur.path.includes('/') ? cur.path.slice(0, cur.path.lastIndexOf('/')) : '';
    return parent && items.some((x) => x.path === parent) ? { focus: parent } : {};
  }
  return {};
}
