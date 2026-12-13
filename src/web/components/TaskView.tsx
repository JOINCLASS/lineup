import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react';
import { Check, GitMerge, Send, Trash2 } from 'lucide-react';
import type { createApi } from '../api';
import { errorMessage } from '../errors';
import { confirmMessage } from '../confirmState';
import { stateLabel, type TaskRow } from '../taskListState';
import { abortTask, completeTask, runVerify, sendInstruction } from '../taskViewState';
import { useEvents } from '../useEvents';
import type { Change } from '../types';
import { ChangesList } from './ChangesList';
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
  const closed = task.status !== 'active';
  return (
    <section className="task-view">
      <header className="task-head">
        <a href="/">← タスク一覧</a>
        <h2>{task.title}</h2>
        <span>{task.kind}</span>
        <span>{task.agentKind} / {task.model}</span>
        <span className={`task-state ${task.state}`}>{stateLabel(task.state)}</span>
      </header>
      <div className="modal-actions">
        <button type="button" onClick={onVerify} disabled={busy || closed}><Check aria-hidden="true" />検証を実行</button>
        <button type="button" className="primary" onClick={onComplete} disabled={busy || closed}><GitMerge aria-hidden="true" />完了にする</button>
        <button type="button" className="danger" onClick={onAbort} disabled={busy || closed}><Trash2 aria-hidden="true" />Discard</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {v && (
        <div className="verify-result">
          <strong>検証: {v.ok ? '成功' : '失敗'}</strong> <span className="hint">{v.at}</span>
          <pre>{v.output}</pre>
        </div>
      )}
      <div className="task-body">
        <ChangesList changes={changes} selected={selected} onSelect={onSelect} />
        <div className="task-viewer">{viewer}</div>
        <div className="terminal-area">{terminal}</div>
      </div>
      <form className="stack-form" onSubmit={(e) => { e.preventDefault(); onSend(); }}>
        <label>追加の指示<textarea name="message" rows={3} value={message} onChange={(e) => onMessage(e.target.value)} /></label>
        <div className="modal-actions">
          <button type="submit" disabled={busy || closed || !message.trim()}><Send aria-hidden="true" />送信</button>
        </div>
      </form>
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
      onComplete={() => void act(() => completeTask(api, id, (m) => confirmMessage(m, { title: 'Merge', confirmLabel: 'Merge' })))}
      onAbort={() => void act(() => abortTask(api, id, (m) => confirmMessage(m, { title: 'Discard', confirmLabel: 'Discard', danger: true })))}
    />
  );
}
