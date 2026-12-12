/** モーダル内でフォーカスできる要素 */
export const FOCUSABLE = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

export type ModalKeyResult = { type: 'close' } | { type: 'focus'; index: number } | { type: 'hold' } | null;

/**
 * モーダル内のキー入力の扱い。Esc は閉じる。Tab は先頭と末尾で巡回し、外へ出さない。
 * count: フォーカスできる要素の数、index: 今フォーカスのある要素（無ければ -1）
 */
export function modalKey(e: { key: string; shiftKey: boolean }, count: number, index: number): ModalKeyResult {
  if (e.key === 'Escape') return { type: 'close' };
  if (e.key !== 'Tab') return null;
  if (count === 0) return { type: 'hold' };
  if (e.shiftKey && index <= 0) return { type: 'focus', index: count - 1 };
  if (!e.shiftKey && index >= count - 1) return { type: 'focus', index: 0 };
  return null;
}
