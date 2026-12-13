import { compareTasks, type Task, type TaskState } from '../shared/task';
import type { WorkbenchEvent } from './useEvents';

/** GET /api/tasks の 1 行 */
export interface TaskRow extends Task {
  state: TaskState;
  agentId?: string;
  attentionReason?: string;
  changes?: { files: number; added: number; deleted: number };
}

const LABELS: Record<TaskState, string> = { attention: '要対応', waiting: '入力待ち', working: '作業中', stopped: '止まった', done: '完了' };
/** discarded は「止まった」と別の表示にする */
export const stateLabel = (s: TaskState, status?: Task['status']) => (status === 'discarded' ? 'Discard 済み' : LABELS[s]);

export const taskHref = (id: string) => `/tasks/${encodeURIComponent(id)}`;

/** 要対応 → 入力待ち → 作業中 → 止まった → 完了、同順位は更新が新しい順 */
export const sortTasks = (tasks: TaskRow[]): TaskRow[] => [...tasks].sort(compareTasks);

/** サイドバーに出す、生きているタスク（完了・Discard 済みを除く） */
export const liveTasks = (tasks: TaskRow[]): TaskRow[] => sortTasks(tasks.filter((t) => t.status === 'active' || t.status === 'conflict'));

/** 既存のイベント（SSE）のうち、一覧の再取得が要るもの。ポーリングは増やさない */
export const shouldReloadTasks = (e: WorkbenchEvent): boolean =>
  e.type === 'agent-state' || e.type === 'files-changed' || e.type === 'workspace-added' || e.type === 'workspace-removed';
