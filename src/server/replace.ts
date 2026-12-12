// 一括置換: プレビュー（書き換えない）と適用（版検査つき）。一致の定義は既存検索（固定文字列・大文字小文字の指定）と同じ。
import { readFileVersioned, safePath, versionOf, writeFile, VersionConflictError } from './files';
import { search } from './search';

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
  /** 指定すると、その行の一致だけを置換する（省略時はファイル内の全一致行） */
  lines?: number[];
}
export interface ReplaceFileResult {
  path: string;
  status: 200 | 400 | 404 | 409;
  replaced?: number;
  version?: string;
  currentVersion?: string;
  error?: string;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const replaceLine = (line: string, q: string, to: string, cs: boolean) => line.replace(new RegExp(escapeRe(q), cs ? 'g' : 'gi'), () => to);

export async function previewReplace(root: string, q: string, to: string, caseSensitive: boolean): Promise<ReplacePreview> {
  const found = await search(root, q, caseSensitive);
  const byFile = new Map<string, Set<number>>();
  for (const h of found.results) {
    if (!byFile.has(h.file)) byFile.set(h.file, new Set());
    byFile.get(h.file)!.add(h.line);
  }
  const files: ReplaceFilePreview[] = [];
  for (const [file, lineSet] of [...byFile].sort(([a], [b]) => a.localeCompare(b))) {
    const cur = await readFileVersioned(root, file).catch(() => null); // バイナリ・大きすぎるファイルは対象外
    if (!cur) continue;
    const lines = cur.content.split('\n');
    const matches: ReplaceMatch[] = [...lineSet]
      .sort((a, b) => a - b)
      .filter((n) => n >= 1 && n <= lines.length)
      .map((n) => ({ line: n, before: lines[n - 1], after: replaceLine(lines[n - 1], q, to, caseSensitive) }))
      .filter((m) => m.before !== m.after);
    if (matches.length) files.push({ file, version: cur.version, matches });
  }
  return { files, truncated: found.truncated };
}

/** 呼び出し側でリポジトリのロックを取ること。パスが不正なら何も書く前に PathError を投げる */
export async function applyReplace(root: string, q: string, to: string, caseSensitive: boolean, targets: ReplaceTarget[]): Promise<ReplaceFileResult[]> {
  for (const t of targets) await safePath(root, t.path);
  const results: ReplaceFileResult[] = [];
  for (const t of targets) {
    try {
      const cur = await readFileVersioned(root, t.path);
      if (cur.version !== t.version) {
        results.push({ path: t.path, status: 409, currentVersion: cur.version, error: 'ディスクの内容が変わりました' });
        continue;
      }
      const only = Array.isArray(t.lines) ? new Set(t.lines) : undefined;
      let replaced = 0;
      const next = cur.content
        .split('\n')
        .map((l, i) => {
          if (only && !only.has(i + 1)) return l;
          const r = replaceLine(l, q, to, caseSensitive);
          if (r !== l) replaced++;
          return r;
        })
        .join('\n');
      const version = replaced ? await writeFile(root, t.path, next, t.version) : versionOf(cur.content);
      results.push({ path: t.path, status: 200, replaced, version });
    } catch (e) {
      if (e instanceof VersionConflictError) results.push({ path: t.path, status: 409, currentVersion: e.version, error: e.message });
      else if ((e as { code?: string }).code === 'ENOENT') results.push({ path: t.path, status: 404, error: 'ファイルが無い' });
      else results.push({ path: t.path, status: 400, error: (e as Error).message });
    }
  }
  return results;
}
