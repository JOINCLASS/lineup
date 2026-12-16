import type { ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { elapsedText } from '../../shared/format';
import { agentDisplayName } from '../../shared/agentNames';
import { statusKeyOf, taskHref, type TaskRow } from '../taskListState';
import { StatusBadge, type TaskStatusKey } from '../taskStatus';
import { workspaceHref } from '../route';
import type { Workspace } from '../types';
import { visibleWorkspaces } from '../workspaceCount';

/** タスクの記録と状態から、Workspace の状態（共通の状態の部品の key）を決める */
function wsStatus(t: TaskRow): TaskStatusKey {
  if (t.status === 'completed') return 'done';
  if (t.status === 'aborted' || t.status === 'discarded') return 'discarded';
  return statusKeyOf(t);
}

/** タスクのブランチ。Workspace が Base（main など）自身なら、規約名 task/<id 先頭 8 文字> を使う */
function taskBranch(t: TaskRow, ws?: Workspace): string {
  if (ws && !ws.isMain && ws.branch !== t.baseBranch) return ws.branch;
  return `task/${t.id.slice(0, 8)}`;
}

/** /workspaces: 完了・Discard 済みを含む Workspace の表（名前・状態・変更数・ブランチ・Agent・経過） */
export function WorkspacesView({ workspaces, tasks, now = Date.now(), onAdd, agentGrid, repoName }: { workspaces: Workspace[]; tasks: TaskRow[]; now?: number; onAdd?: () => void; agentGrid?: ReactNode; repoName?: string }) {
  const { tasks: liveRows, orphans } = visibleWorkspaces(workspaces, tasks);
  const byId = (id: string) => workspaces.find((w) => w.id === id);
  const total = liveRows.length + orphans.length;
  const add = (
    <button type="button" className="btn primary" onClick={onAdd}>
      <Plus className="icon-sm" aria-hidden="true" />New workspace
    </button>
  );
  return (
    <>
      <header className="page-head">
        <h1 className="page-title">Workspaces</h1>
        <span className="count-pill">{total}</span>
        <div className="head-actions">{add}</div>
      </header>
      <div className="page-body">
        {agentGrid}
        <section className="workspaces-view">
        {total === 0 ? (
          <div className="empty">
            <h3>Workspace がありません</h3>
            <p>右上の「New workspace」で Workspace を作成し、Agent を起動します。</p>
          </div>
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
              {/* リポジトリ本体（Base のブランチ自身）は表の1行目（設計 9.8） */}
              {orphans.filter((w) => w.isMain).map((w) => (
                <tr key={w.id}>
                  <td className="ws-name"><a href={workspaceHref(w.id)} title={w.branch}>{repoName ? `リポジトリ本体（${repoName}）` : 'リポジトリ本体'}</a></td>
                  <td>タスクなし</td>
                  <td className="num">{w.changedCount}</td>
                  <td className="mono">{w.branch}</td>
                  <td>—</td>
                  <td className="num">—</td>
                </tr>
              ))}
              {liveRows.map((t) => {
                const ws = byId(t.workspaceId);
                const end = t.status !== 'active' && t.finishedAt ? Date.parse(t.finishedAt) : now;
                const count = t.changes?.files ?? ws?.changedCount ?? 0;
                const branch = taskBranch(t, ws);
                return (
                  <tr key={t.id}>
                    <td className="ws-name"><a href={t.workspaceId ? workspaceHref(t.workspaceId) : taskHref(t.id)} title={t.title}>{t.title}</a></td>
                    <td><StatusBadge state={wsStatus(t)} /></td>
                    <td className="num">{count}</td>
                    <td className="mono" title={`Base: ${t.baseBranch}`}>
                      {ws && t.status === 'active' ? <a href={workspaceHref(ws.id)}>{branch}</a> : branch}
                    </td>
                    <td className="ws-agent">{agentDisplayName(t.agentKind)}</td>
                    <td className="num">{elapsedText(end - Date.parse(t.createdAt))}</td>
                  </tr>
                );
              })}
              {orphans.filter((w) => !w.isMain).map((w) => (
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
      </div>
    </>
  );
}
