/** ファイルの変更の札（設計 7.7）。タスク画面と Workspace で同じ「印 + 名前」（U 競合・M 変更・A 新規・D 削除・R 改名）を出す */
const KINDS = {
  m: ['M', '変更'],
  a: ['A', '新規'],
  d: ['D', '削除'],
  r: ['R', '改名'],
  c: ['U', '競合'],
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
  const [mark, label] = KINDS[k];
  return <span className={`fstat ${k}`} data-file-state={`${mark} ${label}`}><b>{mark}</b> {label}</span>;
}
