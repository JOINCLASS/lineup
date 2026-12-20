// Markdown の表示（ソース／プレビュー／並べる）をファイルごとに覚える
export type MdMode = 'source' | 'preview' | 'split';
export const MD_MODES: readonly MdMode[] = ['source', 'preview', 'split'];
const key = (path: string) => `wb.md.view:${path}`;

export function loadMdMode(path: string): MdMode {
  try {
    const v = localStorage.getItem(key(path));
    return MD_MODES.includes(v as MdMode) ? (v as MdMode) : 'preview';
  } catch {
    return 'preview';
  }
}

export function saveMdMode(path: string, mode: MdMode): void {
  try { localStorage.setItem(key(path), mode); } catch { /* 保存できなくても表示は切り替える */ }
}

/** ⌘⇧V（Ctrl+Shift+V）。ソース → プレビュー → ソース と切り替える（並べる中はソースへ） */
export const isMdToggleKey = (e: { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }): boolean =>
  (e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'v';
export const nextMdMode = (m: MdMode): MdMode => (m === 'preview' ? 'source' : m === 'source' ? 'preview' : 'source');

/** 相対パスを、Markdown のあるフォルダ基準で解決する。リポジトリの外に出るなら null */
export function resolveRepoPath(from: string, href: string): string | null {
  const clean = href.split('#')[0].split('?')[0];
  if (!clean) return null;
  let target: string;
  try { target = decodeURIComponent(clean); } catch { return null; }
  const parts = target.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const seg of target.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else parts.push(seg);
  }
  return parts.length ? parts.join('/') : null;
}
