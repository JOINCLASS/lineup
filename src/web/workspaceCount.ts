import type { Workspace } from './types';
import type { TaskRow } from './taskListState';

/**
 * 今ある Workspace の判定（左の欄の件数・/workspaces の見出し・表の行が共有する）。
 * 作業中・要対応・入力待ち・停止・競合のタスクの Workspace と、タスクに付かない Workspace だけ。
 * Merge・Discard 済み（completed / aborted / discarded）は含めない。
 */
export function visibleWorkspaces(workspaces: Workspace[], tasks: TaskRow[]): { tasks: TaskRow[]; orphans: Workspace[] } {
  const linked = new Set(tasks.map((t) => t.workspaceId));
  return {
    tasks: tasks.filter((t) => t.status === 'active' || t.status === 'conflict'),
    orphans: workspaces.filter((w) => !linked.has(w.id)),
  };
}

export function workspaceCount(workspaces: Workspace[], tasks: TaskRow[]): number {
  const v = visibleWorkspaces(workspaces, tasks);
  return v.tasks.length + v.orphans.length;
}
