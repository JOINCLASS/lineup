import type { TreeEntry } from '../types';

interface Props {
  /** ディレクトリのパス（ルートは ''）→ 直下の一覧。未取得のディレクトリは含まれない */
  entries: Record<string, TreeEntry[]>;
  expanded: Set<string>;
  onToggle: (path: string) => void;
  onOpen: (path: string) => void;
}

export function FileTree({ entries, expanded, onToggle, onOpen }: Props) {
  const list = (dir: string) => (
    <ul className="tree">
      {(entries[dir] ?? []).map((e) => (
        <li key={e.path}>
          {e.type === 'dir' ? (
            <>
              <div className={e.ignored ? 'tree-item ignored' : 'tree-item'} onClick={() => onToggle(e.path)}>
                {expanded.has(e.path) ? '▾' : '▸'} {e.name}
              </div>
              {expanded.has(e.path) && list(e.path)}
            </>
          ) : (
            <div className={e.ignored ? 'tree-item ignored' : 'tree-item'} onClick={() => onOpen(e.path)}>
              {e.name}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
  return <div className="file-tree">{expanded.has('') && list('')}</div>;
}
