/** タスクの型と、エージェント状態から一覧5状態への対応（server・mcp・web で共有） */
import type { AgentStatus } from './agentStatus';

/** タスク側の記録。完了・やめるはエージェント状態ではなくここで持つ */
export const TASK_RECORD_STATUSES = ['active', 'completed', 'aborted', 'discarded', 'conflict'] as const;
export type TaskRecordStatus = (typeof TASK_RECORD_STATUSES)[number];

export interface VerifyResult {
  ok: boolean;
  /** 出力の末尾 */
  output: string;
  at: string;
  /** 検証コマンドの終了コード（旧データや起動失敗では無い） */
  exitCode?: number;
  /** 検証した時点の HEAD と作業ツリーのハッシュ。旧データには無い（無ければ「古い」扱い） */
  verifiedHead?: string;
  verifiedTreeHash?: string;
  /** 結果の持ち主（Workspace とタスク）。taskId の無い既存の結果はどのタスクにも紐づけない */
  workspaceId?: string;
  taskId?: string;
}

/** 検証出力の末尾 max 文字 */
export function verifyTail(out: string, max: number): string {
  return out.length > max ? out.slice(-max) : out;
}

export type VerifyFreshness = 'fresh' | 'stale' | 'none';

/** 検証結果が今のコードのものか。未実行は none、記録が現在と違う・記録が無い既存の結果は stale */
export function verifyFreshness(v: VerifyResult | undefined, current: { head: string; treeHash: string }): VerifyFreshness {
  if (!v) return 'none';
  return v.verifiedHead === current.head && v.verifiedTreeHash === current.treeHash ? 'fresh' : 'stale';
}

/** タスク自身の検証結果（taskId・workspaceId が一致するものだけ。無ければ未実行） */
export function verifyOf(t: Pick<Task, 'id' | 'workspaceId' | 'verifyResult'>): VerifyResult | undefined {
  const v = t.verifyResult;
  return v && v.taskId === t.id && v.workspaceId === t.workspaceId ? v : undefined;
}

/** 最後の出力の 1 行。CR で上書きされる進捗は最後の部分だけを残す */
/**
 * 停止の帯の 2 行目に出す「中身のある行」を Agent の最後の出力から選ぶ純粋関数。
 * 空行・プロンプト記号・ANSI 制御のみの行・「Agent が終了コード n で終了しました」を除き、
 * error / failed を含む行を優先（後ろのものを採る）、無ければ最後の行。該当が無ければ ''。
 */
export function meaningfulLine(lines: readonly string[]): string {
  // eslint-disable-next-line no-control-regex
  const ansi = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b[@-_]/g;
  const kept = lines
    .map((l) => lastOutputLine(l).replace(ansi, '').trim())
    .filter((l) => l !== '' && !/^[$>#%❯›»]+$/.test(l) && !/^\??\s*for shortcuts$/i.test(l) && !/^Agent が終了コード \d+ で終了しました$/.test(l));
  const err = [...kept].reverse().find((l) => /error|failed/i.test(l));
  return err ?? kept[kept.length - 1] ?? '';
}

export const lastOutputLine =(line: string): string => line.split('\r').filter((p) => p.trim() !== '').pop()?.trimEnd() ?? '';

/** 作業時間（ms）。完了・Discard 済みは終了時刻で止める */
export function taskElapsedMs(t: Pick<Task, 'status' | 'createdAt' | 'finishedAt'>, now: number): number {
  const start = Date.parse(t.createdAt);
  const end = t.status !== 'active' && t.status !== 'conflict' && t.finishedAt ? Date.parse(t.finishedAt) : now;
  return Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, end - start) : 0;
}

/** 終了コード ≠ 0 で落ちたタスクか（失敗。完了にせず、完了率にも入れない） */
export const isFailedTask = (t: { exitCode?: number; demoExitCode?: number }): boolean => {
  const c = t.exitCode ?? t.demoExitCode;
  return typeof c === 'number' && c !== 0;
};

/** 状態遷移の履歴 1 件。state は一覧の状態名（working／waiting／attention／stopped）か、終了を表す done・discarded・conflict */
export interface StateTransition {
  state: string;
  at: string;
}

/** 確定した変更量と変更ファイル一覧 */
export interface DiffSummary {
  filesChanged: number | null;
  linesAdded: number | null;
  linesDeleted: number | null;
  files: string[];
  /** ファイルごとの札（A 新規 / D 削除 / R 改名 / M 変更）。旧データには無い */
  statuses?: Record<string, string>;
  /** 確定時に保存した unified diff（merge-base 基準）。完了・Discard 済みはこれを返す */
  text?: string;
}

/** 作業時間（ms）= 履歴のうち「working」だった区間の和。履歴が無い旧データは null。最後が working なら now まで（終了済みは終了時刻まで） */
export function taskWorkMs(t: Pick<Task, 'stateHistory' | 'status' | 'finishedAt' | 'createdAt'>, now: number): number | null {
  const h = t.stateHistory;
  if (!h || h.length === 0) return null;
  let sum = 0;
  for (let i = 0; i < h.length; i++) {
    if (h[i].state !== 'working') continue;
    const start = Date.parse(h[i].at);
    const next = i + 1 < h.length ? Date.parse(h[i + 1].at) : t.status !== 'active' && t.status !== 'conflict' && t.finishedAt ? Date.parse(t.finishedAt) : now;
    if (Number.isFinite(start) && Number.isFinite(next)) sum += Math.max(0, next - start);
  }
  // 作業時間は経過時間を超えない
  return Math.min(sum, taskElapsedMs(t, now));
}

/** 待ち時間（ms）= 履歴のうち「attention」「waiting」だった区間の和。履歴が無い旧データは null */
export function taskWaitMs(t: Pick<Task, 'stateHistory' | 'status' | 'finishedAt'>, now: number): number | null {
  const h = t.stateHistory;
  if (!h || h.length === 0) return null;
  let sum = 0;
  for (let i = 0; i < h.length; i++) {
    if (h[i].state !== 'attention' && h[i].state !== 'waiting') continue;
    const start = Date.parse(h[i].at);
    const next = i + 1 < h.length ? Date.parse(h[i + 1].at) : t.status !== 'active' && t.finishedAt ? Date.parse(t.finishedAt) : now;
    if (Number.isFinite(start) && Number.isFinite(next)) sum += Math.max(0, next - start);
  }
  return sum;
}

/** リードタイム（ms）= 作成から Merge まで。Merge 前は null */
export function taskLeadTimeMs(t: Pick<Task, 'createdAt' | 'mergedAt'>): number | null {
  if (!t.mergedAt) return null;
  const a = Date.parse(t.createdAt);
  const b = Date.parse(t.mergedAt);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.max(0, b - a) : null;
}

export interface LaunchRecord {
  taskId: string;
  agentKind: string;
  launchedAtMs: number;
  workdir: string;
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
  /** 作成者（git user.name と user.email の SHA-256 先頭 16 桁）。旧データ・git 設定なしでは無い */
  author?: { name: string; emailHash: string };
  /** インストール単位の識別子。旧データには無い */
  installId?: string;
  /** Claude 起動時に渡した --session-id。使用量はこの jsonl だけから数える */
  sessionId?: string;
  /** Agent の PID と起動時刻（ms）。Codex・Gemini のセッションの結び付けに使う */
  agentPid?: number;
  /** タスクが起動した Agent のセッション id。状態・追加の指示・同時実行はこのセッションで決める。旧データには無い */
  agentSessionId?: string;
  launchedAtMs?: number;
  /** 起動記録（タスク ID・Agent 種別・起動時刻・作業ディレクトリ）。Codex・Gemini の使用量はこの記録と合うセッションだけ数える。旧データには無い */
  launchRecord?: LaunchRecord;
  /** Codex・Gemini のセッションファイルの実パス。起動後に一度だけ特定して保存し、使用量はこのファイルだけから数える。旧データには無い（その場合は「不明」） */
  usageSession?: string;
  /** 「起動し直す」前の Claude の session-id（現在の sessionId は含まない）。使用量はこれらの jsonl も合計する */
  sessionIds?: string[];
  /** 「起動し直す」前の Codex・Gemini のセッションファイルの実パス（現在の usageSession は含まない） */
  usageSessions?: string[];
  verifyCommand?: string;
  verifyResult?: VerifyResult;
  /** 検証の鮮度（API の応答だけが持つ。保存はしない） */
  verifyFreshness?: VerifyFreshness;
  status: TaskRecordStatus;
  createdAt: string;
  updatedAt: string;
  finishedAt?: string;
  /** 完了・やめる時点の実績（第5版B）。無い Task も読める */
  metrics?: TaskMetrics;
  /** 追加の指示を送った回数・検証を実行した回数（実績の元） */
  extraPrompts?: number;
  verifyRuns?: number;
  /** 状態遷移の履歴（作業時間の元）。旧データには無い */
  stateHistory?: StateTransition[];
  /** 作業中区間の和（ms）・作成から Merge まで（ms）。終了時に確定 */
  workMs?: number;
  leadTimeMs?: number;
  mergedAt?: string;
  /** Merge 前に確定した Base との差分 */
  finalDiff?: DiffSummary;
  /** 競合しているファイル名（conflict の帯に出す）。Merge 失敗時と Base 取り込み試行時に更新 */
  conflictFiles?: string[];
  /** 競合マーカーが作業場のファイルに残っている（API が付ける。残る間は再 Merge 不可） */
  conflictMarkers?: boolean;
  /** Workspace が merge の途中（MERGE_HEAD あり。API が競合中に付ける）。Stage 0 件でも Commit で確定できる */
  merging?: boolean;
  /** 競合の修復を始めた（Base を Workspace へ取り込み済み）。解消後に競合表示を消す判定に使う */
  conflictFixing?: boolean;
  /** 変更 0 件で Merge・完了した印 */
  noChanges?: boolean;
  /** Discard 時刻と、その直前に確定した変更量 */
  discardedAt?: string;
  /** LINEUP_DEMO 見本だけが使う。生きたエージェントが無いときの一覧の状態（要対応・入力待ち・作業中を見せるため） */
  demoState?: 'attention' | 'waiting' | 'working';
  /** LINEUP_DEMO 見本だけが使う。擬似の Agent 出力（行ごと） */
  demoOutput?: string[];
  /** LINEUP_DEMO 専用: ファイル名ごとの擬似差分（unified diff の hunk）。通常モードには出ない */
  demoDiff?: Record<string, string>;
  /** LINEUP_DEMO 専用: 使用ログが無い見本タスクの費用（単価） */
  demoCost?: { amount: number; currency: string };
  /** LINEUP_DEMO 専用: 停止タスクの終了コードと最後の出力 */
  /** 本物の Agent が終了したときの終了コードと最後の出力（行ごと） */
  exitCode?: number;
  /** 利用者が「Agent を停止」で止めたとき 'user'。無い既存データは従来どおり終了コードで表示する */
  stoppedBy?: 'user';
  lastOutput?: string[];
  demoExitCode?: number;
  demoLastOutput?: string[];
  lastDiff?: DiffSummary;
  /** Merge 成功後の後始末で消せなかった残存物（無ければ空か未設定） */
  cleanupLeftovers?: string[];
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
  /** 上限（rate limit）で止まった回数と待ち時間（ms）。旧データには無い */
  limitHits?: number;
  limitWaitMs?: number;
  /** Agent が終了コード ≠ 0 で落ちたタスク（完了にしても失敗のまま残す）と、その終了コード */
  failed?: boolean;
  exitCode?: number;
  /** 定額 Agent の API 換算の参考費用（単価があるときのみ） */
  apiEquivalentCost?: { amount: number; currency: string } | null;
}

/** トークン数。input はキャッシュを含まない。cacheRead・cacheWrite は旧データに無いことがある */
export interface TokenCounts {
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
}

/** 100万トークンあたりの金額。cacheRead・cacheWrite 省略時は入力単価の 0.1 倍・1.25 倍 */
export type Billing = 'subscription' | 'api' | 'unknown';

/** billing の解決（唯一の場所）: 明示指定 > 単価あり=api > それ以外は unknown。設定に行が無いモデルも unknown。定額は billing: subscription のときだけ */
export function resolveBilling(e: { billing?: Billing; price?: unknown } | undefined | null): Billing {
  if (!e) return 'unknown';
  if (e.billing === 'api' || e.billing === 'subscription') return e.billing;
  return e.price ? 'api' : 'unknown';
}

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

/** 競合時に API 応答と /tasks/:id に出す解消手順 */
export const CONFLICT_RESOLUTION =
  '競合を解消してください: Workspace を開いて競合を直し（コミットして）から再度 Merge する。または Discard でこのタスクを破棄する。';

/** 一覧の状態（表示順の並び）。conflict・discarded は API の state 拡張 */
export const TASK_STATES = ['attention', 'waiting', 'working', 'stopped', 'conflict', 'done', 'discarded'] as const;
export type TaskState = (typeof TASK_STATES)[number];

/**
 * 既存のエージェント状態 → 一覧の5状態。1 か所に置く。
 * 完了の記録があれば常に done。プロセス終了（またはエージェント不在）かつ未完了は stopped。
 */
export function deriveTaskState(agent: AgentStatus | undefined, task: Pick<Task, 'status' | 'demoState'>): TaskState {
  if (task.status === 'completed') return 'done';
  if (task.status === 'conflict') return 'conflict';
  if (task.status === 'discarded') return 'discarded';
  if (agent === undefined && task.demoState) return task.demoState;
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
