import type { TerminalInfo } from '../types';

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
          <button type="button" aria-label="Terminal を閉じる" onClick={() => onClose(t.id)}>閉じる</button>
        </span>
      ))}
      <button type="button" aria-label="Terminal を追加" onClick={onAdd}>＋</button>
    </span>
  );
}
