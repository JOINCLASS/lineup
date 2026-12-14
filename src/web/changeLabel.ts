// 変更の種類の札。git の記号（M・?・D など）は画面に出さない
export type ChangeKind = { label: string; cls: string };

export function changeKind(status: string): ChangeKind {
  const s = status.trim().charAt(0);
  if (s === '?' || s === 'A') return { label: '新規', cls: 'added' };
  if (s === 'D') return { label: '削除', cls: 'deleted' };
  if (s === 'R' || s === 'C') return { label: '改名', cls: 'renamed' };
  if (s === 'U') return { label: '競合', cls: 'conflict' };
  return { label: '変更', cls: 'modified' };
}
