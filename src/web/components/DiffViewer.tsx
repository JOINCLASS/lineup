import { lazy, Suspense, useEffect, useState } from 'react';
import { FileCode } from 'lucide-react';

const MonacoDiff = lazy(() => import('./MonacoPanes').then((m) => ({ default: m.MonacoDiff })));
const MonacoFile = lazy(() => import('./MonacoPanes').then((m) => ({ default: m.MonacoFile })));

/** 差分の配色。Monaco に登録するテーマ名（themes.ts の THEME_NAME）と同じ */
export const DIFF_THEME = 'lineup-dark';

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

type Mode = 'diff' | 'file';

/** Monaco の差分表示。ファイルの札と Diff / File の切替つき */
export function DiffViewer({ path, original, modified }: { path: string; original: string; modified: string }) {
  const [mode, setMode] = useState<Mode>('diff');
  // Monaco はブラウザでだけ読み込む
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const base = path.slice(path.lastIndexOf('/') + 1);
  return (
    <div className="diff-viewer" data-theme-name={DIFF_THEME}>
      <div className="diff-tabs">
        <span className="file-tab" data-testid="file-tab" title={path}><FileCode className="icon-sm muted" aria-hidden="true" />{base}</span>
        <div className="seg" role="tablist" aria-label="表示の切替">
          {(['diff', 'file'] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} className={mode === m ? 'btn ghost sm on' : 'btn ghost sm'} onClick={() => setMode(m)}>{m === 'diff' ? 'Diff' : 'File'}</button>
          ))}
        </div>
      </div>
      <div className="diff-editor" data-mode={mode}>
        {mounted && (
          <Suspense fallback={null}>
            {mode === 'diff' ? <MonacoDiff path={path} original={original} modified={modified} extraOptions={{ lineNumbers: 'on', renderSideBySide: false, minimap: { enabled: false } }} /> : <MonacoFile path={path} value={modified} />}
          </Suspense>
        )}
      </div>
    </div>
  );
}
