export interface Workspace {
  id: string;
  path: string;
  branch: string;
  changedCount: number;
  ahead: number | null;
  behind: number | null;
  baseBranch?: string;
  baseReason?: string;
  detached?: boolean;
  sha?: string;
  isMain: boolean;
  setup?: { state: string; hash: string | null; commands: string };
}
export interface AgentKind {
  id: string;
  label: string;
  command: string;
  args: string[];
  installed: boolean;
}
export interface AgentSession {
  id: string;
  workspaceId: string;
  kindId: string;
  status: 'running' | 'idle' | 'needs-attention' | 'exited';
  /** needs-attention のときの固定の理由文 */
  attentionReason?: string;
  exitCode: number | null;
  startedAt: number;
  lastOutput: string;
}
export interface TerminalInfo {
  id: string;
  workspaceId: string;
  pid: number;
}
export interface TreeEntry {
  name: string;
  path: string;
  type: 'dir' | 'file';
  ignored: boolean;
}
export interface TrustStatus {
  required: boolean;
  approved: boolean;
  hash: string | null;
  content: string | null;
  agents: Array<{ id: string; command: string; args: string[] }>;
  setupCommands?: string | null;
}
export interface Capabilities {
  remote: boolean;
  gh: boolean;
}
export interface Change {
  path: string;
  status: string;
  /** index（stage 済み）に変更がある */
  staged?: boolean;
}
export interface DiffResult {
  path: string;
  head: string;
  working: string;
}
export interface CompareResult {
  base: string;
  left: { status: string; path: string }[];
  right: { status: string; path: string }[];
}
export interface CompareFile {
  path: string;
  base: string;
  left: string;
  right: string;
}
export interface RepoInfo {
  name: string;
  branch: string;
}
export interface RunItemStatus {
  workspaceId: string;
  kind: string;
  branch: string;
  startedAt: number;
  state?: string;
  elapsedMs?: number;
  changedFiles?: number;
  diffLines?: number;
}
export interface RunGroup {
  id: string;
  instruction: string;
  baseBranch: string;
  shortName: string;
  createdAt: number;
  items: RunItemStatus[];
  adopted?: { workspaceId: string; at: number };
}
export type VerifyView =
  | { state: 'not-run' }
  | { state: 'running' }
  | { state: 'passed' | 'failed'; exitCode: number | null; tail: string; durationMs: number; timedOut: boolean };
export interface CompareCandidate {
  id: string;
  kind: string;
  branch: string;
  state: string;
  elapsedMs?: number;
  changedFiles: number;
  additions: number;
  deletions: number;
  verify: VerifyView;
  /** 現行サーバーは常に返す。無い応答（旧サーバー）は「不明」と表示し 0 にしない */
  score?: CandidateScore;
  /** 開始〜終了。不明は null */
  durationMs?: number | null;
  /** 取れない種別は null（0 にしない） */
  tokens?: number | null;
  costUsd?: number | null;
}
export interface CandidateScore {
  total: number;
  breakdown: { verify: number | null; diff: number };
  reasons: string[];
  /** LLM 審査点。総合点には含めない。審査なしは null */
  llm?: { kind: string; score: number } | null;
}
export interface RunCompareData {
  runId: string;
  baseBranch: string;
  adopted: { workspaceId: string; at: number } | null;
  verifyCommand: string | null;
  candidates: CompareCandidate[];
}
export interface DiffSideData {
  exists: boolean;
  content: string;
  omitted?: boolean;
  size?: number;
  reason?: string;
}
export interface RunFileDiff {
  file: string;
  a: DiffSideData;
  b: DiffSideData;
}
export interface AdoptResult {
  mode: 'ff' | 'merge';
  committed: boolean;
  removed: string[];
  kept: { workspaceId: string; reason: string }[];
}
