import { FolderOpen } from 'lucide-react';
import { elapsed } from '../format';
import { stateLabel, taskHref, type TaskRow } from '../taskListState';
import { workspaceHref } from '../route';
import type { Workspace } from '../types';

/** タスクの記録と状態から、Workspace の状態の札を決める（色だけに頼らず文字を付ける） */
function wsStatus(t: TaskRow): { label: string; cls: string } {
  if (t.status === 'completed') return { label: '完了', cls: 'done' };
  if (t.status === 'aborted' || t.status === 'discarded') return { label: 'Discard 済み', cls: 'stopped' };
  return { label: stateLabel(t.state), cls: t.state };
}

/** /workspaces: 完了・Discard 済みを含む Workspace の一覧 */
export function WorkspacesView({ workspaces, tasks, now = Date.now() }: { workspaces: Workspace[]; tasks: TaskRow[]; now?: number }) {
  const linked = new Set(tasks.map((t) => t.workspaceId));
  const orphans = workspaces.filter((w) => !linked.has(w.id));
  const branchOf = (id: string) => workspaces.find((w) => w.id === id)?.branch;
  return (
    <section className="workspaces-view">
      <div className="task-list-head">
        <h2>Workspaces</h2>
        <a className="button" href="/">ホームへ戻る</a>
      </div>
      {tasks.length === 0 && orphans.length === 0 ? (
        <div className="empty-guide"><p className="empty">Workspace がありません</p></div>
      ) : (
        <ul className="ws-cards">
          {tasks.map((t) => {
            const s = wsStatus(t);
            const branch = branchOf(t.workspaceId);
            const end = t.status !== 'active' && t.finishedAt ? Date.parse(t.finishedAt) : now;
            return (
              <li key={t.id} className="ws-card">
                <a className="ws-card-title" href={taskHref(t.id)}>{t.title}</a>
                <div className="ws-card-meta">
                  <span className={`mark ${s.cls}`}>●</span> {s.label}
                  <span className="mono">
                    <FolderOpen className="icon-sm" aria-hidden="true" />
                    {branch && t.status === 'active' ? <a href={workspaceHref(t.workspaceId)}>{branch}</a> : branch ?? t.workspaceId}
                  </span>
                  <span>{t.agentKind} · {t.model || 'CLI の既定'}</span>
                  <span>{elapsed(Date.parse(t.createdAt), end)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {orphans.length > 0 && (
        <>
          <h3>タスクの無い Workspace</h3>
          <ul className="ws-list">
            {orphans.map((w) => (
              <li key={w.id}><a href={workspaceHref(w.id)}>{w.branch}</a></li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
