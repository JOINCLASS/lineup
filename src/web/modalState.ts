/** 一覧の ↑↓。移動後の位置を返す（端で止まる）。対象外のキーや空の一覧は null */
export function listKey(e: { key: string }, count: number, index: number): number | null {
  if (count === 0 || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return null;
  return e.key === 'ArrowDown' ? Math.min(count - 1, index + 1) : Math.max(0, index - 1);
}

/** モーダル内でフォーカスできる要素 */
export const FOCUSABLE = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export type ModalKeyResult = { type: 'close' } | { type: 'focus'; index: number } | { type: 'hold' } | null;

/**
 * モーダル内のキー入力の扱い。Esc は閉じる。Tab は先頭と末尾で巡回し、外へ出さない。
 * count: フォーカスできる要素の数、index: 今フォーカスのある要素（無ければ -1）
 */
export function modalKey(e: { key: string; shiftKey: boolean; isComposing?: boolean; keyCode?: number }, count: number, index: number): ModalKeyResult {
  // IME 変換中の Esc は変換の取り消しに使われるので閉じない
  if (e.key === 'Escape') return e.isComposing || e.keyCode === 229 ? null : { type: 'close' };
  if (e.key !== 'Tab') return null;
  if (count === 0) return { type: 'hold' };
  if (e.shiftKey && index <= 0) return { type: 'focus', index: count - 1 };
  if (!e.shiftKey && index >= count - 1) return { type: 'focus', index: 0 };
  return null;
}
