import { createContext, lazy, Suspense, useContext, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { FileCode } from 'lucide-react';
import { FileChangeBadge } from './FileChangeBadge';
import { conflictNote, sideBySideFor } from '../diffLayout';
import { monacoThemeFor, THEME_NAME } from '../themes';
import { useResolvedTheme } from '../theme';

const MonacoDiff = lazy(() => import('./MonacoPanes').then((m) => ({ default: m.MonacoDiff })));
const MonacoAdded = lazy(() => import('./MonacoPanes').then((m) => ({ default: m.MonacoAdded })));
const MonacoFile = lazy(() => import('./MonacoPanes').then((m) => ({ default: m.MonacoFile })));

/** 差分の配色。Monaco に登録するテーマ名（themes.ts の THEME_NAME）と同じ */
export const DIFF_THEME = THEME_NAME;
/** 実効テーマ別の差分テーマ名 */
export const diffThemeFor = monacoThemeFor;

export { DIFF_EDITOR_OPTIONS } from './diffOptions';

/** 見本の hunk 文（@@ ... と +/-/空白の行）を、変更前・変更後の本文に分ける */
export function hunkSides(text: string): { original: string; modified: string } {
  const original: string[] = [];
  const modified: string[] = [];
  for (const l of text.split('\n')) {
    if (l.startsWith('@@')) continue;
    if (l.startsWith('+')) modified.push(l.slice(1));
    else if (l.startsWith('-')) original.push(l.slice(1));
    else {
      const body = l.startsWith(' ') ? l.slice(1) : l;
      original.push(body);
      modified.push(body);
    }
  }
  return { original: original.join('\n'), modified: modified.join('\n') };
}

export type DiffMode = 'diff' | 'file';
type Mode = DiffMode;

/** 帯を外（タスク画面の `.diff-pane` 直下）に持つとき、表示の切替（Diff / File）をここから受ける。無ければ自分で帯を出す */
export const DiffModeContext = createContext<Mode | null>(null);

/** 帯を外に持つ画面（タスク画面）が、Diff の幅で決めた並び（true: 左右）を渡す。無ければ DiffViewer が自分の幅で決める */
export const DiffLayoutContext = createContext<boolean | null>(null);

/** 入れ物の幅から左右 / 上下を決める（幅が変わったら追従） */
export function useSideBySide<T extends HTMLElement>() {
  const [el, ref] = useState<T | null>(null); // 後から現れる入れ物にも効くよう、コールバック ref にする
  const [sideBySide, setSide] = useState(false);
  useLayoutEffect(() => {
    if (!el) return;
    const measure = () => setSide(sideBySideFor(el.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return { ref, sideBySide };
}

/** 新規ファイル（変更前が空で変更後に中身がある）。Monaco の差分は空の変更前を「空の 1 行」と数え、左に空の「−」行を出すので、追加だけの表示にする */
export const isNewFileDiff = (original: string, modified: string): boolean => original === '' && modified !== '';

/** 表示中の差分と同じ数え方（行の最長共通部分列を除いた追加・削除の行数） */
export function lineStats(original: string, modified: string): { added: number; deleted: number } {
  // 末尾の改行は行として数えない（新規ファイル 'a\nb\n' は 2 行）
  const lines = (s: string) => (s === '' ? [] : (s.endsWith('\n') ? s.slice(0, -1) : s).split('\n'));
  const a = lines(original);
  const b = lines(modified);
  let prev = new Array<number>(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = new Array<number>(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j++) cur[j] = a[i - 1] === b[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
    prev = cur;
  }
  const common = prev[b.length];
  return { added: b.length - common, deleted: a.length - common };
}

/** Diff の帯（1段）: ファイル名・変更の札・増減、右に Diff / File の切替と操作 */
export function DiffBar({ path, status, added, deleted, mode, onMode, note, actions }: {
  path: string; status?: string; added?: number; deleted?: number; mode?: Mode; onMode?: (m: Mode) => void; note?: string; actions?: ReactNode;
}) {
  const base = path.slice(path.lastIndexOf('/') + 1);
  return (
    <div className="pane-head diff-bar">
      <span className="file-tab" data-testid="file-tab" title={path}><FileCode className="icon-sm muted" aria-hidden="true" /><span className="ttl mono">{base}</span></span>
      {status !== undefined && <FileChangeBadge status={status} />}
      {added !== undefined && <span className="add num">+{added}</span>}
      {deleted !== undefined && <span className="del num">{'−'}{deleted}</span>}
      {note && <span className="muted note">{note}</span>}
      <div className="right">
        {mode && onMode && (
          <div className="seg" role="tablist" aria-label="表示の切替">
            {(['diff', 'file'] as const).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} className={mode === m ? 'btn ghost sm on' : 'btn ghost sm'} onClick={() => onMode(m)}>{m === 'diff' ? 'Diff' : 'File'}</button>
            ))}
          </div>
        )}
        {actions}
      </div>
    </div>
  );
}

/** Monaco の差分表示。帯は1段（ファイルの札・増減・Diff / File の切替） */
export function DiffViewer({ path, original, modified, status = 'M', note, conflictBase }: { path: string; original: string; modified: string; status?: string; note?: string; /** 競合のファイルのとき Base 側の名前。帯に左右 / 上下の文言を出す */ conflictBase?: string }) {
  const themeName = diffThemeFor(useResolvedTheme());
  const hosted = useContext(DiffModeContext);
  const hostedSide = useContext(DiffLayoutContext);
  const own = useSideBySide<HTMLDivElement>();
  const sideBySide = hostedSide ?? own.sideBySide;
  const barNote = conflictBase ? conflictNote(conflictBase, sideBySide) : note;
  const [ownMode, setMode] = useState<Mode>('diff');
  const mode = hosted ?? ownMode;
  // Monaco はブラウザでだけ読み込む
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const { added, deleted } = lineStats(original, modified);
  const newFile = isNewFileDiff(original, modified);
  return (
    <div className="diff-viewer" data-theme-name={themeName} data-layout={sideBySide ? 'side-by-side' : 'inline'}>
      {hosted === null && <DiffBar path={path} status={status} added={added} deleted={deleted} mode={mode} onMode={setMode} note={barNote} />}
      <div className="diff-editor" data-mode={mode} data-new-file={newFile || undefined} ref={own.ref}>
        {mounted && (
          <Suspense fallback={null}>
            {mode === 'diff' && newFile ? <MonacoAdded path={path} value={modified} /> : mode === 'diff' ? <MonacoDiff path={path} original={original} modified={modified} extraOptions={{ lineNumbers: 'on', renderSideBySide: sideBySide, useInlineViewWhenSpaceIsLimited: false, minimap: { enabled: false } }} /> : <MonacoFile path={path} value={modified} />}
          </Suspense>
        )}
      </div>
    </div>
  );
}
