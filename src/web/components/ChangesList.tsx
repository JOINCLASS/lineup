import type { Change } from '../types';

interface Props {
  changes: Change[];
  selected: string | null;
  onSelect: (path: string) => void;
}

export function ChangesList({ changes, selected, onSelect }: Props) {
  return (
    <aside className="changes">
      <div className="changes-head">変更 {changes.length}</div>
      <ul>
        {changes.map((c) => (
          <li key={c.path} className={c.path === selected ? 'active' : undefined}>
            <button type="button" className="ghost change-name" onClick={() => onSelect(c.path)}>
              <span className="status">{c.status}</span> {c.path}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
