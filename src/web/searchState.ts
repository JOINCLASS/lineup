export interface SearchHit {
  file: string;
  line: number;
  text: string;
}
export interface SearchResponse {
  results: SearchHit[];
  truncated: boolean;
  engine: 'ripgrep' | 'git-grep';
}

/** 結果クリック: 該当ファイルの該当行を開く */
export function openHit(hit: SearchHit, open: (path: string, line: number) => void): void {
  open(hit.file, hit.line);
}

/** 部分列として一致するか。一致したら「最初から最後までの幅」を返す（小さいほど良い） */
function span(path: string, q: string): number | null {
  const s = path.toLowerCase();
  let pos = 0;
  let first = -1;
  for (const ch of q.toLowerCase()) {
    const i = s.indexOf(ch, pos);
    if (i < 0) return null;
    if (first < 0) first = i;
    pos = i + 1;
  }
  return first < 0 ? 0 : pos - first;
}

/** あいまい一致（大文字小文字無視の部分列）。一致の幅が狭い順、同じなら短い順 */
export function fuzzyFilter(files: string[], query: string, limit = 50): string[] {
  const q = query.replace(/\s+/g, '');
  if (!q) return files.slice(0, limit);
  const scored: { f: string; w: number }[] = [];
  for (const f of files) {
    const w = span(f, q);
    if (w !== null) scored.push({ f, w });
  }
  scored.sort((a, b) => a.w - b.w || a.f.length - b.f.length || a.f.localeCompare(b.f));
  return scored.slice(0, limit).map((x) => x.f);
}

/** パレットのキー処理。新しい選択位置を返す */
export function paletteKey(key: string, candidates: string[], index: number, open: (p: string) => void, close: () => void): number {
  if (key === 'Enter') {
    const p = candidates[index];
    if (p !== undefined) {
      open(p);
      close();
    }
    return index;
  }
  if (key === 'Escape') {
    close();
    return index;
  }
  if (key === 'ArrowDown') return Math.min(index + 1, Math.max(candidates.length - 1, 0));
  if (key === 'ArrowUp') return Math.max(index - 1, 0);
  return index;
}
