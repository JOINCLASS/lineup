import { compareTasks, type Task, type TaskState } from '../shared/task';
import type { WorkbenchEvent } from './useEvents';
import type { PriceSource } from '../shared/defaultPricing';
import type { CostDisplayProps } from './components/CostDisplay';
import { TASK_STATUS_ORDER, type TaskStatusKey } from './taskStatus';

/** GET /api/tasks の 1 行 */
export interface TaskRow extends Task {
  state: TaskState;
  /** 競合を解消して Commit 済み（もう一度 Merge できる）。state は Agent の状態になる */
  conflictResolved?: boolean;
  /** Workspace 内の競合の案内（未解決ファイルごとの印の数と塊）。競合中のタスクの詳細だけで返る */
  conflictGuide?: Array<{ path: string; marks: number; blocks: Array<{ line: number; task: string[]; main: string[] }> }>;
  agentId?: string;
  attentionReason?: string;
  /** Lineup の再起動などで、タスクの Agent のセッションが見つからない */
  agentLost?: boolean;
  changes?: { files: number; added: number; deleted: number };
  /** API の費用。作業中は途中値、終了後は確定値 */
  cost?: { amount: number; currency: string } | null;
  /** 課金形態。定額（subscription）のタスクは cost が null で、値は apiEquivalentCost（API 換算の参考値）に入る */
  billing?: 'subscription' | 'api' | 'unknown';
  apiEquivalentCost?: { amount: number; currency: string } | null;
  /** 単価の由来（設定 / 既定 / API 換算参考 / 不明）。費用表示の title と注記に使う */
  costSource?: PriceSource;
  /** 待ち（要対応・入力待ち）の合計 ms。サーバー計算 */
  waitMs?: number | null;
  /** 変更ファイル一覧（確定済みは保存した差分、作業中は merge-base 差分） */
  changedFiles?: string[];
  /** 変更ファイルと札（A 新規 / D 削除 / R 改名 / M 変更） */
  changedEntries?: Array<{ path: string; status: string }>;
  /** 完了・Discard 済みで返る、保存した Diff の本文 */
  savedDiff?: string;
}

const LABELS: Record<TaskState, string> = { attention: '要対応', waiting: '入力待ち', working: '作業中', stopped: '停止', conflict: '競合', done: '完了', discarded: 'Discard 済み' };
/** discarded は「止まった」と別の表示にする */
export const stateLabel = (s: TaskState, status?: Task['status']) => (status === 'discarded' ? 'Discard 済み' : LABELS[s]);

/** 定額のタスクの API 換算の値に付ける title */
/** 実際の支払い。定額（subscription）のタスクは費用を持たない（API 換算は apiEquivalentCost） */
export const paidCost = (t: Pick<TaskRow, 'billing' | 'cost' | 'metrics'>): { amount: number; currency: string } | null =>
  t.billing === 'subscription' ? null : (t.cost ?? t.metrics?.cost ?? null);

export const EQ_TITLE = 'API 換算（定額のため実際の支払いなし）';

/** タスク 1 件の費用表示（CostDisplay）の入力。タスク画面と Home が同じ値を渡す */
export const taskCostProps = (t: TaskRow, sub?: string, withTokens = true): CostDisplayProps => {
  const paid = paidCost(t);
  const eq = t.billing === 'subscription' ? (t.apiEquivalentCost ?? t.metrics?.apiEquivalentCost ?? null) : null;
  const tokens = withTokens ? t.metrics?.tokens : undefined; // 一覧の細い列では数字だけにする
  return {
    cost: paid, apiEquivalent: eq, billing: t.billing, ...(t.costSource ? { source: t.costSource } : {}),
    ...(tokens ? { tokens } : {}), ...(sub && paid ? { sub } : {}),
  };
};

export const taskHref =(id: string) => `/tasks/${encodeURIComponent(id)}`;

/** 要対応 → 入力待ち → 作業中 → 止まった → 完了、同順位は更新が新しい順 */
export const sortTasks = (tasks: TaskRow[]): TaskRow[] => [...tasks].sort(compareTasks);

/** サイドバーに出す、生きているタスク（完了・Discard 済みを除く） */
export const liveTasks = (tasks: TaskRow[]): TaskRow[] => sortTasks(tasks.filter((t) => t.status === 'active' || t.status === 'conflict'));

/** 一覧の行の状態（7種）。discarded・競合は記録の status から、残りは state から */
export function statusKeyOf(t: Pick<TaskRow, 'status' | 'state'> & { conflictResolved?: boolean }): TaskStatusKey {
  if (t.status === 'discarded') return 'discarded';
  if (t.status === 'conflict' && !t.conflictResolved) return 'conflict';
  return t.state;
}

export interface TaskGroup { state: TaskStatusKey; items: TaskRow[] }
/** 状態ごとのグループ（0 件は作らない）。並びは状態の順、グループ内は更新が新しい順 */
export function groupTasks(tasks: TaskRow[]): TaskGroup[] {
  return TASK_STATUS_ORDER.map((state) => ({
    state,
    items: tasks.filter((t) => statusKeyOf(t) === state).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
  })).filter((g) => g.items.length > 0);
}

export interface HomeFilter { state?: 'all' | 'active' | 'done'; agentKind?: string; kind?: string; text?: string }
/** 絞り込み: 進行中＝完了・Discard 済み以外 */
export function filterTasks(tasks: TaskRow[], f: HomeFilter): TaskRow[] {
  const text = f.text?.trim().toLowerCase();
  return tasks.filter((t) => {
    const s = statusKeyOf(t);
    if (f.state === 'active' && (s === 'done' || s === 'discarded')) return false;
    if (f.state === 'done' && s !== 'done') return false;
    if (f.agentKind && t.agentKind !== f.agentKind) return false;
    if (f.kind && t.kind !== f.kind) return false;
    return !text || t.title.toLowerCase().includes(text);
  });
}

/** `/` で開く絞り込み欄のキー。Esc は欄を閉じる（`?` など他のキーは欄にそのまま入る） */
export const searchKeyAction = (key: string): 'close' | null => (key === 'Escape' ? 'close' : null);

export type HomeAction = 'next' | 'prev' | 'open' | 'compose' | 'filter';
/** ホームの 1 文字キー（J/K・Enter・C・/）。入力中と修飾キー付きは受けない */
export function homeKey(e: { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }, typing: boolean): HomeAction | null {
  if (typing || e.metaKey || e.ctrlKey) return null;
  const k = e.key.toLowerCase();
  if (e.key === 'Enter') return 'open';
  if (e.shiftKey) return null;
  if (k === 'j') return 'next';
  if (k === 'k') return 'prev';
  if (k === 'c') return 'compose';
  if (k === '/') return 'filter';
  return null;
}

/** 既存のイベント（SSE）のうち、一覧の再取得が要るもの。ポーリングは増やさない */
export const shouldReloadTasks = (e: WorkbenchEvent): boolean =>
  e.type === 'agent-state' || e.type === 'files-changed' || e.type === 'workspace-added' || e.type === 'workspace-removed';
