import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react';
import { Check, GitMerge, Send, Trash2 } from 'lucide-react';
import type { createApi } from '../api';
import { errorMessage } from '../errors';
import { confirmMessage } from '../confirmState';
import { stateLabel, type TaskRow } from '../taskListState';
import { abortTask, completeTask, runVerify, sendInstruction } from '../taskViewState';
import { useEvents } from '../useEvents';
import type { Change } from '../types';
import { CONFLICT_RESOLUTION } from '../../shared/task';
import { ChangesList } from './ChangesList';
import { ChangeSummary } from './ChangeSummary';
import { XTerm } from './XTerm';

const MonacoDiff = lazy(() => import('./MonacoPanes').then((m) => ({ default: m.MonacoDiff })));

type Api = ReturnType<typeof createApi>;

export function TaskViewView({ task, changes, selected, message, busy, error, terminal, viewer, onSelect, onMessage, onSend, onVerify, onComplete, onAbort }: {
  task: TaskRow;
  changes: Change[];
  selected: string | null;
  message: string;
  busy: boolean;
  error: string;
  terminal: ReactNode;
  viewer: ReactNode;
  onSelect: (path: string) => void;
  onMessage: (m: string) => void;
  onSend: () => void;
  onVerify: () => void;
  onComplete: () => void;
  onAbort: () => void;
}) {
  const v = task.verifyResult;
  const closed = task.status !== 'active' && task.status !== 'conflict';
  const fixed = task.finalDiff ?? task.lastDiff;
  const lastChanges = task.changes ?? (fixed ? { files: fixed.filesChanged ?? 0, added: fixed.linesAdded ?? 0, deleted: fixed.linesDeleted ?? 0 } : undefined);
  return (
    <section className="task-view">
      <header className="task-head">
        <a href="/">← タスク一覧</a>
        <h2>{task.title}</h2>
        <span className={`task-state ${task.state}`}>{stateLabel(task.state, task.status)}</span>
        <div className="task-actions">
          <button type="button" onClick={onVerify} disabled={busy || closed}><Check aria-hidden="true" />検証を実行</button>
          <button type="button" className="primary" onClick={onComplete} disabled={busy || closed}><GitMerge aria-hidden="true" />Merge</button>
          <button type="button" className="danger" onClick={onAbort} disabled={busy || closed}><Trash2 aria-hidden="true" />Discard</button>
        </div>
      </header>
      {task.attentionReason && <p className={`task-reason ${task.state}`} role="status">{task.attentionReason}</p>}
      {task.status === 'conflict' && <p className="task-reason attention" role="status">{CONFLICT_RESOLUTION}</p>}
      {task.status === 'discarded' && (
        <p className="task-reason stopped" role="status">
          Discard 済み{task.discardedAt && <> · <time dateTime={task.discardedAt}>{task.discardedAt}</time></>}
        </p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="task-body">
        <aside className="task-info">
          <dl>
            <dt>種類</dt><dd>{task.kind}</dd>
            <dt>Agent · モデル</dt><dd>{task.agentKind} / {task.model || '既定'}</dd>
            <dt>Base branch</dt><dd>{task.baseBranch}</dd>
            {lastChanges && <><dt>{task.status === 'discarded' ? '最後の変更量' : '変更量'}</dt><dd><ChangeSummary changes={lastChanges} /></dd></>}
            <dt>Workspace</dt><dd><a href="/workspaces">Workspace 一覧を開く</a></dd>
          </dl>
          {v && (
            <div className="verify-result">
              <strong>検証: {v.ok ? '成功' : '失敗'}</strong> <span className="hint">{v.at}</span>
              <pre>{v.output}</pre>
            </div>
          )}
          <ChangesList changes={changes} selected={selected} onSelect={onSelect} />
        </aside>
        <div className="task-main">
          <div className="task-viewer">{viewer}</div>
          <div className="terminal-area">{terminal}</div>
          <form className="task-instruct" onSubmit={(e) => { e.preventDefault(); onSend(); }}>
            <textarea name="message" aria-label="追加の指示" placeholder="追加の指示" rows={2} value={message} onChange={(e) => onMessage(e.target.value)} />
            <button type="submit" disabled={busy || closed || !message.trim()}><Send aria-hidden="true" />送信</button>
          </form>
        </div>
      </div>
    </section>
  );
}

/** /tasks/:id。端末・変更差分・追加の指示・検証・完了・やめるを既存部品で組み立てる */
export function TaskView({ api, id, token, onLeave }: { api: Api; id: string; token?: string; onLeave: (href: string) => void }) {
  const [task, setTask] = useState<TaskRow | null>(null);
  const [changes, setChanges] = useState<Change[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [diff, setDiff] = useState<{ head: string; working: string } | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api.task(id).then((t) => {
      setTask(t);
      return api.changes(t.workspaceId).then(setChanges);
    }).catch((e: unknown) => setError(errorMessage(e)));
  }, [api, id]);
  useEffect(load, [load]);
  useEvents(() => load(), token);
  const workspaceId = task?.workspaceId;
  useEffect(() => {
    if (!workspaceId || !selected) { setDiff(null); return; }
    api.diff(workspaceId, selected).then(setDiff, (e: unknown) => setError(errorMessage(e)));
  }, [api, workspaceId, selected, changes]);

  if (!task) return error ? <p className="error">{error}</p> : <p className="empty">読み込み中…</p>;

  const act = async (fn: () => Promise<{ ok: boolean; error?: string; href?: string }>) => {
    setBusy(true);
    setError('');
    const r = await fn();
    setBusy(false);
    if (r.ok) {
      if (r.href) onLeave(r.href);
      else load();
    } else if (r.error) setError(r.error);
  };

  const viewer = selected && diff ? (
    <Suspense fallback={null}>
      <MonacoDiff path={selected} original={diff.head} modified={diff.working} />
    </Suspense>
  ) : <p className="empty">変更ファイルを選ぶと Diff を表示します</p>;

  return (
    <TaskViewView
      task={task} changes={changes} selected={selected} message={message} busy={busy} error={error}
      terminal={task.agentId ? <XTerm key={task.agentId} path={`/ws/agent/${task.agentId}`} token={token} /> : <p className="empty">エージェントは動いていません</p>}
      viewer={viewer}
      onSelect={setSelected} onMessage={setMessage}
      onSend={() => void act(async () => { const r = await sendInstruction(api, id, message); if (r.ok) setMessage(''); return r; })}
      onVerify={() => void act(async () => { const r = await runVerify(api, id); return r.ok ? { ok: true } : r; })}
      onComplete={() => void act(() => completeTask(api, id, (m) => confirmMessage(m, { title: 'Merge', confirmLabel: 'Merge' }), task))}
      onAbort={() => void act(() => abortTask(api, id, (m) => confirmMessage(m, { title: 'Discard', confirmLabel: 'Discard', danger: true }), { dirty: changes.length > 0 }))}
    />
  );
}
