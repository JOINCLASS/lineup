import { useRef, useState } from 'react';
import { File, Folder, FolderOpen, Plus } from 'lucide-react';
import { treeNav, type TreeNavItem } from '../fileTreeOps';
import type { TreeEntry } from '../types';

interface Props {
  /** ディレクトリのパス（ルートは ''）→ 直下の一覧。未取得のディレクトリは含まれない */
  entries: Record<string, TreeEntry[]>;
  expanded: Set<string>;
  onToggle: (path: string) => void;
  onOpen: (path: string) => void;
  /** 指定フォルダ（ルートは ''）に新規ファイルを作る */
  onCreate?: (dir: string) => void;
  onDelete?: (path: string, isDir: boolean) => void;
  onRename?: (path: string) => void;
  /** 開いているファイル（木の行を選んだ状態にする） */
  activePath?: string | null;
}

/** 右クリックで出す 新規・名前変更・削除 のメニュー */
function FileTreeMenu({ path, isDir, onCreate, onRename, onDelete, onClose }: {
  path: string;
  isDir: boolean;
  onCreate?: (dir: string) => void;
  onRename?: (path: string) => void;
  onDelete?: (path: string, isDir: boolean) => void;
  onClose: () => void;
}) {
  const item = (label: string, fn?: () => void) => (
    <button
      type="button"
      role="menuitem"
      onClick={() => {
        onClose();
        fn?.();
      }}
    >
      {label}
    </button>
  );
  const dir = isDir ? path : path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
  return (
    <div className="tree-menu" role="menu">
      {item('新規ファイル', () => onCreate?.(dir))}
      {item('名前変更', () => onRename?.(path))}
      {item('削除', () => onDelete?.(path, isDir))}
    </div>
  );
}

export function FileTree({ entries, expanded, onToggle, onOpen, onCreate, onDelete, onRename, activePath }: Props) {
  const [menu, setMenu] = useState<{ path: string; isDir: boolean } | null>(null);
  const ctx = (path: string, isDir: boolean) => (e: { preventDefault: () => void }) => {
    e.preventDefault();
    setMenu({ path, isDir });
  };
  const root = useRef<HTMLDivElement>(null);
  /** 見えている行を上から順に（キー操作の移動先） */
  const visible = (dir: string): TreeNavItem[] =>
    (entries[dir] ?? []).flatMap((e) => [{ path: e.path, isDir: e.type === 'dir' }, ...(e.type === 'dir' && expanded.has(e.path) ? visible(e.path) : [])]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && menu) {
      e.preventDefault();
      setMenu(null);
      return;
    }
    const from = (e.target as HTMLElement).closest<HTMLElement>('[data-path]')?.dataset.path;
    if (from === undefined) return;
    const r = treeNav(visible(''), expanded, from, e.key);
    if (!r.focus && !r.expand && !r.collapse) return;
    e.preventDefault();
    if (r.expand) onToggle(r.expand);
    if (r.collapse) onToggle(r.collapse);
    if (r.focus) Array.from(root.current?.querySelectorAll<HTMLElement>('[data-path]') ?? []).find((x) => x.dataset.path === r.focus)?.focus();
  };
  const list = (dir: string) => (
    <ul className="tree">
      {(entries[dir] ?? []).map((e) => (
        <li key={e.path}>
          {e.type === 'dir' ? (
            <>
              <button type="button" data-path={e.path} aria-expanded={expanded.has(e.path)} className={e.ignored ? 'ghost tree-item ignored' : 'ghost tree-item'} onClick={() => onToggle(e.path)} onContextMenu={ctx(e.path, true)}>
                {expanded.has(e.path) ? <FolderOpen className="icon-sm" data-icon="folder-open" aria-hidden="true" /> : <Folder className="icon-sm" data-icon="folder" aria-hidden="true" />}
                {e.name}
              </button>
              {expanded.has(e.path) && list(e.path)}
            </>
          ) : (
            <button type="button" data-path={e.path} aria-current={e.path === activePath ? 'true' : undefined} className={`${e.ignored ? 'ghost tree-item ignored' : 'ghost tree-item'}${e.path === activePath ? ' on' : ''}`} onClick={() => onOpen(e.path)} onContextMenu={ctx(e.path, false)}>
              <File className="icon-sm" data-icon="file" aria-hidden="true" />
              {e.name}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
  return (
    <div className="file-tree" ref={root} onKeyDown={onKeyDown}>
      {onCreate && (
        <button type="button" className="btn tree-new" onClick={() => onCreate('')}>
          <Plus className="icon-sm" aria-hidden="true" />新規ファイル
        </button>
      )}
      {menu && <FileTreeMenu {...menu} onCreate={onCreate} onRename={onRename} onDelete={onDelete} onClose={() => setMenu(null)} />}
      {expanded.has('') && list('')}
    </div>
  );
}
