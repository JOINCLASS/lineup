import { isValidElement, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUp, ArrowUpRight, Bot, ChevronRight, CircleCheck, CircleX, Copy, Ellipsis, FolderOpen, GitBranch, GitMerge, ListChecks, Pencil, RefreshCw, RotateCcw, Terminal, Trash2 } from 'lucide-react';
import type { createApi } from '../api';
import { duplicateDraft, type ComposeInitial } from '../composeState';
import { errorMessage } from '../errors';
import { humanizeGitOutput } from '../gitOutput';
import { confirmMessage } from '../confirmState';
import { notify } from '../toastState';
import { EQ_TITLE, statusKeyOf, type TaskRow } from '../taskListState';
import { canMergeConflict, conflictMergeReason } from '../../shared/mergeability';
import { STOP_AGENT_MESSAGE, isMergeConflictError, mergeGate, moreMenuItems, abortTask, completeWithMode, fixByAgent, fixInWorkspace, demoChanges, demoDiffText, demoOutputText, firstFile, savedFileDiff, localTime, relativeTime, renameTask, runVerify, sendInstruction } from '../taskViewState';
import { StatusBadge, TaskStatusIcon } from '../taskStatus';
import { useEvents } from '../useEvents';
import { statsHref, workspaceHref } from '../route';
import { copyText } from '../clipboard';
import type { Change } from '../types';
import { isFailedTask, meaningfulLine, taskElapsedMs, verifyOf } from '../../shared/task';
import { equivalent, money } from './Home';
import { elapsedText } from '../../shared/format';
import { agentDisplayName } from '../../shared/agentNames';
import { DemoTerminal } from './DemoTerminal';
import { DiffBar, DiffLayoutContext, DiffModeContext, DiffViewer, hunkSides, lineStats, useSideBySide, type DiffMode } from './DiffViewer';
import { splitConflict } from '../diffLayout';
import { FileChangeBadge } from './FileChangeBadge';
import { Kbd } from './Kbd';
import { XTerm } from './XTerm';


type Api = ReturnType<typeof createApi>;

/** 待ち（要対応・入力待ち）の合計 ms。履歴が無ければ 0 */
function waitMs(t: TaskRow, now: number): number {
  if (typeof t.waitMs === 'number') return t.waitMs;
  const h = t.stateHistory ?? [];
  let sum = 0;
  h.forEach((s, i) => {
    if (s.state !== 'waiting' && s.state !== 'attention') return;
    const end = h[i + 1] ? Date.parse(h[i + 1].at) : t.finishedAt && t.status !== 'active' ? Date.parse(t.finishedAt) : now;
    if (Number.isFinite(end)) sum += Math.max(0, end - Date.parse(s.at));
  });
  return sum;
}

const kfmt = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n));

function RelTime({ at, now }: { at: string; now: number }) {
  return <span className="rel-time" title={localTime(at)}>{relativeTime(at, now)}</span>;
}

function splitPath(p: string): [string, string] {
  const i = p.lastIndexOf('/');
  return i < 0 ? ['', p] : [p.slice(0, i + 1), p.slice(i + 1)];
}

function Crumb({ title, onRename }: { title: string; onRename: (t: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  // Escape で外れた input の blur でも commit が走るため、取り消しの印で止める
  const settled = useRef(false);
  const commit = () => {
    if (settled.current) return;
    settled.current = true;
    setEditing(false);
    if (draft.trim() !== title) onRename(draft);
  };
  return (
    <nav className="crumb" aria-label="現在地">
      <a href="/">Tasks</a>
      <ChevronRight className="icon-sm" aria-hidden="true" />
      {editing ? (
        <input
          className="here title-input" aria-label="題名" value={draft} maxLength={200} autoFocus
          onChange={(e) => setDraft(e.target.value)} onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(); else if (e.key === 'Escape') { settled.current = true; setEditing(false); } }}
        />
      ) : (
        <button type="button" className="here title-edit" title="題名を直す" onClick={() => { settled.current = false; setDraft(title); setEditing(true); }}>
          <span className="t">{title}</span><Pencil className="icon-sm pen" aria-hidden="true" />
        </button>
      )}
    </nav>
  );
}

/** Diff の読み込み中の骨格 */
function DiffSkeleton() {
  return (
    <div className="diff-skeleton" data-testid="diff-skeleton" aria-busy="true" aria-label="Diff を読み込み中">
      <div className="pane-head diff-bar"><span className="skeleton sk-file" /></div>
      <div className="diff-body sk-lines">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="sk-line"><span className="sk-no" /><span className="skeleton" style={{ width: i % 2 === 0 ? '70%' : '40%' }} /></div>
        ))}
      </div>
    </div>
  );
}

/** タスク本体が届く前の画面。パンくずと .task-head を保ち、Diff の場所に骨格を出す */
function TaskLoading({ title }: { title?: string }) {
  return (
    <>
      <header className="page-head task-head" aria-busy="true">
        <nav className="crumb" aria-label="現在地">
          <a href="/">Tasks</a>
          <ChevronRight className="icon-sm" aria-hidden="true" />
          {title ? <span className="here"><span className="t">{title}</span></span> : <span className="skeleton" style={{ width: 160, height: 14 }} />}
        </nav>
      </header>
      <div className="task-grid">
        <div className="work" style={{ gridTemplateRows: 'minmax(0, 1fr)' }}>
          <section className="diff-pane" aria-label="Diff"><DiffSkeleton /></section>
        </div>
      </div>
    </>
  );
}

/** 変更ファイルの印。未追跡（git の「??」）は「?」にせず「U」 */

export function TaskViewView({ task, changes, selected, message, busy, error, terminal, viewer, now, agentName, onSelect, onMessage, onSend, onVerify, onComplete, onAbort, onRename, onFixByAgent, onFixInWorkspace, onFocusTerminal, onRestart, onDuplicate, onCopyBranch, onStop, verifying, changesLoaded = true }: {
  task: TaskRow;
  changes: Change[];
  selected: string | null;
  message: string;
  busy: boolean;
  error: string;
  terminal: ReactNode;
  viewer: ReactNode;
  now: number;
  agentName?: string;
  onSelect: (path: string) => void;
  onMessage: (m: string) => void;
  onSend: () => void;
  onVerify: () => void;
  onComplete: () => void;
  onAbort: () => void;
  onRename: (title: string) => void;
  onFixByAgent: () => void;
  onFixInWorkspace?: () => void;
  onFocusTerminal: () => void;
  onRestart?: () => void;
  onDuplicate?: () => void;
  /** 「…」のブランチ名のコピー・Agent の停止（無ければその行は押せない） */
  onCopyBranch?: () => void;
  onStop?: () => void;
  /** 検証を実行中 */
  verifying?: boolean;
  /** 変更ファイルの読み込みが終わったか（false の間は「変更なし」を描かず骨組みを出す） */
  changesLoaded?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // 変更 0 の進行中タスクだけ「完了にする」を出す（上部の帯・⋯メニュー・⌘K）。⌘K は画面の外にあるので窓口を登録する
  // 終了コード ≠ 0 で落ちたタスクは完了にせず、「起動し直す」を primary にする
  const canCompleteEmpty = task.changes?.files === 0 && task.status === 'active';
  const failed = isFailedTask(task);
  const completeRef = useRef(onComplete);
  completeRef.current = onComplete;
  useEffect(() => {
    if (!canCompleteEmpty) return;
    const w = window as unknown as { __wbCompleteEmpty?: () => void };
    const h = () => completeRef.current();
    w.__wbCompleteEmpty = h;
    return () => { if (w.__wbCompleteEmpty === h) delete w.__wbCompleteEmpty; };
  }, [canCompleteEmpty]);
  const menuRef = useRef<HTMLDivElement>(null);
  const items = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);
  const closeMenu = (restore: boolean) => { setMenuOpen(false); if (restore) document.querySelector<HTMLElement>('.more-menu > button')?.focus(); };
  // 開くと先頭の行へフォーカス。外を押すと閉じる
  useEffect(() => {
    if (!menuOpen) return;
    items()[0]?.focus();
    const away = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.more-menu')) setMenuOpen(false); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [menuOpen]);
  const onMenuKey = (e: React.KeyboardEvent) => {
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') list[(i + 1) % list.length]?.focus();
    else if (e.key === 'ArrowUp') list[(i - 1 + list.length) % list.length]?.focus();
    else if (e.key === 'Home') list[0]?.focus();
    else if (e.key === 'End') list[list.length - 1]?.focus();
    else if (e.key === 'Escape') { e.stopPropagation(); closeMenu(true); return; }
    else if (e.key === 'Tab') { closeMenu(false); return; }
    else return;
    e.preventDefault();
  };
  const key = statusKeyOf(task);
  const v = verifyOf(task) ?? task.verifyResult;
  const discarded = task.status === 'discarded';
  // 変更が 0 件（集計済みで 0）なら Merge するものが無い
  const noChanges = task.changes?.files === 0;
  const closed = task.status !== 'active' && task.status !== 'conflict';
  // 検証が失敗のまま取り込んだ完了は、緑の「完了」にせず灰色の印にする
  const unverified = closed && !discarded && !!v && !v.ok;
  // 完了・Discard 済みは Workspace が無い。保存した差分（無ければ「差分なし」）を出す
  const saved = task.changedFiles ?? task.finalDiff?.files ?? task.lastDiff?.files ?? [];
  const shown: Change[] = !closed || changes.length > 0 ? changes : saved.map((path) => ({ path, status: 'M' }));
  // 完了は保存した Diff を出す。Discard 済みは Workspace ごと消えるので Diff の欄を出さない（設計 14 章）
  const showDiffPane = !closed || (!discarded && !!task.savedDiff);
  const gate = mergeGate({ state: verifying ? 'verifying' : key, verify: !task.verifyCommand ? 'unneeded' : v && task.verifyFreshness !== 'stale' ? (v.ok ? 'passed' : 'failed') : 'none' });
  const wait = waitMs(task, now);
  const work = Math.min(typeof task.workMs === 'number' ? task.workMs : Math.max(0, taskElapsedMs(task, now) - wait), taskElapsedMs(task, now));
  const lastLine = meaningfulLine(task.lastOutput ?? task.demoLastOutput ?? []);
  const conflict = task.status === 'conflict';
  const conflictBand = conflict && !task.conflictResolved && task.conflictFiles?.length !== 0;
  const fixed = task.finalDiff ?? task.lastDiff;
  const ch = task.changes ?? (fixed ? { files: fixed.filesChanged ?? 0, added: fixed.linesAdded ?? 0, deleted: fixed.linesDeleted ?? 0 } : { files: changes.length, added: 0, deleted: 0 });
  const cost = money(task);
  const approx = cost ? null : equivalent(task);
  const tokens = task.metrics?.tokens;
  const limitHits = task.metrics?.limitHits ?? 0;
  const limitText = `上限で停止 ${limitHits} 回・待ち ${Math.round((task.metrics?.limitWaitMs ?? 0) / 60000)} 分`;
  const costSub = [task.status === 'active' && cost ? '途中' : '', tokens ? `入力 ${kfmt(tokens.input)} · 出力 ${kfmt(tokens.output)}` : ''].filter(Boolean).join(' · ');
  const wsHref = workspaceHref(task.workspaceId);
  const selectedChange = changes.find((c) => c.path === selected);
  // Diff の帯は `.diff-pane` 直下に1段だけ。中身は表示中の差分（viewer の props）から数える
  const [diffMode, setDiffMode] = useState<DiffMode>('diff');
  const vp = isValidElement<{ path: string; original: string; modified: string; status?: string; note?: string; conflictBase?: string }>(viewer) && viewer.type === DiffViewer ? viewer.props : null;
  // 左右 / 上下は Diff の幅で決める
  const layout = useSideBySide<HTMLDivElement>();
  const diffBody = (actions: ReactNode, note?: string) => !changesLoaded && !vp ? <DiffSkeleton /> : (
    <DiffModeContext.Provider value={diffMode}>
      <DiffLayoutContext.Provider value={layout.sideBySide}>
        <DiffBar
          path={vp?.path ?? selected ?? '変更ファイルなし'} status={vp ? vp.status : selectedChange?.status} note={vp?.note ?? note}
          {...(vp ? lineStats(vp.original, vp.modified) : {})}
          mode={vp ? diffMode : undefined} onMode={setDiffMode} actions={actions}
        />
        <div className="diff-body" ref={layout.ref}>{viewer}</div>
      </DiffLayoutContext.Provider>
    </DiffModeContext.Provider>
  );
  return (
    <>
      <header className="page-head task-head">
        <Crumb key={task.title} title={task.title} onRename={onRename} />
        {unverified
          ? <span className="status s-unverified" title="検証が失敗のまま取り込みました"><CircleCheck className="icon-sm s-unverified" aria-hidden="true" /><span className="lbl">完了</span></span>
          : <StatusBadge state={key} />}
        <div className="head-actions">
          {!closed && (
            <>
              <button type="button" className="btn" onClick={onVerify} disabled={busy}><ListChecks className="icon-sm" aria-hidden="true" />検証を実行</button>
              <button type="button" className="btn danger" onClick={onAbort} disabled={busy}><Trash2 className="icon-sm" aria-hidden="true" />Discard</button>
              {conflict
                ? <button type="button" className={task.conflictResolved ? 'btn primary' : 'btn'} onClick={onComplete} disabled={busy || !canMergeConflict(task)} title={conflictMergeReason(task)}><GitMerge className="icon-sm" aria-hidden="true" />もう一度 Merge</button>
                : <button type="button" className={gate.primary ? 'btn primary' : 'btn'} onClick={onComplete} disabled={busy || !gate.allowed || noChanges} title={noChanges ? '変更がないので Merge するものがありません' : gate.reason}><GitMerge className="icon-sm" aria-hidden="true" />Merge</button>}
            </>
          )}
          <div className="more-menu">
            <button type="button" className="btn ghost icon-only" aria-label="その他" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}><Ellipsis className="icon" aria-hidden="true" /></button>
            <div className="menu-pop" role="menu" aria-label="その他" hidden={!menuOpen} ref={menuRef} onKeyDown={onMenuKey}>
              {canCompleteEmpty && <button type="button" role="menuitem" tabIndex={-1} data-menu-item="complete" className="menu-item" onClick={() => { setMenuOpen(false); onComplete(); }} disabled={busy}><CircleCheck className="icon-sm" aria-hidden="true" />完了にする</button>}
              {moreMenuItems(key).map((m) => {
                const done = (fn?: () => void) => () => { setMenuOpen(false); fn?.(); };
                switch (m) {
                  case 'rename':
                    return <button key={m} type="button" role="menuitem" tabIndex={-1} data-menu-item={m} className="menu-item" onClick={done(() => document.querySelector<HTMLElement>('.title-edit')?.click())}><Pencil className="icon-sm" aria-hidden="true" />題名を直す</button>;
                  case 'branch':
                    return <button key={m} type="button" role="menuitem" tabIndex={-1} data-menu-item={m} className="menu-item" onClick={done(onCopyBranch)} disabled={!onCopyBranch}><GitBranch className="icon-sm" aria-hidden="true" />ブランチ名をコピー</button>;
                  case 'stats':
                    return <a key={m} role="menuitem" tabIndex={-1} data-menu-item={m} className="menu-item" href={statsHref({ kind: task.kind })} onClick={() => setMenuOpen(false)}><ArrowUpRight className="icon-sm" aria-hidden="true" />Stats で見る</a>;
                  case 'duplicate':
                    return <button key={m} type="button" role="menuitem" tabIndex={-1} data-menu-item={m} className="menu-item" onClick={done(onDuplicate)} disabled={!onDuplicate}><Copy className="icon-sm" aria-hidden="true" />指示を複製して書き直す</button>;
                  case 'workspace':
                    return <a key={m} role="menuitem" tabIndex={-1} data-menu-item={m} className="menu-item" href={wsHref} onClick={() => setMenuOpen(false)}><FolderOpen className="icon-sm" aria-hidden="true" />Workspace を開く</a>;
                  default:
                    return <button key={m} type="button" role="menuitem" tabIndex={-1} data-menu-item={m} className="menu-item danger" onClick={done(onStop)} disabled={!onStop}><CircleX className="icon-sm" aria-hidden="true" />Agent を停止</button>;
                }
              })}
            </div>
          </div>
        </div>
      </header>
      {!closed && !conflict && gate.reason && <p className="merge-reason" role="note">{gate.reason}</p>}
      {key === 'attention' && !(conflict && task.conflictResolved) ? (
        <div className={`band ${key}`} role="status">
          <TaskStatusIcon state={key} />
          <div className="bt"><span className="main-line">{task.attentionReason ?? 'Agent があなたの対応を待っています'}</span></div>
          <div className="acts"><button type="button" className="btn" onClick={onFocusTerminal}>Terminal で答える<span className="kbds"><Kbd>⌘</Kbd><Kbd>J</Kbd></span></button></div>
        </div>
      ) : null}
      {conflict && task.conflictResolved && (
        <div className="band done" role="status">
          <TaskStatusIcon state="done" />
          <div className="bt"><span className="main-line">解消済み · 競合を直しました。{task.baseBranch} へ Merge できます</span></div>
        </div>
      )}
      {conflictBand && task.merging && (
        <div className="band conflict" role="status">
          <TaskStatusIcon state="conflict" />
          <div className="bt">
            <span className="main-line">Workspace で競合を直しています{task.conflictFiles ? `（残り ${task.conflictFiles.length} ファイル）` : ''}</span>
            {task.conflictFiles && task.conflictFiles.length > 0 && <span className="sub-line mono">競合: {task.conflictFiles.join(', ')}</span>}
          </div>
          <div className="acts">
            <button type="button" className="btn primary" onClick={onFixInWorkspace} disabled={busy}><FolderOpen className="icon-sm" aria-hidden="true" />Workspace を開く</button>
          </div>
        </div>
      )}
      {conflictBand && !task.merging && (
        <div className="band conflict" role="status">
          <TaskStatusIcon state="conflict" />
          <div className="bt">
            <span className="main-line">{task.baseBranch} に Merge できませんでした。{task.conflictFiles && task.conflictFiles.length > 0 ? `${task.conflictFiles.length} 件が` : '変更が'} {task.baseBranch} の変更と競合しています</span>
            {task.conflictFiles && task.conflictFiles.length > 0 && <span className="sub-line mono">競合: {task.conflictFiles.join(', ')}</span>}
            <span className="sub-line">Agent に直させるか、Workspace で直してから、もう一度 Merge します。不要なら Discard。</span>
            {/* Merge が競合で断られた知らせ（409 の文）は、帯が同じことと指示を出しているので重ねない。それ以外の失敗だけ出す */}
            {error && !isMergeConflictError(error) && <span className="sub-line band-error" role="alert">{error}</span>}
          </div>
          <div className="acts">
            <button type="button" className="btn" onClick={onFixInWorkspace} disabled={busy}><FolderOpen className="icon-sm" aria-hidden="true" />Workspace で直す</button>
            <button type="button" className="btn primary" onClick={onFixByAgent} disabled={busy}><Bot className="icon-sm" aria-hidden="true" />Agent に直させる</button>
          </div>
        </div>
      )}
      {key === 'stopped' && !closed && !(conflict && task.conflictResolved) && (
        <div className="band stopped" role="status">
          <TaskStatusIcon state="stopped" />
          <div className="bt">
            <span className="main-line">{task.agentLost ? 'Agent が止まっています（Lineup の再起動）' : task.stoppedBy === 'user' ? '停止しました（あなたが止めた）' : <>Agent が停止しています{typeof (task.exitCode ?? task.demoExitCode) === 'number' ? `（終了コード ${task.exitCode ?? task.demoExitCode}）` : ''}</>}</span>
            {lastLine && <pre className="sub-line mono last-output" aria-label="最後の出力">{lastLine}</pre>}
          </div>
          <div className="acts">
            <button type="button" className="btn" onClick={onFocusTerminal}>Terminal で全部見る</button>
            {onRestart && <button type="button" className={canCompleteEmpty && !failed ? 'btn' : 'btn primary'} onClick={onRestart} disabled={busy} title={`タスクのモデル（${task.model || '既定'}）で新しいセッションとして起動します`}><RotateCcw className="icon-sm" aria-hidden="true" />起動し直す</button>}
            {canCompleteEmpty && <button type="button" className={onRestart || failed ? 'btn' : 'btn primary'} onClick={onComplete} disabled={busy} title="変更がないので、完了にすると Workspace を削除します">完了にする</button>}
          </div>
        </div>
      )}
      {canCompleteEmpty && !(key === 'stopped' && !closed) && (
        <div className="band no-changes" role="status">
          <CircleCheck className="icon" aria-hidden="true" />
          <div className="bt"><span className="main-line">変更がありません</span><span className="sub-line">変更なしで完了にできます。不要なら Discard。</span></div>
          <div className="acts"><button type="button" className="btn primary" onClick={onComplete} disabled={busy}>完了にする</button></div>
        </div>
      )}
      {unverified && (
        <div className="band discarded" role="status">
          <CircleCheck className="icon s-unverified" aria-hidden="true" />
          <div className="bt"><span className="main-line">検証が失敗のまま取り込みました</span><span className="sub-line">検証コマンドは不合格でしたが、確認のうえ {task.baseBranch} に取り込んでいます。</span></div>
        </div>
      )}
      {discarded && (
        <div className="band discarded" role="status">
          <TaskStatusIcon state="discarded" />
          <div className="bt"><span className="main-line">このタスクは {task.discardedAt ? <RelTime at={task.discardedAt} now={now} /> : '以前'} に Discard しました。Workspace とブランチは削除済みです</span></div>
          <div className="acts"><button type="button" className="btn" onClick={onDuplicate}><Copy className="icon-sm" aria-hidden="true" />指示を複製して書き直す</button></div>
        </div>
      )}
      {error && !conflictBand && <p className="error" role="alert">{error}</p>}
      <div className="task-grid">
        <aside className="info" aria-label="タスクの情報">
          <section className="sec">
            <h2 className="sec-title">指示</h2>
            <p className="prompt">{task.prompt}</p>
          </section>
          <section className="sec">
            <div className="figures">
              <div className="figure"><div className="k">経過</div><div className="v">{elapsedText(taskElapsedMs(task, now))}</div><div className="s one-line"><span>{`作業 ${elapsedText(work)}`}</span>{wait > 0 && <span>{`うち待ち ${elapsedText(wait)}`}</span>}{limitHits > 0 && <span title={limitText}>{limitText}</span>}</div></div>
              <div className="figure"><div className="k">費用</div><div className="v">{cost ?? (approx ? <span title={EQ_TITLE}>{approx}</span> : <span className="muted">{task.billing === 'unknown' ? '—（単価が未設定）' : '—'}</span>)}</div><div className="s">{cost ? costSub : approx ? ['（API 換算）', tokens ? `入力 ${kfmt(tokens.input)} · 出力 ${kfmt(tokens.output)}` : ''].filter(Boolean).join(' ') : tokens && task.billing !== 'unknown' ? '単価が未設定' : ''}</div></div>
              <div className="figure"><div className="k">変更</div><div className="v">{ch.files}<small>ファイル</small></div><div className="s"><span className="add">+{ch.added}</span> <span className="del">−{ch.deleted}</span></div></div>
              <div className="figure"><div className="k">追加の指示</div><div className="v">{task.extraPrompts ?? 0}<small>回</small></div></div>
            </div>
          </section>
          <section className="sec">
            <dl className="dl">
              <dt>種類</dt><dd><span className="badge">{task.kind}</span></dd>
              <dt>Agent</dt><dd><Bot className="icon-sm muted" aria-hidden="true" />{`${agentName ?? task.agentKind} · ${task.model || 'CLI の既定'}`}</dd>
              <dt>Base branch</dt><dd><GitBranch className="icon-sm muted" aria-hidden="true" /><span className="mono">{task.baseBranch}</span></dd>
              <dt>Workspace</dt>
              <dd>{closed ? <span className="muted">{discarded ? '削除済み' : '取り込み済み'}</span> :<a href={wsHref} title="Workspace の画面で開く"><FolderOpen className="icon-sm" aria-hidden="true" /><span className="ell">Workspace を開く</span></a>}</dd>
              <dt>作成</dt><dd><RelTime at={task.createdAt} now={now} /></dd>
            </dl>
          </section>
          <section className="sec">
            <h2 className="sec-title">
              検証
              {v && task.verifyFreshness === 'stale' && <span className="status s-stopped" data-testid="verify-stale"><CircleX className="icon-sm" aria-hidden="true" />古い（再実行が必要）</span>}
              {v && task.verifyFreshness !== 'stale' && <span className={`status ${v.ok ? 's-done' : 's-stopped'}`}>{v.ok ? <CircleCheck className="icon-sm" aria-hidden="true" /> : <CircleX className="icon-sm" aria-hidden="true" />}{v.ok ? '合格' : '失敗'}</span>}
              {v && <RelTime at={v.at} now={now} />}
              {!closed && v && <button type="button" className="btn ghost sm act" onClick={onVerify} disabled={busy}><RefreshCw className="icon-sm" aria-hidden="true" />再実行</button>}
            </h2>
            {task.verifyCommand && <div className="mono secondary">{task.verifyCommand}</div>}
            {v && !v.ok && v.exitCode !== undefined && <p className="help" data-testid="verify-exit">終了コード {v.exitCode}</p>}
            {v ? <div className="verify-box">{v.output}</div> : <p className="help">検証は未実行</p>}
          </section>
          <section className="sec">
            <h2 className="sec-title">Diff<span className="muted num">{`${ch.files} ファイル · `}<span className="add">+{ch.added}</span> <span className="del">−{ch.deleted}</span></span></h2>
            {closed && shown.length === 0 ? (
              <p className="help">{discarded ? 'Workspace を削除したため、ファイルは開けません' : '差分なし'}</p>
            ) : (
              <ul className="files">
                {shown.map((c) => {
                  const [dir, base] = splitPath(c.path);
                  return (
                    <li key={c.path} className={c.path === selected ? 'on' : undefined} onClick={() => onSelect(c.path)}>
                      <button type="button" className="path" onClick={() => onSelect(c.path)}><bdi><span>{dir}</span><b>{base}</b></bdi></button>
                      <FileChangeBadge status={c.status} />
                      {!closed && <a className="open" href={`${wsHref}?file=${encodeURIComponent(c.path)}`} title="Workspace の画面で開く" aria-label={`${c.path} を Workspace で開く`} onClick={(e) => e.stopPropagation()}><ArrowUpRight className="icon-sm" aria-hidden="true" /></a>}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
        {closed && showDiffPane ? (
          <div className="work" style={{ gridTemplateRows: 'minmax(0, 1fr)' }}>
            <section className="diff-pane" aria-label="Diff">
              {diffBody(null, discarded ? 'Discard 前に保存した差分' : 'Merge 前に保存した差分')}
            </section>
          </div>
        ) : closed ? (
          <div className="work" style={{ gridTemplateRows: 'minmax(0, 1fr)' }}>
            <div className="pane-empty">
              <div className="empty">
                {discarded ? (
                  <>
                    <h3>Diff と Terminal はありません</h3>
                    <p>Discard で Workspace を削除しました。左の数字と検証の結果は Stats の実績に残ります。</p>
                    <p>同じ指示を別の Agent · モデルで試すときは「指示を複製して書き直す」を押します。</p>
                  </>
                ) : (
                  <>
                    <h3>{shown.length === 0 ? '差分なし' : `${ch.files} ファイルの変更を ${task.baseBranch} に取り込みました`}</h3>
                    <p>Merge 前に保存した差分です。左の数字と検証の結果は Stats の実績に残ります。</p>
                  </>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="work">
            <section className="diff-pane" aria-label="Diff">
              {diffBody(
                <>
                  <a className="btn ghost sm" href={selected ? `${wsHref}?file=${encodeURIComponent(selected)}` : wsHref}><FolderOpen className="icon-sm" aria-hidden="true" />Workspace で開く</a>
                  {selectedChange && <button type="button" className="btn ghost icon-only" aria-label="パスをコピー" onClick={() => void navigator.clipboard?.writeText(selectedChange.path)}><Copy className="icon-sm" aria-hidden="true" /></button>}
                </>,
              )}
            </section>
            <section className="term" aria-label="Terminal">
              <div className="pane-head">
                <span className="tabbtn on"><Terminal className="icon-sm" aria-hidden="true" />{agentName ?? agentDisplayName(task.agentKind)}<TaskStatusIcon state={key} /></span>
              </div>
              <div className="term-out">{terminal}</div>
              {key !== 'stopped' && <form className="composer reply" onSubmit={(e) => { e.preventDefault(); onSend(); }}>
                <textarea
                  className="composer-input" name="message" rows={1} aria-label="追加の指示" placeholder="Agent に追加の指示を送る" value={message}
                  onChange={(e) => onMessage(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); onSend(); } }}
                />
                <div className="composer-bar">
                  <span className="spacer" />
                  <span className="composer-meta"><span className="kbds"><Kbd>⌘</Kbd><Kbd>↵</Kbd></span>送信</span>
                  <button type="submit" className="btn primary icon-only" aria-label="送信" disabled={busy || closed || !message.trim()}><ArrowUp className="icon-sm" aria-hidden="true" /></button>
                </div>
              </form>}
            </section>
          </div>
        )}
      </div>
    </>
  );
}

/** /tasks/:id。端末・変更差分・追加の指示・検証・Merge・Discard を既存部品で組み立てる */
export function TaskView({ api, id, token, titleHint, onLeave, onCompose }: { api: Api; id: string; token?: string; titleHint?: string; onLeave: (href: string) => void; onCompose: (d: ComposeInitial) => void }) {
  const [task, setTask] = useState<TaskRow | null>(null);
  const [changes, setChanges] = useState<Change[]>([]);
  const [changesLoaded, setChangesLoaded] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [diff, setDiff] = useState<{ head: string; working: string } | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [kindLabels, setKindLabels] = useState<Map<string, string>>(new Map());

  const load = useCallback(() => {
    api.task(id).then((t) => {
      setTask(t);
      // 競合ファイルには競合の札（U）を付ける
      const mark = (list: Array<{ path: string; status: string }>): Change[] => list.map((c) => (t.status === 'conflict' && t.conflictFiles?.includes(c.path) ?{ ...c, status: 'U' } : c));
      if (t.status !== 'active' && t.status !== 'conflict') {
        // 完了・Discard 済みは保存した差分の一覧
        setChanges(mark(t.changedEntries ?? (t.changedFiles ?? []).map((path) => ({ path, status: 'M' }))));
        setChangesLoaded(true);
        return undefined;
      }
      // 見本モードの変更ファイルは Workspace の実体が無いので、見本の差分を使う
      if (t.demoDiff) { setChanges(demoChanges(t) as Change[]); setChangesLoaded(true); return undefined; }
      // merge-base 基準（commit 済み・未 commit を含む）。競合中も読める
      return api.changes(t.workspaceId, t.baseBranch).then((l) => { setChanges(mark(l)); setChangesLoaded(true); });
    }).catch((e: unknown) => { setError(errorMessage(e)); setChangesLoaded(true); });
  }, [api, id]);
  useEffect(load, [load]);
  useEvents(() => load(), token);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    api.taskOptions().then((o) => setKindLabels(new Map(o.kinds.map((k) => [k.id, k.label])))).catch(() => {});
  }, [api]);

  const current = firstFile(changes, selected);
  const workspaceId = task?.workspaceId;
  const baseBranch = task?.baseBranch;
  const isDemo = !!task?.demoDiff;
  const closedDiscard =!!task && task.status !== 'active' && task.status !== 'conflict';
  // 競合しているファイルは、左 = Base branch の最新・右 = タスクのブランチ（サーバーの左右決定関数。準備の前後で変わらない）
  const conflictDiff = task?.status === 'conflict' && changes.find((c) => c.path === current)?.status === 'U';
  useEffect(() => {
    if (!workspaceId || !current || closedDiscard || isDemo) { setDiff(null); return; }
    api.diff(workspaceId, current, baseBranch, conflictDiff).then(setDiff, (e: unknown) => setError(errorMessage(e)));
  }, [api, workspaceId, current, changes, closedDiscard, isDemo, baseBranch, conflictDiff]);

  if (!task) return error ? <p className="error">{error}</p> : <TaskLoading title={titleHint} />;

  const act = async (fn: () => Promise<{ ok: boolean; error?: string; href?: string }>) => {
    setBusy(true);
    setError('');
    const r = await fn();
    setBusy(false);
    if (r.ok) {
      if (r.href) onLeave(r.href);
      else load();
    } else if (r.error) setError(humanizeGitOutput(r.error));
  };

  const verifyNow = async () => {
    setVerifying(true);
    try {
      const r = await runVerify(api, id);
      return r.ok ? { ok: true as const } : r;
    } finally { setVerifying(false); }
  };

  const liveId = task.agentId;
  let termNode: ReactNode = <p className="term-empty">Agent は動いていません</p>;
  if (liveId) termNode = <XTerm key={liveId} path={`/ws/agent/${liveId}`} token={token} />;
  else if (demoOutputText(task)) termNode = <DemoTerminal task={task} />;
  // 停止した Agent の終了コードと最後の出力は上の帯に出すので、Terminal では重ねない
  const demoText = current ? demoDiffText(task, current) : null;
  const demoSides = demoText ? hunkSides(demoText) : null;
  const savedText = current && task.savedDiff ? savedFileDiff(task.savedDiff, current) : null;
  const savedSides = savedText ? hunkSides(savedText) : null;
  const curStatus = changes.find((c) => c.path === current)?.status ?? 'M';
  // 競合しているファイルは、どちらの側かを帯で言う（左: Base の側 / 右: タスクの変更）
  // 印（<<<<<<< など）は追加の行として出さず、左右の中身に分ける。帯の文言は DiffViewer / 上の帯が列の並びに合わせて出す
  const conflictBase = task.status === 'conflict' && curStatus === 'U' ? task.baseBranch : undefined;
  // 実 Workspace の Diff は左右がサーバーで決まる（印を含まない）。見本の差分だけ印を左右に分ける
  const sides = (s: { original: string; modified: string }) => s;
  const demoSidesOf = (s: { original: string; modified: string }) => (conflictBase ? splitConflict(s.original, s.modified) : s);
  const savedNote = task.status === 'discarded' ? 'Discard 前に保存した差分' : task.status !== 'active' && task.status !== 'conflict' ? 'Merge 前に保存した差分' : undefined;
  const demoView = demoSides ? demoSidesOf(demoSides) : null;
  const liveView = diff ? sides({ original: diff.head, modified: diff.working }) : null;
  const viewer = current && savedSides ? <DiffViewer path={current} status={curStatus} note={savedNote} original={savedSides.original} modified={savedSides.modified} />
    : current && demoView ? <DiffViewer path={current} status={curStatus} conflictBase={conflictBase} original={demoView.original} modified={demoView.modified} />
    : current && liveView ? <DiffViewer path={current} status={curStatus} conflictBase={conflictBase} original={liveView.original} modified={liveView.modified} />
    : <p className="empty">{changesLoaded && changes.length === 0 ? '変更はありません' : '変更ファイルを選ぶと Diff を表示します'}</p>;

  return (
    <TaskViewView
      task={task} changes={changes} changesLoaded={changesLoaded} selected={current} message={message} busy={busy} error={error} now={now}
      agentName={kindLabels.get(task.agentKind)}
      terminal={termNode}
      viewer={viewer}
      onSelect={setSelected} onMessage={setMessage}
      onSend={() => void act(async () => { const r = await sendInstruction(api, id, message); if (r.ok) setMessage(''); return r; })}
      onVerify={() => void act(verifyNow)}
      verifying={verifying}
      onComplete={() => void act(async () => {
        const r = await completeWithMode(api, id, (m, o) => confirmMessage(m, { ...o }), task);
        if (!r.ok && r.runVerify) return verifyNow();
        // Merge 後はホームへ戻らず、このタスク画面（完了の結果）に残る
        return r.ok ? { ok: true as const } : r;
      })}
      onAbort={() => void act(async () => {
        const branch = await api.workspaces().then((all) => all.find((w) => w.id === task.workspaceId)?.branch, () => undefined);
        return abortTask(api, id, (m, o) => confirmMessage(m, { ...o }), { dirty: changes.length > 0, branch, files: task.changes?.files ?? changes.length });
      })}
      onRename={(title) => void renameTask(api, id, title, task.title).then((r) => {
        if (r.ok) setTask((t) => (t ? { ...t, title: r.title } : t));
        else setError(humanizeGitOutput(r.error));
      })}
      onFixByAgent={() => void act(() => fixByAgent(api, id))}
      onRestart={() => void act(async () => { try { await api.taskRestart(id); return { ok: true as const }; } catch (e) { return { ok: false as const, error: errorMessage(e) }; } })}
      onFixInWorkspace={() => void act(() => fixInWorkspace(api, id, task.workspaceId, task.conflictFiles))}
      onFocusTerminal={() => document.querySelector<HTMLElement>('.xterm-helper-textarea')?.focus()}
      onDuplicate={() => onCompose(duplicateDraft(task))}
      onCopyBranch={() => void api.workspaces().then((all) => {
        const b = all.find((w) => w.id === task.workspaceId)?.branch;
        if (!b) { notify.error('ブランチ名を取得できませんでした'); return; }
        return copyText(b).then((ok) => (ok ? notify.success(`ブランチ名をコピーしました: ${b}`) : notify.error('コピーできませんでした')));
      }, () => notify.error('ブランチ名を取得できませんでした'))}
      onStop={() => void act(async () => { if (!(await confirmMessage(STOP_AGENT_MESSAGE, { title: 'Agent を停止しますか', confirmLabel: '停止する', danger: true }))) return { ok: false as const, cancelled: true }; try { const aid = task.agentId ?? (await api.agents()).find((a) => a.workspaceId === task.workspaceId && a.status !== 'exited')?.id; if (!aid) return { ok: false as const, error: '動いている Agent が見つかりません（すでに止まっています）' }; await api.stopAgent(aid); return { ok: true as const }; } catch (e) { return { ok: false as const, error: errorMessage(e) }; } })}
    />
  );
}
