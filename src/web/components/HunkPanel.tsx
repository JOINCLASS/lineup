import type { DiffFile, DiffHunk } from '../hunkDiff';

interface Props {
  unstaged: DiffFile[];
  staged: DiffFile[];
  error: string;
  onStage: (file: DiffFile, hunk: DiffHunk) => void;
  onUnstage: (file: DiffFile, hunk: DiffHunk) => void;
  /** 未 stage の塊を作業ツリーから取り消す */
  onRevert?: (file: DiffFile, hunk: DiffHunk) => void;
}

function Section({ title, files, op, onClick, onRevert }: { title: string; files: DiffFile[]; op: 'stage' | 'unstage'; onClick: (f: DiffFile, h: DiffHunk) => void; onRevert?: (f: DiffFile, h: DiffHunk) => void }) {
  if (files.length === 0) return null;
  const label = op === 'stage' ? 'Stage' : 'Stage を外す';
  return (
    <div className="hunk-section">
      <div className="hunk-section-title">{title}</div>
      {files.map((f) => (
        <div key={f.path} className="hunk-file">
          <div className="hunk-file-name">{f.path}</div>
          {f.hunks.length === 0 && f.disabledReason && (
            <div className="hunk-head">
              <span className="hunk-note">{f.disabledReason}</span>
              <button type="button" className="btn sm" disabled title={f.disabledReason}>{label}</button>
            </div>
          )}
          {f.hunks.map((h, i) => (
            <div key={i} className="hunk">
              <div className="hunk-head">
                <code className="mono">{h.header}</code>
                <button type="button" className="btn sm" disabled={!!f.disabledReason} title={f.disabledReason ?? undefined} onClick={() => onClick(f, h)}>
                  {label}
                </button>
                {op === 'stage' && onRevert && (
                  <button type="button" className="btn ghost sm danger-text" disabled={!!f.disabledReason} title={f.disabledReason ?? '作業ツリーのこの塊を元に戻す'} onClick={() => onRevert(f, h)}>
                    取り消す
                  </button>
                )}
              </div>
              <pre className="hunk-body">{h.body.slice(h.header.length + 1)}</pre>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

export function HunkPanel(p: Props) {
  if (p.unstaged.length === 0 && p.staged.length === 0 && !p.error) return null;
  return (
    <div className="hunk-panel">
      {p.error && (
        <div className="error" role="alert">{p.error}</div>
      )}
      <Section title="未 Stage の変更" files={p.unstaged} op="stage" onClick={p.onStage} onRevert={p.onRevert} />
      <Section title="Stage 済みの変更" files={p.staged} op="unstage" onClick={p.onUnstage} />
    </div>
  );
}
