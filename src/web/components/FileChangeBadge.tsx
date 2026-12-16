/** ファイルの変更の札（設計 7.7）。git の記号ではなく「変更・新規・削除・改名・競合」を出す */
const KINDS = {
  m: '変更',
  a: '新規',
  d: '削除',
  r: '改名',
  c: '競合',
} as const;

export function changeKind(status: string): keyof typeof KINDS {
  const s = status.trim();
  if (s.startsWith('?') || s.startsWith('A')) return 'a';
  if (s.startsWith('D')) return 'd';
  if (s.startsWith('R')) return 'r';
  if (s.startsWith('U') || s === 'C' || s === 'AA' || s === 'DD') return 'c';
  return 'm';
}

export function FileChangeBadge({ status }: { status: string }) {
  const k = changeKind(status);
  return <span className={`fstat ${k}`}>{KINDS[k]}</span>;
}
