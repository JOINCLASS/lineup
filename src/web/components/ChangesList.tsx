import type { Change } from '../types';
import { changeKind } from '../changeLabel';

interface Props {
  changes: Change[];
  selected: string | null;
  onSelect: (path: string) => void;
}

export function ChangesList({ changes, selected, onSelect }: Props) {
  return (
    <aside className="changes">
      <div className="changes-head">変更 {new Set(changes.map((c) => c.path)).size}</div>
      <ul>
        {changes.map((c) => (
          <li key={c.path} className={c.path === selected ? 'active' : undefined}>
            <button type="button" className="ghost change-name" onClick={() => onSelect(c.path)}>
              <span className={`status change-kind ${changeKind(c.status).cls}`}>{changeKind(c.status).label}</span> {c.path}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
