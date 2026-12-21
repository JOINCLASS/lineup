import { useEffect, useId, useRef, type ReactNode } from 'react';
import { FOCUSABLE, modalKey } from '../modalState';

/** 開いているモーダル（後ろほど最前面）。キー入力は最前面だけが受ける */
const stack: object[] = [];

/**
 * 最後に押した（フォーカスした）ボタン。押した直後に処理中で disabled になるボタン（Discard など）は
 * ダイアログが開く前にフォーカスを失うので、ダイアログを閉じたときの戻り先をここから補う
 */
let lastTrigger: HTMLElement | null = null;
if (typeof document !== 'undefined') {
  const remember = (e: Event) => {
    const t = (e.target as HTMLElement | null)?.closest?.('button, a[href], [role="menuitem"]') as HTMLElement | null;
    if (!t || t.closest('[aria-modal="true"]')) return;
    // メニューの行は確認を開くと消える。戻り先はメニューを開いたボタン（…）にする
    const menu = t.closest('[role="menu"]');
    lastTrigger = (menu?.parentElement?.querySelector('[aria-haspopup="menu"]') as HTMLElement | null) ?? t;
  };
  document.addEventListener('click', remember, true);
  document.addEventListener('focusin', remember, true);
}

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
    const active = document.activeElement as HTMLElement | null;
    const before = active && active !== document.body && !active.closest('[role="menu"]') ? active : lastTrigger;
    const el = box.current;
    const items = () => Array.from(el?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    // data-initial-focus があればそこへ、無ければ入力欄、それも無ければ最初の操作部品へ
    (el?.querySelector<HTMLElement>('[data-initial-focus]') ?? items().find((x) => /^(INPUT|SELECT|TEXTAREA)$/.test(x.tagName)) ?? items()[0] ?? el)?.focus();
    const me = {};
    stack.push(me);
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me) return; // 重なったときは最前面だけが受ける
      // 開いている選択の箱があれば Esc はその箱に任せる（箱だけ閉じる）
      if (e.key === 'Escape' && el?.querySelector('.select-trigger[aria-expanded="true"]')) return;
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
      // 押したボタンは処理中だけ disabled になる（Discard など）ので、有効に戻るまで少し待って戻す
      let tries = 0;
      const back = () => {
        if (!before || !before.isConnected) return;
        before.focus?.();
        // 別の場所へフォーカスが移っていたら（次のダイアログなど）奪わない
        const a = document.activeElement;
        if (a !== before && (!a || a === document.body) && tries++ < 20) setTimeout(back, 50);
      };
      back();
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
