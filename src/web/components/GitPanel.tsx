import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { ArrowUp, GitCommitHorizontal, GitMerge, GitPullRequest } from 'lucide-react';
import type { Capabilities, Change } from '../types';
import { canCommit, COMMIT_PLACEHOLDER, MODES, showRemoteActions, SUBJECT_LIMIT, subjectLength, type MergeMode, type VerifyState } from '../gitPanelState';
import { FileChangeBadge } from './FileChangeBadge';
import { Kbd } from './Kbd';
import { summarizeGuide, type ConflictGuideFile } from '../conflictGuide';

interface Props {
  changes: Change[];
  /** 最初の変更一覧が届くまで true。空の文の代わりに骨組みを出し、Merge を無効にする */
  loading?: boolean;
  /** 元ブランチとの差の変更件数（タスク画面と同じ数え方）。無ければ出さない */
  branchCount?: number | null;
  /** Merge 先のブランチ名（無ければ「Merge」とだけ書く） */
  baseName?: string;
  message: string;
  mergeMode: MergeMode;
  conflicts: string[];
  caps: Capabilities | null;
  selected?: string | null;
  /** 元ブランチとの差（commit 済みを含む）。未 commit が 0 でも一覧に出す */
  baseChanges?: Change[];
  /** 競合中のタスクの未解決ファイル。最上段の「競合」群に出し、見出しの数に数える */
  conflictFiles?: string[];
  /** 競合の案内（ファイルごとの印の数と塊）。あれば競合の一覧・塊・次の一歩を出す */
  conflictGuide?: ConflictGuideFile[];
  /** 「Base を取り込んで直す」（merge の途中でないとき） */
  onPrepareConflict?: () => void;
  /** 印が 0 のファイルを Stage する */
  onStageConflict?: (path: string) => void;
  onSelect?: (path: string, fromBase?: boolean) => void;
  onToggle: (c: Change) => void;
  /** まとまりをすべて Stage する（stage: true）・すべて外す（false） */
  onStageAll?: (paths: string[], stage: boolean) => void;
  onMessage: (m: string) => void;
  onCommit: () => void;
  /** タスクの Workspace でだけ渡す。空のとき「下書き」ボタンを出す */
  onDraft?: () => void;
  onMergeMode: (m: MergeMode) => void;
  onMerge: () => void;
  /** 押せない理由（タスクが作業中など）。あれば Merge を無効にして理由を出す */
  mergeDisabledReason?: string;
  /** merge の途中（Stage 0 件でも Commit で確定できる） */
  merging?: boolean;
  /** main の Workspace では Merge の導線そのものを出さない */
  hideMerge?: boolean;
  /** タスクの Workspace: 方式は Merge の確認ダイアログの中で選ぶので、欄には切り替えを出さない */
  mergeModeInDialog?: boolean;
  /** Merge 前の「検証を実行」の状態（実行中・結果）。無ければ出さない */
  verifyState?: VerifyState;
  onPush: () => void;
  onPr: () => void;
}

export { MODES };

/** パスを名前とディレクトリに分ける（名前を主に、ディレクトリを薄く出す） */
const splitPath = (path: string) => {
  const i = path.lastIndexOf('/');
  return i < 0 ? { name: path, dir: '' } : { name: path.slice(i + 1), dir: path.slice(0, i) };
};

function commitHint(message: string, stagedCount: number, merging = false, remaining: string[] = []): string {
  if (merging && remaining.length) return `未解決・未 Stage が残っています: ${remaining.join('・')}`;
  if (merging) return message.trim() ? 'merge の途中です。Commit して確定します' : 'メッセージを書くと Merge を確定できます';
  if (stagedCount === 0) return 'Stage したファイルがありません';
  if (!message.trim()) return 'メッセージを書くと Commit できます';
  return `Stage 済みの ${stagedCount} 件のファイルを Commit します`;
}

/** 右の欄: 変更（Stage 済み・未 Stage・Base との差）・Commit・Merge・Push / PR（設計 9.9） */
export function GitPanel(p: Props) {
  // 競合ファイルは最上段の「競合」群に出し、Stage 済み・未 Stage・Base との差には重ねない（Stage 済みでも未解決なら競合）
  const guide = p.conflictGuide && p.conflictGuide.length > 0 ? p.conflictGuide : null;
  const summary = guide ? summarizeGuide(guide, !!p.merging) : null;
  // 解決済み（印が 0）のファイルは「U 競合」にせず、通常の Stage・未 Stage の群で扱う。競合の一覧は未解決だけ
  const resolvedSet = new Set(p.merging && guide ? guide.filter((g) => g.marks === 0).map((g) => g.path) : []);
  const conflictSet = new Set((p.conflictFiles ?? []).filter((path) => !resolvedSet.has(path)));
  // 案内（競合の一覧）がある間は、そのファイルを下の群に重ねて出さない（右の欄は 1 つの一覧）
  const guidePaths = new Set(guide ? guide.map((g) => g.path) : []);
  const conflicts: Change[] = [...conflictSet].map((path) => {
    const c = p.changes.find((x) => x.path === path) ?? (p.baseChanges ?? []).find((x) => x.path === path);
    return { ...(c ?? { path, status: 'U' }), status: 'U' } as Change;
  });
  const rest = p.changes.filter((c) => !conflictSet.has(c.path) && !guidePaths.has(c.path)).map((c) => (resolvedSet.has(c.path) && c.status === 'U' ? { ...c, status: 'M' } : c));
  const staged = rest.filter((c) => c.staged);
  const unstaged = rest.filter((c) => !c.staged);
  // 未 commit と重ならない Base との差（commit 済み）。未 commit が 0 でも一覧に出す
  const base = (p.baseChanges ?? []).filter((b) => !conflictSet.has(b.path) && !guidePaths.has(b.path) && !p.changes.some((c) => c.path === b.path));
  // 同じファイルが Stage 済みと未 Stage の両方にあっても 1 件と数える
  const changeCount = new Set([...rest.map((c) => c.path), ...conflictSet, ...guidePaths]).size;
  const stagedAll = p.changes.filter((c) => c.staged);
  // merge の途中は、未解決（印が残る）か未 Stage のファイルが 0 になるまで確定できない
  // 変更の一覧に未 Stage の行が残るファイルが未 Stage（Stage 済みで HEAD と同じ内容になったファイルは一覧から消える）
  const unstagedPaths = new Set(p.changes.filter((c) => !c.staged).map((c) => c.path));
  const remaining = p.merging && guide ? guide.filter((g) => g.marks > 0 || unstagedPaths.has(g.path)).map((g) => g.path) : [];
  const commitOk = canCommit(p.message, stagedAll.length, !!p.merging) && remaining.length === 0;
  const subjectLen = subjectLength(p.message);
  // 2 行から最大 10 行まで自動伸長（超えたぶんは欄内でスクロール）
  const taRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = taRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  }, [p.message, p.changes.length]);

  // 読み込み中も名前と形を変えない（元ブランチが届く前は main と書く）
  const mergeLabel = p.baseName ? `${p.baseName} へ Merge` : p.loading ? 'main へ Merge' : 'Merge';

  const group = (label: string, list: Change[], opts: { fromBase?: boolean; all?: { text: string; stage: boolean }; testId?: string } = {}) =>
    list.length > 0 && (
      <div className="chg-section">
        <div className="chg-group" data-testid={opts.testId}>
          <span>{label}</span>
          <span className="n">{list.length}</span>
          {opts.all && p.onStageAll && (
            <button type="button" className="link-btn" onClick={() => p.onStageAll?.(list.map((c) => c.path), opts.all!.stage)}>{opts.all.text}</button>
          )}
        </div>
        <ul className="chg-list git-changes">
          {list.map((c) => {
            const { name, dir } = splitPath(c.path);
            return (
              <li key={(opts.fromBase ? 'base:' : '') + c.path} className={`chg-row${c.path === p.selected ? ' on' : ''}`}>
                {!opts.fromBase && <input type="checkbox" className="check" aria-label={c.staged ? `${c.path} の Stage を外す` : `${c.path} を Stage`} checked={!!c.staged} onChange={() => p.onToggle(c)} />}
                <button type="button" className="change-name" title={c.path} onClick={() => p.onSelect?.(c.path, opts.fromBase)}>
                  <span className="nm">{name}</span>
                  {dir && <span className="dir">{dir}</span>}
                </button>
                <FileChangeBadge status={c.status} />
              </li>
            );
          })}
        </ul>
      </div>
    );

  // ←→（↑↓）で方式を動かし、選んだ方へフォーカスも移す（radiogroup の決まり）
  const onModeKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const i = MODES.findIndex(([m]) => m === p.mergeMode);
    const next = MODES[(i + step + MODES.length) % MODES.length][0];
    p.onMergeMode(next);
    e.currentTarget.querySelector<HTMLElement>(`[data-value="${next}"]`)?.focus();
  };

  return (
    <section className="git-panel" aria-label="Git">
      <div className="side-head git-changes-head">
        <span>変更</span>
        {!p.loading && <span className="count-pill">{changeCount}</span>}
        {p.branchCount != null && <span className="right n" data-testid="branch-count" title="Base との差（commit 済みを含む）">Base との差 {p.branchCount}</span>}
      </div>
      <div className="ws-scroll">
        {guide && (
          <section className="conflict-guide" data-testid="conflict-guide" aria-label="競合を直す">
            <ul className="conflict-files">
              {guide.map((f) => {
                const done = !!p.merging && f.marks === 0;
                const stagedChange = p.changes.find((c) => c.path === f.path);
                const isStaged = done && !!stagedChange?.staged;
                return (
                  <li key={f.path} className="conflict-file-row" data-testid="conflict-file">
                    <div className="conflict-file-head">
                      {done && stagedChange && <input type="checkbox" className="check" aria-label={isStaged ? `${f.path} の Stage を外す` : `${f.path} を Stage`} checked={isStaged} onChange={() => p.onToggle(stagedChange)} />}
                      <button type="button" className="change-name" title={f.path} onClick={() => p.onSelect?.(f.path)}><span className="nm">{f.path}</span></button>
                      <span className={`badge ${done ? 'ok' : 'warn'}`}>{isStaged ? 'Stage 済み' : done ? '解決済み' : p.merging ? `未解決 ${f.marks} 塊` : '競合'}</span>
                      {done && !isStaged && p.onStageConflict && <button type="button" className="btn sm" onClick={() => p.onStageConflict?.(f.path)}>Stage</button>}
                    </div>
                    {f.blocks.map((b) => (
                      <div key={b.line} className="conflict-block" data-testid="conflict-block">
                        <span className="n">{b.line} 行目</span>
                        <span className="conflict-badge task">タスク側</span>
                        <pre className="mono conflict-side task"title="タスク側（このブランチ）">{b.task.slice(0, 3).join('\n')}</pre>
                        <span className="conflict-badge main">main 側</span>
                        <pre className="mono conflict-side main"title="Base 側（取り込む側）">{b.main.slice(0, 3).join('\n')}</pre>
                      </div>
                    ))}
                  </li>
                );
              })}
            </ul>
            <p className="help" data-testid="conflict-next" role="note">{summary!.step}</p>
            {!p.merging && p.onPrepareConflict && <button type="button" className="btn sm" onClick={p.onPrepareConflict}>Base を取り込んで直す</button>}
          </section>
        )}
        {group('競合', conflicts, { testId: 'group-conflict' })}
        {group('Stage 済み', staged, { all: { text: 'すべて外す', stage: false }, testId: 'group-staged' })}
        {group('未 Stage', unstaged, { all: { text: 'すべて Stage', stage: true }, testId: 'group-unstaged' })}
        {group('Base との差', base, { fromBase: true, testId: 'base-changes' })}
        {p.loading && (
          <div className="chg-skeleton" aria-busy="true" aria-label="変更を読み込み中">
            {[0, 1, 2].map((i) => <span key={i} className="skeleton" style={{ height: 24, display: 'block', margin: '6px 0' }} />)}
          </div>
        )}
        {!p.loading && changeCount === 0 && base.length === 0 && <p className="chg-empty">変更はありません。ファイルを編集するとここに表示されます</p>}
      </div>
      {changeCount > 0 && (
        <div className="commit-box">
          <div className="commit-field">
            <textarea
              ref={taRef} rows={2} className="input commit-msg" aria-label="Commit メッセージ" placeholder={COMMIT_PLACEHOLDER} value={p.message}
              onChange={(e) => p.onMessage(e.target.value)}
              onKeyDown={(e) => {
                // Enter は改行。⌘↵ / Ctrl+↵ で Commit
                if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || !commitOk) return;
                e.preventDefault();
                p.onCommit();
              }}
            />
            {subjectLen > SUBJECT_LIMIT && (
              <span className="subject-count" data-testid="subject-count" title={`件名は ${SUBJECT_LIMIT} 文字までが目安です（Commit は止めません）`}>{subjectLen}/{SUBJECT_LIMIT}</span>
            )}
          </div>
          {p.onDraft && !p.message.trim() && (
            <button type="button" className="btn md" onClick={p.onDraft} title="題名と Stage 済みファイルから下書きを作ります（手元の情報のみ）">下書き</button>
          )}
          <button type="button" className="btn primary md commit-btn" aria-label={p.merging ? 'Commit（Merge を確定する）' : 'Commit'} disabled={!commitOk} title={commitOk ? undefined : commitHint(p.message, stagedAll.length, p.merging, remaining)} onClick={p.onCommit}>
            <GitCommitHorizontal className="icon-sm" aria-hidden="true" />{p.merging ? 'Merge を確定する' : 'Commit'}<span className="kbds"><Kbd>⌘</Kbd><Kbd>↵</Kbd></span>
          </button>
          <p className="help" data-testid="commit-reason">{commitHint(p.message, stagedAll.length, p.merging, remaining)}</p>
        </div>
      )}
      {!p.hideMerge && <div className="merge-box">
        {!p.mergeModeInDialog && (
          <div className="seg-control" role="radiogroup" aria-label="Merge の方式" onKeyDown={onModeKey}>
            {MODES.map(([m, label, help]) => (
              <button key={m} type="button" role="radio" aria-checked={p.mergeMode === m} tabIndex={p.mergeMode === m ? 0 : -1} data-value={m} className="seg" title={help} onClick={() => p.onMergeMode(m)}>{label}</button>
            ))}
          </div>
        )}
        <button type="button" className="btn md merge-btn" onClick={p.onMerge} disabled={p.loading || !!p.mergeDisabledReason} title={p.mergeDisabledReason}>
          <GitMerge className="icon-sm" aria-hidden="true" />{mergeLabel}
        </button>
        {p.mergeDisabledReason && <p className="help" data-testid="merge-reason" role="note">{p.mergeDisabledReason}</p>}
        {p.verifyState && (
          <p className="help" data-testid="merge-verify" role="status">
            {p.verifyState.phase === 'running' ? '検証を実行中…' : p.verifyState.ok ? '検証に成功しました' : '検証に失敗しました'}
          </p>
        )}
        {p.conflicts.length > 0 && (
          <div className="chg-error" role="alert">
            Merge が衝突したため中止しました:
            <ul>
              {p.conflicts.map((f) => (
                <li key={f} className="mono">{f}</li>
              ))}
            </ul>
          </div>
        )}
      </div>}
      {showRemoteActions(p.caps) && (
        <div className="git-remote">
          <button type="button" className="btn" onClick={p.onPush}><ArrowUp className="icon-sm" aria-hidden="true" />Push</button>
          <button type="button" className="btn" onClick={p.onPr}><GitPullRequest className="icon-sm" aria-hidden="true" />Create PR</button>
        </div>
      )}
    </section>
  );
}
