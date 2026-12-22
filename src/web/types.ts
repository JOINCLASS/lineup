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
  stoppedBy?: 'user';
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
  /** 前回承認した設定の本文。2回目以降の承認で変更箇所を示す */
  previousContent?: string | null;
  /** 設定ファイルが JSON として読めない */
  unreadable?: boolean;
  /** 読めない位置（1 始まり）。JSON のエラーから取れたときだけ */
  unreadableAt?: { line: number; column: number };
  /** 承認待ちで、前回承認から変わった Agent の id（開始を断られる） */
  unapprovedAgents?: string[];
  /** 承認待ちで、検証コマンドの一覧が前回承認から変わった */
  verifyCommandsChanged?: boolean;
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
export interface RepoInfo {
  name: string;
  branch: string;
}

/** GET /api/agents/status の1件 */
export interface AgentDetection {
  id: string;
  label: string;
  command: string;
  path: string | null;
  version: string | null;
  status: 'available' | 'not-installed' | 'login-required' | 'unknown';
  statusLabel: string;
  installCommand: string | null;
}
