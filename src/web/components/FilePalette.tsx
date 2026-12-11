import { fuzzyFilter, paletteKey } from '../searchState';

export function FilePalette({ files, query, index, onQuery, onIndex, onOpen, onClose }: {
  files: string[];
  query: string;
  index: number;
  onQuery: (q: string) => void;
  onIndex: (i: number) => void;
  onOpen: (path: string) => void;
  onClose: () => void;
}) {
  const candidates = fuzzyFilter(files, query);
  return (
    <div className="palette" role="dialog" aria-label="ファイル検索">
      <input
        autoFocus
        placeholder="ファイル名で検索"
        value={query}
        onChange={(e) => {
          onQuery(e.target.value);
          onIndex(0);
        }}
        onKeyDown={(e) => {
          if (['Enter', 'Escape', 'ArrowDown', 'ArrowUp'].includes(e.key)) {
            e.preventDefault();
            onIndex(paletteKey(e.key, candidates, index, onOpen, onClose));
          }
        }}
      />
      <ul>
        {candidates.map((f, i) => (
          <li key={f} className={i === index ? 'active' : undefined}>
            <button
              type="button"
              onClick={() => {
                onOpen(f);
                onClose();
              }}
            >
              {f}
            </button>
          </li>
        ))}
        {candidates.length === 0 && <li className="empty">該当するファイルがありません</li>}
      </ul>
    </div>
  );
}
