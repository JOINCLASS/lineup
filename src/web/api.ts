import type { AgentKind, AgentSession, Change, DiffResult, RepoInfo, TreeEntry, Workspace } from './types';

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
    tree: (id: string, path = '') => call<TreeEntry[]>(`/api/workspaces/${id}/tree?path=${encodeURIComponent(path)}`),
    file: (id: string, path: string) => call<{ path: string; content: string }>(`/api/workspaces/${id}/file?path=${encodeURIComponent(path)}`),
    writeFile: (id: string, path: string, content: string) =>
      call<{ ok: boolean }>(`/api/workspaces/${id}/file`, { method: 'PUT', body: JSON.stringify({ path, content }) }),
    changes: (id: string) => call<Change[]>(`/api/workspaces/${id}/changes`),
    diff: (id: string, path: string) => call<DiffResult>(`/api/workspaces/${id}/diff?path=${encodeURIComponent(path)}`),
    deleteWorkspace: (id: string) => call<{ ok: boolean }>(`/api/workspaces/${id}`, { method: 'DELETE' }),
    createWorkspace: (branch: string) => call<Workspace>('/api/workspaces', { method: 'POST', body: JSON.stringify({ branch }) }),
  };
}
