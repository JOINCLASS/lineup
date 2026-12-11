import type { AgentKind, AgentSession, RepoInfo, Workspace } from './types';

export function createApi(f: typeof fetch = (...a) => fetch(...a), token?: string) {
  async function call<T>(url: string, init?: RequestInit): Promise<T> {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await f(url, { ...init, headers });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
    return body as T;
  }
  return {
    repo: () => call<RepoInfo & { path: string; warnings: string[] }>('/api/repo'),
    workspaces: () => call<Workspace[]>('/api/workspaces'),
    agents: () => call<AgentSession[]>('/api/agents'),
    agentKinds: () => call<AgentKind[]>('/api/agent-kinds'),
    createWorkspace: (branch: string) => call<Workspace>('/api/workspaces', { method: 'POST', body: JSON.stringify({ branch }) }),
  };
}
