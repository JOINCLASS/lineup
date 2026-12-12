// 一括置換 UI の純粋ロジック（選択状態と適用対象の組み立て）
export interface ReplaceMatch {
  line: number;
  before: string;
  after: string;
}
export interface ReplaceFilePreview {
  file: string;
  version: string;
  matches: ReplaceMatch[];
}
export interface ReplacePreview {
  files: ReplaceFilePreview[];
  truncated: boolean;
}
export interface ReplaceTarget {
  path: string;
  version: string;
  lines?: number[];
}
export interface ReplaceFileResult {
  path: string;
  status: number;
  replaced?: number;
  version?: string;
  error?: string;
}

export const matchKey = (file: string, line: number) => `${file}:${line}`;

/** 既定は全選択 */
export function allKeys(p: ReplacePreview): Set<string> {
  return new Set(p.files.flatMap((f) => f.matches.map((m) => matchKey(f.file, m.line))));
}

export function toggleKey(sel: Set<string>, key: string): Set<string> {
  const next = new Set(sel);
  if (!next.delete(key)) next.add(key);
  return next;
}

/** 選択された一致箇所だけを、ファイルごとの版つきで適用対象にする */
export function buildTargets(p: ReplacePreview, sel: Set<string>): ReplaceTarget[] {
  return p.files
    .map((f) => ({ path: f.file, version: f.version, lines: f.matches.map((m) => m.line).filter((n) => sel.has(matchKey(f.file, n))) }))
    .filter((t) => t.lines.length > 0);
}
