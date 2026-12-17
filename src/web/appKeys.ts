import { KEY_DEFS } from './keyDefs';

export type AppAction = 'next' | 'prev' | 'open' | 'create' | 'commandPalette' | 'submit' | 'terminal' | 'sidebar' | 'settings' | 'help';
interface KeyLike { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }

/** 画面全体のキー。入力中（typing）は 1 文字キーと Enter を無効にし、⌘/Ctrl 付きだけ受ける */
export function appKey(e: KeyLike, typing: boolean): AppAction | null {
  const k = e.key.toLowerCase();
  if (e.metaKey || e.ctrlKey) {
    if (k === KEY_DEFS.commandPalette.key) return 'commandPalette';
    if (e.key === ',' && e.metaKey) return 'settings';
    if (k === 'j') return 'terminal';
    if (e.key === 'Enter') return 'submit';
    return null;
  }
  if (typing) return null;
  if (e.key === '?') return 'help';
  if (e.shiftKey) return null;
  if (k === 'j') return 'next';
  if (k === 'k') return 'prev';
  if (k === KEY_DEFS.create.key) return 'create';
  if (e.key === '[') return 'sidebar';
  if (e.key === 'Enter') return 'open';
  return null;
}

/** C・New task で入力欄を出す方法。ホームは入力欄へフォーカス、ほかの画面は画面を移さず浮かせる */
export function composeTarget(_page: string): 'float' {
  return 'float';
}

/** フォーカスが入力欄・選択・編集領域にあるか */
export function isTyping(el: Element | null): boolean {
  if (!el) return false;
  const h = el as HTMLElement;
  return /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || h.isContentEditable || !!el.closest('.xterm, .monaco-editor, [role="combobox"], [role="listbox"], [role="dialog"], [role="alertdialog"]');
}
