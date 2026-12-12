import { useState } from 'react';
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

export function FileTree({ entries, expanded, onToggle, onOpen, onCreate, onDelete, onRename }: Props) {
  const [menu, setMenu] = useState<{ path: string; isDir: boolean } | null>(null);
  const ctx = (path: string, isDir: boolean) => (e: { preventDefault: () => void }) => {
    e.preventDefault();
    setMenu({ path, isDir });
  };
  const list = (dir: string) => (
    <ul className="tree">
      {(entries[dir] ?? []).map((e) => (
        <li key={e.path}>
          {e.type === 'dir' ? (
            <>
              <div className={e.ignored ? 'tree-item ignored' : 'tree-item'} onClick={() => onToggle(e.path)} onContextMenu={ctx(e.path, true)}>
                {expanded.has(e.path) ? '▾' : '▸'} {e.name}
              </div>
              {expanded.has(e.path) && list(e.path)}
            </>
          ) : (
            <div className={e.ignored ? 'tree-item ignored' : 'tree-item'} onClick={() => onOpen(e.path)} onContextMenu={ctx(e.path, false)}>
              {e.name}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
  return (
    <div className="file-tree">
      {onCreate && (
        <button type="button" className="tree-new" onClick={() => onCreate('')}>
          ＋ 新規ファイル
        </button>
      )}
      {menu && <FileTreeMenu {...menu} onCreate={onCreate} onRename={onRename} onDelete={onDelete} onClose={() => setMenu(null)} />}
      {expanded.has('') && list('')}
    </div>
  );
}
