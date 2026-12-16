import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown } from 'lucide-react';
import { selectKey } from '../selectState';

export interface SelectOption { value: string; label: string; disabled?: boolean }

/** 素の select の代わり。↑↓・Home・End・Enter・Space・Esc で選べる */
export function Select({ name, value, options, onChange, label, disabled, small }: {
  /** 28px の小さい箱（上の帯用） */
  small?: boolean;
  name?: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  label?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const cur = Math.max(0, options.findIndex((o) => o.value === value));
  const [active, setActive] = useState(cur);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const selected = options[cur];

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  const pick = (i: number) => {
    const o = options[i];
    if (!o || o.disabled) return;
    onChange(o.value);
    setOpen(false);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); setActive(cur); setOpen(true); }
      return;
    }
    const r = selectKey(e.key, options.length, active);
    if (!r) return;
    e.preventDefault();
    e.stopPropagation();
    if (r.type === 'move') setActive(r.index);
    else if (r.type === 'pick') pick(r.index);
    else setOpen(false);
  };

  return (
    <div className={small ? 'select sm' : 'select'} ref={root}>
      {name && <input type="hidden" name={name} value={value} />}
      <button
        type="button" role="combobox" className="select-trigger" aria-haspopup="listbox" aria-expanded={open}
        aria-controls={`${id}-list`} aria-label={label} disabled={disabled}
        onClick={() => { setActive(cur); setOpen(!open); }} onKeyDown={onKeyDown}
      >
        <span>{selected?.label ?? ''}</span>
        <ChevronDown aria-hidden="true" />
      </button>
      {/* 閉じている間も DOM に置き（hidden）、読み上げと aria-controls の参照先を保つ */}
      {(
        <ul className="select-list" role="listbox" id={`${id}-list`} hidden={!open} onClick={(e) => e.preventDefault()}>
          {options.map((o, i) => (
            <li
              key={o.value} role="option" aria-selected={o.value === value} aria-disabled={o.disabled}
              className={i === active ? 'active' : undefined}
              onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); pick(i); }}
            >
              {o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
