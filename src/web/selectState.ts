export type SelectKeyResult = { type: 'move'; index: number } | { type: 'pick'; index: number } | { type: 'close' } | null;

/** Select（開いた状態）のキー操作。index は今の候補の位置 */
export function selectKey(key: string, count: number, index: number): SelectKeyResult {
  if (key === 'Escape') return { type: 'close' };
  if (count === 0) return null;
  if (key === 'ArrowDown') return { type: 'move', index: Math.min(count - 1, index + 1) };
  if (key === 'ArrowUp') return { type: 'move', index: Math.max(0, index - 1) };
  if (key === 'Home') return { type: 'move', index: 0 };
  if (key === 'End') return { type: 'move', index: count - 1 };
  if (key === 'Enter' || key === ' ') return { type: 'pick', index };
  return null;
}
