/** タスクの型と、エージェント状態から一覧5状態への対応（server・mcp・web で共有） */
import type { AgentStatus } from './agentStatus';

/** タスク側の記録。完了・やめるはエージェント状態ではなくここで持つ */
export const TASK_RECORD_STATUSES = ['active', 'completed', 'aborted'] as const;
export type TaskRecordStatus = (typeof TASK_RECORD_STATUSES)[number];

export interface VerifyResult {
  ok: boolean;
  /** 出力の末尾 */
  output: string;
  at: string;
  /** 結果の持ち主（Workspace とタスク）。taskId の無い既存の結果はどのタスクにも紐づけない */
  workspaceId?: string;
  taskId?: string;
}

/** タスク自身の検証結果（taskId・workspaceId が一致するものだけ。無ければ未実行） */
export function verifyOf(t: Pick<Task, 'id' | 'workspaceId' | 'verifyResult'>): VerifyResult | undefined {
  const v = t.verifyResult;
  return v && v.taskId === t.id && v.workspaceId === t.workspaceId ? v : undefined;
}

/** 作業時間（ms）。完了・Discard 済みは終了時刻で止める */
export function taskElapsedMs(t: Pick<Task, 'status' | 'createdAt' | 'finishedAt'>, now: number): number {
  const start = Date.parse(t.createdAt);
  const end = t.status !== 'active' && t.finishedAt ? Date.parse(t.finishedAt) : now;
  return Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, end - start) : 0;
}

export interface Task {
  id: string;
  title: string;
  prompt: string;
  kind: string;
  agentKind: string;
  model: string;
  effort?: string;
  baseBranch: string;
  /** 既存の作業場の id */
  workspaceId: string;
  verifyCommand?: string;
  verifyResult?: VerifyResult;
  status: TaskRecordStatus;
  createdAt: string;
  updatedAt: string;
  finishedAt?: string;
  /** 完了・やめる時点の実績（第5版B）。無い Task も読める */
  metrics?: TaskMetrics;
  /** 追加の指示を送った回数・検証を実行した回数（実績の元） */
  extraPrompts?: number;
  verifyRuns?: number;
}

export interface TaskMetrics {
  durationMs: number | null;
  extraPrompts: number;
  verifyResult: 'passed' | 'failed' | 'notRun';
  verifyRuns: number;
  outcome: 'done' | 'abandoned';
  filesChanged: number | null;
  linesAdded: number | null;
  linesDeleted: number | null;
  tokens: TokenCounts | null;
  cost: { amount: number; currency: string } | null;
}

/** トークン数。input はキャッシュを含まない。cacheRead・cacheWrite は旧データに無いことがある */
export interface TokenCounts {
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
}

/** 100万トークンあたりの金額。cacheRead・cacheWrite 省略時は入力単価の 0.1 倍・1.25 倍 */
export interface ModelPrice {
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
  currency: string;
}

/** 推奨の設定（設定ファイルの stats ブロック） */
export interface StatsConfig {
  minCount: number;
  minCompletionRate: number;
  minPassRate: number;
}
export const DEFAULT_STATS_CONFIG: StatsConfig = { minCount: 3, minCompletionRate: 0.8, minPassRate: 0.8 };

/** 一覧の5状態（表示順の並び） */
export const TASK_STATES = ['attention', 'waiting', 'working', 'stopped', 'done'] as const;
export type TaskState = (typeof TASK_STATES)[number];

/**
 * 既存のエージェント状態 → 一覧の5状態。1 か所に置く。
 * 完了の記録があれば常に done。プロセス終了（またはエージェント不在）かつ未完了は stopped。
 */
export function deriveTaskState(agent: AgentStatus | undefined, task: Pick<Task, 'status'>): TaskState {
  if (task.status === 'completed') return 'done';
  switch (agent) {
    case 'needs-attention':
      return 'attention';
    case 'idle':
      return 'waiting';
    case 'running':
      return 'working';
    default:
      return 'stopped';
  }
}

/** 要対応→入力待ち→作業中→止まった→完了、同順位は更新が新しい順 */
export function compareTasks(
  a: { state: TaskState; updatedAt: string },
  b: { state: TaskState; updatedAt: string },
): number {
  const d = TASK_STATES.indexOf(a.state) - TASK_STATES.indexOf(b.state);
  if (d !== 0) return d;
  return a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0;
}
