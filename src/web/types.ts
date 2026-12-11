export interface Workspace {
  id: string;
  path: string;
  branch: string;
  changedCount: number;
  ahead: number | null;
  behind: number | null;
  isMain: boolean;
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
  status: 'running' | 'idle' | 'exited';
  exitCode: number | null;
  startedAt: number;
  lastOutput: string;
}
export interface RepoInfo {
  name: string;
  branch: string;
}
