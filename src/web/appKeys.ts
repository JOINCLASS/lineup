import { KEY_DEFS } from './keyDefs';

export type AppAction = 'next' | 'prev' | 'open' | 'create' | 'commandPalette' | 'submit' | 'terminal' | 'sidebar' | 'settings' | 'help';
interface KeyLike { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }

/** G のあとに押す T／S／W の移動先。G を押してから 1.5 秒以内だけ有効（gAt は G を押した時刻。0 は未入力） */
export function chordTarget(gAt: number, key: string, now: number): string | null {
  if (!gAt || now - gAt > 1500) return null;
  const to: Record<string, string> = { t: '/', s: '/stats', w: '/workspaces' };
  return to[key.toLowerCase()] ?? null;
}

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

/** `[` で左の欄を開閉できる幅か。1200px 以上は欄が最初から出ているので何もしない */
export function sidebarToggles(width: number): boolean {
  return width < 1200;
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
