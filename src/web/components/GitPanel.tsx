import { ArrowUp, GitCommitHorizontal, GitMerge, GitPullRequest } from 'lucide-react';
import type { Capabilities, Change } from '../types';
import { changeKind } from '../changeLabel';
import { canCommit, showRemoteActions, type MergeMode } from '../gitPanelState';

interface Props {
  changes: Change[];
  /** 元ブランチとの差の変更件数（タスク画面と同じ数え方）。無ければ出さない */
  branchCount?: number | null;
  message: string;
  mergeMode: MergeMode;
  conflicts: string[];
  caps: Capabilities | null;
  selected?: string | null;
  /** 元ブランチとの差（commit 済みを含む）。未 commit が 0 でも一覧に出す */
  baseChanges?: Change[];
  onSelect?: (path: string, fromBase?: boolean) => void;
  onToggle: (c: Change) => void;
  onMessage: (m: string) => void;
  onCommit: () => void;
  onMergeMode: (m: MergeMode) => void;
  onMerge: () => void;
  /** 押せない理由（タスクが作業中など）。あれば Merge を無効にして理由を出す */
  mergeDisabledReason?: string;
  onPush: () => void;
  onPr: () => void;
}

export function GitPanel(p: Props) {
  const staged = p.changes.filter((c) => c.staged);
  const unstaged = p.changes.filter((c) => !c.staged);
  const stagedCount = staged.length;
  // 未 commit と重ならない Base との差（commit 済み）。未 commit が 0 でも一覧に出す
  const base = (p.baseChanges ?? []).filter((b) => !p.changes.some((c) => c.path === b.path));
  const row = (list: Change[], fromBase = false) =>
    list.length > 0 && (
      <ul className="git-changes">
        {list.map((c) => (
          <li key={(fromBase ? 'base:' : '') + c.path} className={c.path === p.selected ? 'active' : undefined}>
            {!fromBase && <input type="checkbox" className="check" aria-label={`${c.path} をステージ`} checked={!!c.staged} onChange={() => p.onToggle(c)} />}
            <button type="button" className="ghost change-name" onClick={() => p.onSelect?.(c.path, fromBase)}>
              <span className={`status change-kind ${changeKind(c.status).cls}`}>{changeKind(c.status).label}</span> {c.path}
            </button>
          </li>
        ))}
      </ul>
    );
  return (
    <section className="git-panel">
      <div className="git-changes-head">変更 {p.changes.length}{p.branchCount != null && <span className="muted" data-testid="branch-count"> · Base との差 {p.branchCount} 件</span>}</div>
      {staged.length > 0 && <div className="git-group">Stage 済み {staged.length}</div>}
      {row(staged)}
      {unstaged.length > 0 && <div className="git-group">未 Stage {unstaged.length}</div>}
      {row(unstaged)}
      {base.length > 0 && (
        <>
          <div className="git-group" data-testid="base-changes">Base との差 {base.length}</div>
          {row(base, true)}
        </>
      )}
      {p.changes.length === 0 && base.length === 0 ? (
        <p className="empty">変更はありません。ファイルを編集するとここに表示されます</p>
      ) : p.changes.length > 0 ? (
        <div className="commit-box">
          <div className="git-commit">
            <input type="text" placeholder="Commit メッセージ" value={p.message} onChange={(e) => p.onMessage(e.target.value)} />
            <button type="button" className="btn primary" disabled={!canCommit(p.message, stagedCount)} onClick={p.onCommit}><GitCommitHorizontal aria-hidden="true" />Commit</button>
          </div>
          <p className="meta" data-testid="commit-reason">ステージ済み {stagedCount} / {p.changes.length}{stagedCount === 0 && ' · Stage したファイルがありません（左のチェックで選びます）'}</p>
        </div>
      ) : null}
      <div className="git-merge merge-box">
        <button type="button" className="btn sm" onClick={p.onMerge} disabled={!!p.mergeDisabledReason} title={p.mergeDisabledReason}><GitMerge aria-hidden="true" />Merge</button>
        {p.mergeDisabledReason && <p className="meta" data-testid="merge-reason" role="note">{p.mergeDisabledReason}</p>}
        <div className="git-merge-detail" role="radiogroup" aria-label="Merge の方式">
          <label className="radio">
            <input type="radio" className="radio-dot" name="merge-mode" value="ff" checked={p.mergeMode === 'ff'} onChange={() => p.onMergeMode('ff')} /> 早送り
          </label>
          <label className="radio">
            <input type="radio" className="radio-dot" name="merge-mode" value="merge" checked={p.mergeMode === 'merge'} onChange={() => p.onMergeMode('merge')} /> マージコミットを作る
          </label>
        </div>
      </div>
      {p.conflicts.length > 0 && (
        <div className="error" role="alert">
          Merge が衝突したため中止しました:
          <ul>
            {p.conflicts.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      )}
      {showRemoteActions(p.caps) && (
        <div className="git-remote">
          <button type="button" className="btn sm" onClick={p.onPush}><ArrowUp aria-hidden="true" />Push</button>
          <button type="button" className="btn sm" onClick={p.onPr}><GitPullRequest aria-hidden="true" />Create PR</button>
        </div>
      )}
    </section>
  );
}
