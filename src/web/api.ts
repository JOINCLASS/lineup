import type { RunCompareData, RunFileDiff, AdoptResult, RunGroup, Capabilities, CompareFile, CompareResult, AgentKind, AgentSession, Change, DiffResult, RepoInfo, TerminalInfo, TreeEntry, TrustStatus, Workspace } from './types';
import type { SearchResponse } from './searchState';
import type { ReplaceFileResult, ReplacePreview, ReplaceTarget } from './replaceState';
import { ApiError, ConflictError, MergeConflictError, RunningError, errorMessage } from './errors';

export function createApi(f: typeof fetch = (...a) => fetch(...a), token?: string) {
  async function call<T>(url: string, init?: RequestInit): Promise<T> {
    const headers: Record<string, string> = { 'x-workbench': '1' };
    if (init?.body !== undefined) headers['content-type'] = 'application/json'; // 本文の無い DELETE・GET には付けない
    if (token) headers.authorization = `Bearer ${token}`;
    const res = await f(url, { ...init, headers }).catch((e: unknown) => {
      throw new ApiError(`サーバーに接続できません: ${errorMessage(e)}`);
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      // 一括置換の適用: 全ファイルが 409 でも個別の結果を返す
      if (res.status === 409 && Array.isArray((body as { results?: unknown }).results)) return body as T;
      const b = body as { error?: string; detail?: string; content?: string; version?: string };
      if (res.status === 409 && typeof b.content === 'string' && typeof b.version === 'string') throw new ConflictError(b.error ?? '衝突', b.content, b.version);
      const conflicts = (b as { conflicts?: unknown }).conflicts;
      if (res.status === 409 && Array.isArray(conflicts)) throw new MergeConflictError(b.error ?? '衝突', conflicts as string[]);
      if (res.status === 409 && (b as { running?: unknown }).running) throw new RunningError(b.error ?? '稼働中', b.detail);
      throw new ApiError(b.error ?? `HTTP ${res.status}`, b.detail);
    }
    return body as T;
  }
  return {
    repo: () => call<RepoInfo & { path: string; warnings: string[]; setupCommands?: string }>('/api/repo'),
    workspaces: () => call<Workspace[]>('/api/workspaces'),
    agents: () => call<AgentSession[]>('/api/agents'),
    agentKinds: () => call<AgentKind[]>('/api/agent-kinds'),
    tree: (id: string, path = '') => call<TreeEntry[]>(`/api/workspaces/${id}/tree?path=${encodeURIComponent(path)}`),
    file: (id: string, path: string) => call<{ path: string; content: string; version?: string }>(`/api/workspaces/${id}/file?path=${encodeURIComponent(path)}`),
    writeFile: (id: string, path: string, content: string, baseVersion?: string) =>
      call<{ ok: boolean; version?: string }>(`/api/workspaces/${id}/file`, {
        method: 'PUT',
        body: JSON.stringify(baseVersion === undefined ? { path, content } : { path, content, baseVersion }),
      }),
    createFile: (id: string, path: string) => call<{ ok: boolean }>(`/api/workspaces/${id}/file/create`, { method: 'POST', body: JSON.stringify({ path }) }),
    deleteFile: (id: string, path: string) => call<{ ok: boolean }>(`/api/workspaces/${id}/file?path=${encodeURIComponent(path)}`, { method: 'DELETE' }),
    folderSummary: (id: string, path: string) => call<{ files: number; folders: number }>(`/api/workspaces/${id}/folder?path=${encodeURIComponent(path)}`),
    deleteFolder: (id: string, path: string) => call<{ ok: boolean }>(`/api/workspaces/${id}/folder?path=${encodeURIComponent(path)}`, { method: 'DELETE' }),
    renameFile: (id: string, from: string, to: string) => call<{ ok: boolean }>(`/api/workspaces/${id}/file/rename`, { method: 'POST', body: JSON.stringify({ from, to }) }),
    search: (id: string, q: string, caseSensitive: boolean) =>
      call<SearchResponse>(`/api/workspaces/${id}/search?q=${encodeURIComponent(q)}&case=${caseSensitive}`),
    replacePreview: (id: string, q: string, replace: string, caseSensitive: boolean) =>
      call<ReplacePreview>(`/api/workspaces/${id}/replace/preview`, { method: 'POST', body: JSON.stringify({ q, replace, case: caseSensitive }) }),
    replaceApply: (id: string, q: string, replace: string, caseSensitive: boolean, files: ReplaceTarget[]) =>
      call<{ results: ReplaceFileResult[] }>(`/api/workspaces/${id}/replace/apply`, { method: 'POST', body: JSON.stringify({ q, replace, case: caseSensitive, files }) }),
    files: (id: string) => call<{ files: string[] }>(`/api/workspaces/${id}/files`),
    changes: (id: string) => call<Change[]>(`/api/workspaces/${id}/changes`),
    diff: (id: string, path: string) => call<DiffResult>(`/api/workspaces/${id}/diff?path=${encodeURIComponent(path)}`),
    diffScope: (id: string, scope: 'staged' | 'unstaged') =>
      call<{ text: string; truncated: boolean }>(`/api/workspaces/${id}/diff?scope=${scope}`),
    hunk: (id: string, path: string, patch: string, op: 'stage' | 'unstage') =>
      call<{ ok: boolean }>(`/api/workspaces/${id}/hunk`, { method: 'POST', body: JSON.stringify({ path, patch, op }) }),
    workspaceDiff:(id: string, base: string) =>
      call<{ text: string; truncated: boolean }>(`/api/workspaces/${id}/diff?base=${encodeURIComponent(base)}`),
    startAgent: (wid: string, kindId: string, prompt?: string) =>
      call<AgentSession>(`/api/workspaces/${wid}/agents`, { method: 'POST', body: JSON.stringify({ kindId, prompt }) }),
    agentInput: (aid: string, data: string) => call<{ ok: boolean }>(`/api/agents/${aid}/input`, { method: 'POST', body: JSON.stringify({ data }) }),
    stopAgent: (aid: string) => call<{ ok: boolean }>(`/api/agents/${aid}/stop`, { method: 'POST', body: '{}' }),
    compare: (left: string, right: string) =>
      call<CompareResult>(`/api/compare?left=${encodeURIComponent(left)}&right=${encodeURIComponent(right)}`),
    compareFile: (left: string, right: string, path: string) =>
      call<CompareFile>(`/api/compare/file?left=${encodeURIComponent(left)}&right=${encodeURIComponent(right)}&path=${encodeURIComponent(path)}`),
    deleteWorkspace: (id: string, force?: 'stop') => call<{ ok: boolean }>(`/api/workspaces/${id}${force ? `?force=${force}` : ''}`, { method: 'DELETE' }),
    terminals: (id: string) => call<TerminalInfo[]>(`/api/workspaces/${id}/terminals`),
    addTerminal: (id: string) => call<TerminalInfo>(`/api/workspaces/${id}/terminals`, { method: 'POST', body: '{}' }),
    closeTerminal: (id: string, tid: string) => call<{ ok: boolean }>(`/api/workspaces/${id}/terminals/${tid}`, { method: 'DELETE' }),
    stage: (id: string, files: string[]) => call<{ ok: boolean }>(`/api/workspaces/${id}/stage`, { method: 'POST', body: JSON.stringify({ files }) }),
    unstage: (id: string, files: string[]) => call<{ ok: boolean }>(`/api/workspaces/${id}/unstage`, { method: 'POST', body: JSON.stringify({ files }) }),
    commit: (id: string, message: string) => call<{ ok: boolean }>(`/api/workspaces/${id}/commit`, { method: 'POST', body: JSON.stringify({ message }) }),
    merge: (id: string, mode: 'ff' | 'merge') => call<{ ok: boolean; output?: string }>(`/api/workspaces/${id}/merge`, { method: 'POST', body: JSON.stringify({ mode }) }),
    settings: () => call<{ persistToken: boolean }>('/api/settings'),
    setSettings: (s: { persistToken: boolean }) => call<{ persistToken: boolean }>('/api/settings', { method: 'PUT', body: JSON.stringify(s) }),
    configTrust: () => call<TrustStatus>('/api/config-trust'),
    approveConfigTrust: (hash: string) => call<TrustStatus>('/api/config-trust', { method: 'POST', body: JSON.stringify({ hash }) }),
    capabilities: (id: string) => call<Capabilities>(`/api/workspaces/${id}/capabilities`),
    push: (id: string) => call<{ output: string }>(`/api/workspaces/${id}/push`, { method: 'POST', body: JSON.stringify({ confirm: true }) }),
    pr: (id: string, title: string, body?: string) =>
      call<{ url: string }>(`/api/workspaces/${id}/pr`, { method: 'POST', body: JSON.stringify({ confirm: true, title, body }) }),
    runs: () => call<RunGroup[]>('/api/runs'),
    run: (id: string) => call<RunGroup>(`/api/runs/${encodeURIComponent(id)}`),
    createRun: (input: { instruction: string; baseBranch: string; shortName: string; agents: { kind: string; count: number }[]; verifyCommand?: string }) =>
      call<{ run: RunGroup; failures: { kind: string; branch: string; reason: string }[] }>('/api/runs', { method: 'POST', body: JSON.stringify(input) }),
    adoptRun: (id: string, workspaceId: string, cleanup: boolean) =>
      call<AdoptResult>(`/api/runs/${encodeURIComponent(id)}/adopt`, { method: 'POST', body: JSON.stringify({ workspaceId, cleanup }) }),
    runCompare: (id: string) => call<RunCompareData>(`/api/runs/${encodeURIComponent(id)}/compare`),
    runFileDiff: (id: string, file: string, a: string, b: string) =>
      call<RunFileDiff>(`/api/runs/${encodeURIComponent(id)}/diff?file=${encodeURIComponent(file)}&a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`),
    verifyRun: (id: string, command?: string) =>
      call<{ state: string; command: string | null }>(`/api/runs/${encodeURIComponent(id)}/verify`, { method: 'POST', body: JSON.stringify(command ? { command } : {}) }),
    branches: () => call<{ branches: string[]; current?: string }>('/api/repo/branches'),
    createWorkspace: (branch: string, opts: { baseBranch?: string; setupCommands?: string } = {}) =>
      call<Workspace>('/api/workspaces', { method: 'POST', body: JSON.stringify({ branch, ...opts }) }),
    approveSetup: (id: string, hash: string) => call<unknown>(`/api/workspaces/${id}/setup/approve`, { method: 'POST', body: JSON.stringify({ hash }) }),
  };
}
