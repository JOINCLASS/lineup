import { Plus, X } from 'lucide-react';
import type { TerminalInfo } from '../types';
import { IconButton } from './IconButton';

/** 作業場の端末タブ（＋で追加、閉じるで個別に閉じる） */
export function TerminalTabs({ terminals, active, onSelect, onAdd, onClose }: {
  terminals: TerminalInfo[];
  active: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onClose: (id: string) => void;
}) {
  return (
    <span className="terminal-tabs">
      {terminals.map((t, i) => (
        <span key={t.id} className={t.id === active ? 'tab active' : 'tab'}>
          <button type="button" className="ghost" aria-current={t.id === active ? 'true' : undefined} onClick={() => onSelect(t.id)}>{`Terminal ${i + 1}`}</button>{' '}
          <IconButton label="Terminal を閉じる" icon={X} onClick={() => onClose(t.id)} />
        </span>
      ))}
      <IconButton label="Terminal を追加" icon={Plus} onClick={onAdd} />
    </span>
  );
}
