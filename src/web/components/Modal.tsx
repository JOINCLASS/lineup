import { useEffect, useId, useRef, type ReactNode } from 'react';
import { FOCUSABLE, modalKey } from '../modalState';

/** 開いているモーダル（後ろほど最前面）。キー入力は最前面だけが受ける */
const stack: object[] = [];

/**
 * 全ダイアログ共通のモーダル。見出し・aria-modal・フォーカスの閉じ込めと戻し・Esc・外側クリックを受け持つ。
 * 閉じる操作（Esc・外側クリック）はすべて onClose に流れる。
 */
export function Modal({ title, onClose, role = 'dialog', className, footer, children }: {
  title: string;
  onClose: () => void;
  role?: 'dialog' | 'alertdialog';
  className?: string;
  /** 渡すと見本の確認ダイアログの入れ子（.dialog > .dialog-body + .dialog-foot）で描く */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = box.current;
    const items = () => Array.from(el?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    // data-initial-focus があればそこへ、無ければ入力欄、それも無ければ最初の操作部品へ
    (el?.querySelector<HTMLElement>('[data-initial-focus]') ?? items().find((x) => /^(INPUT|SELECT|TEXTAREA)$/.test(x.tagName)) ?? items()[0] ?? el)?.focus();
    const me = {};
    stack.push(me);
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me) return; // 重なったときは最前面だけが受ける
      const list = items();
      const r = modalKey(e, list.length, list.indexOf(document.activeElement as HTMLElement));
      if (!r) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (r.type === 'close') close.current();
      else if (r.type === 'focus') list[r.index]?.focus();
    };
    // 取り込み段階で受け、後ろの画面のショートカットへ漏らさない
    addEventListener('keydown', onKey, true);
    return () => {
      removeEventListener('keydown', onKey, true);
      stack.splice(stack.indexOf(me), 1);
      before?.focus?.();
    };
  }, []);

  if (footer) {
    return (
      <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div ref={box} className={`dialog${className ? ` ${className}` : ''}`} role={role} aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
          <div className="dialog-body">
            <h2 id={titleId}>{title}</h2>
            {children}
          </div>
          <div className="dialog-foot">{footer}</div>
        </div>
      </div>
    );
  }
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className={`modal${className ? ` ${className}` : ''}`} role={role} aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </div>
  );
}
