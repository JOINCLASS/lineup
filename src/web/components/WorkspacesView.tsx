import { elapsedText } from '../../shared/format';
import { agentDisplayName } from '../../shared/agentNames';
import { stateLabel, taskHref, type TaskRow } from '../taskListState';
import { workspaceHref } from '../route';
import type { Workspace } from '../types';

/** タスクの記録と状態から、Workspace の状態の札を決める（色だけに頼らず文字を付ける） */
function wsStatus(t: TaskRow): { label: string; cls: string } {
  if (t.status === 'completed') return { label: '完了', cls: 'done' };
  if (t.status === 'aborted' || t.status === 'discarded') return { label: 'Discard 済み', cls: 'stopped' };
  return { label: stateLabel(t.state), cls: t.state };
}

/** /workspaces: 完了・Discard 済みを含む Workspace の表（名前・状態・変更数・ブランチ・Agent・経過） */
export function WorkspacesView({ workspaces, tasks, now = Date.now() }: { workspaces: Workspace[]; tasks: TaskRow[]; now?: number }) {
  const linked = new Set(tasks.map((t) => t.workspaceId));
  const orphans = workspaces.filter((w) => !linked.has(w.id));
  const byId = (id: string) => workspaces.find((w) => w.id === id);
  const empty = tasks.length === 0 && orphans.length === 0;
  return (
    <section className="workspaces-view">
      <div className="task-list-head">
        <h2>Workspaces</h2>
      </div>
      {empty ? (
        <div className="empty-guide"><p className="empty">Workspace がありません</p></div>
      ) : (
        <table className="ws-table">
          <thead>
            <tr>
              <th scope="col">名前</th>
              <th scope="col">状態</th>
              <th scope="col" className="num">変更数</th>
              <th scope="col">ブランチ</th>
              <th scope="col">Agent</th>
              <th scope="col" className="num">経過</th>
            </tr>
          </thead>
          <tbody>
            {tasks.map((t) => {
              const s = wsStatus(t);
              const ws = byId(t.workspaceId);
              const end = t.status !== 'active' && t.finishedAt ? Date.parse(t.finishedAt) : now;
              const count = t.changes?.files ?? ws?.changedCount ?? 0;
              return (
                <tr key={t.id}>
                  <td className="ws-name"><a href={taskHref(t.id)} title={t.title}>{t.title}</a></td>
                  <td><span className={`mark ${s.cls}`}>●</span> {s.label}</td>
                  <td className="num">{count}</td>
                  <td className="mono">
                    {ws && t.status === 'active' ? <a href={workspaceHref(ws.id)}>{ws.branch}</a> : ws?.branch ?? t.workspaceId}
                  </td>
                  <td>{agentDisplayName(t.agentKind)}</td>
                  <td className="num">{elapsedText(end - Date.parse(t.createdAt))}</td>
                </tr>
              );
            })}
            {orphans.map((w) => (
              <tr key={w.id}>
                <td className="ws-name"><a href={workspaceHref(w.id)} title={w.branch}>{w.branch}</a></td>
                <td>タスクなし</td>
                <td className="num">{w.changedCount}</td>
                <td className="mono">{w.branch}</td>
                <td>—</td>
                <td className="num">—</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
