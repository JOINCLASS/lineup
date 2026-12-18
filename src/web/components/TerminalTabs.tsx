import { Plus, SquareTerminal, X } from 'lucide-react';
import type { TerminalInfo } from '../types';
import { IconButton } from './IconButton';

/** Workspace の Terminal のタブ（＋で追加、× で個別に閉じる。× は乗ったときと選んだときだけ見える） */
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
        <span key={t.id} className={t.id === active ? 'tab tabbtn on' : 'tab tabbtn'}>
          <SquareTerminal className="icon-sm" aria-hidden="true" />
          <button type="button" className="tab-label" aria-current={t.id === active ? 'true' : undefined} onClick={() => onSelect(t.id)}>{`Terminal ${i + 1}`}</button>
          <IconButton className="x" label="Terminal を閉じる" icon={X} onClick={() => onClose(t.id)} />
        </span>
      ))}
      <IconButton className="btn icon-only sm" label="Terminal を追加" icon={Plus} onClick={onAdd} />
    </span>
  );
}
