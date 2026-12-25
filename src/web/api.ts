import type { AgentDetection, Capabilities, AgentKind, AgentSession, Change, DiffResult, RepoInfo, TerminalInfo, TreeEntry, TrustStatus, Workspace } from './types';
import type { TaskRow } from './taskListState';
import type { StatsRow, RecommendResult } from './statsViewState';
import type { VerifyResult } from '../shared/task';
import type { TaskOptions } from './taskNewState';
import type { SearchResponse } from './searchState';
import type { ReplaceFileResult, ReplacePreview, ReplaceTarget } from './replaceState';
import { ApiError, BaseBranchMismatchError, ConflictError, MergeConflictError, RunningError, errorMessage } from './errors';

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
      if (res.status === 409 && typeof (b as { currentBranch?: unknown }).currentBranch === 'string') throw new BaseBranchMismatchError(b.error ?? 'merge 先がBase branchと違う');
      if (res.status === 409 && (b as { running?: unknown }).running) throw new RunningError(b.error ?? '稼働中', b.detail);
      throw new ApiError(b.error ?? `HTTP ${res.status}`, b.detail);
    }
    return body as T;
  }
  return {
    repo: () => call<RepoInfo & { path: string; warnings: string[]; setupCommands?: string }>('/api/repo'),
    workspaces: () => call<Workspace[]>('/api/workspaces'),
    agents: () => call<AgentSession[]>('/api/agents'),
    tasks: () => call<TaskRow[]>('/api/tasks'),
    task: (id: string) => call<TaskRow>(`/api/tasks/${encodeURIComponent(id)}`),
    taskRestart: (id: string) => call<{ ok?: boolean }>(`/api/tasks/${encodeURIComponent(id)}/restart`, { method: 'POST', body: '{}' }),
    taskMessage: (id: string, message: string) => call<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(id)}/message`, { method: 'POST', body: JSON.stringify({ message }) }),
    taskRename: (id: string, title: string) => call<TaskRow>(`/api/tasks/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ title }) }),
    taskVerify: (id: string) => call<VerifyResult>(`/api/tasks/${encodeURIComponent(id)}/verify`, { method: 'POST' }),
    taskComplete: (id: string, acknowledgeUnverified?: boolean, mode?: 'ff' | 'merge') =>
      call<TaskRow>(`/api/tasks/${encodeURIComponent(id)}/complete`, { method: 'POST', ...(acknowledgeUnverified || mode ? { body: JSON.stringify({ ...(acknowledgeUnverified ? { acknowledgeUnverified: true } : {}), ...(mode ? { mode } : {}) }) } : {}) }),
    taskAbort: (id: string, confirmDiscardDirty?: boolean) =>
      call<TaskRow>(`/api/tasks/${encodeURIComponent(id)}/abort`, { method: 'POST', ...(confirmDiscardDirty ? { body: JSON.stringify({ confirmDiscardDirty: true }) } : {}) }),
    taskConflictPrepare: (id: string) => call<{ files: string[]; instruction: string }>(`/api/tasks/${encodeURIComponent(id)}/conflict/prepare`, { method: 'POST' }),
    taskConflictFix: (id: string) => call<{ files: string[]; instruction: string }>(`/api/tasks/${encodeURIComponent(id)}/conflict/fix`, { method: 'POST' }),
    concurrency: () => call<{ running: number; limit: number; breakdown?: { working: number; waiting: number; attention: number; conflict: number } }>('/api/concurrency'),
    taskOptions: () => call<TaskOptions>('/api/task-options'),
    addModel: (agentKind: string, model: string) => call<unknown>('/api/models', { method: 'POST', body: JSON.stringify({ agentKind, model }) }),
    setTaskLimit: (n: number) => call<{ maxConcurrentTasks: number }>('/api/task-options', { method: 'PUT', body: JSON.stringify({ maxConcurrentTasks: n }) }),
    createTask: (b: { title: string; prompt: string; kind: string; agentKind: string; model: string; baseBranch: string; verifyCommand?: string }) =>
      call<{ id: string }>('/api/tasks', { method: 'POST', body: JSON.stringify(b) }),
    statsModels: (kind?: string, days?: number | null) => {
      const q = [kind ? `kind=${encodeURIComponent(kind)}` : '', days ? `days=${days}` : ''].filter(Boolean).join('&');
      return call<StatsRow[]>(`/api/stats/models${q ? `?${q}` : ''}`);
    },
    statsRecommend: (kind: string, billing?: 'subscription') => call<RecommendResult>(`/api/stats/recommend?kind=${encodeURIComponent(kind)}${billing ? `&billing=${billing}` : ''}`),
    agentsStatus: () => call<{ agents: AgentDetection[]; searched?: string[]; recentLimits?: Record<string, { hitAt: string; resetsAt: string }> }>('/api/agents/status'),
    agentsRescan: () => call<{ agents: AgentDetection[]; searched?: string[] }>('/api/agents/rescan', { method: 'POST', body: '{}' }),
    agentKinds: () => call<AgentKind[]>('/api/agent-kinds'),
    tree: (id: string, path = '') => call<TreeEntry[]>(`/api/workspaces/${id}/tree?path=${encodeURIComponent(path)}`),
    imageDataUrl: (id: string, path: string) => call<{ path: string; content: string }>(`/api/workspaces/${id}/file?path=${encodeURIComponent(path)}&encoding=dataurl`),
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
    changes: (id: string, base?: string) => call<Change[]>(`/api/workspaces/${id}/changes${base ? `?base=${encodeURIComponent(base)}` : ''}`),
    diff: (id: string, path: string, base?: string, conflict = false) => call<DiffResult>(`/api/workspaces/${id}/diff?path=${encodeURIComponent(path)}${base ? `&base=${encodeURIComponent(base)}` : ''}${conflict ? '&conflict=1' : ''}`),
    diffScope: (id: string, scope: 'staged' | 'unstaged') =>
      call<{ text: string; truncated: boolean }>(`/api/workspaces/${id}/diff?scope=${scope}`),
    hunk: (id: string, path: string, patch: string, op: 'stage' | 'unstage' | 'discard') =>
      call<{ ok: boolean }>(`/api/workspaces/${id}/hunk`, { method: 'POST', body: JSON.stringify({ path, patch, op }) }),
    workspaceDiff:(id: string, base: string) =>
      call<{ text: string; truncated: boolean }>(`/api/workspaces/${id}/diff?base=${encodeURIComponent(base)}`),
    startAgent: (wid: string, kindId: string, prompt?: string, model?: string) =>
      call<AgentSession>(`/api/workspaces/${wid}/agents`, { method: 'POST', body: JSON.stringify({ kindId, prompt, model }) }),
    agentInput: (aid: string, data: string) => call<{ ok: boolean }>(`/api/agents/${aid}/input`, { method: 'POST', body: JSON.stringify({ data }) }),
    stopAgent: (aid: string) => call<{ ok: boolean }>(`/api/agents/${aid}/stop`, { method: 'POST', body: '{}' }),
    deleteWorkspace: (id: string, force?: 'stop') => call<{ ok: boolean }>(`/api/workspaces/${id}${force ? `?force=${force}` : ''}`, { method: 'DELETE' }),
    terminals: (id: string) => call<TerminalInfo[]>(`/api/workspaces/${id}/terminals`),
    addTerminal: (id: string) => call<TerminalInfo>(`/api/workspaces/${id}/terminals`, { method: 'POST', body: '{}' }),
    closeTerminal: (id: string, tid: string) => call<{ ok: boolean }>(`/api/workspaces/${id}/terminals/${tid}`, { method: 'DELETE' }),
    stage: (id: string, files: string[]) => call<{ ok: boolean }>(`/api/workspaces/${id}/stage`, { method: 'POST', body: JSON.stringify({ files }) }),
    unstage: (id: string, files: string[]) => call<{ ok: boolean }>(`/api/workspaces/${id}/unstage`, { method: 'POST', body: JSON.stringify({ files }) }),
    commit: (id: string, message: string) => call<{ ok: boolean }>(`/api/workspaces/${id}/commit`, { method: 'POST', body: JSON.stringify({ message }) }),
    merge: (id: string, mode: 'ff' | 'merge', acknowledgeUnverified?: boolean) => call<{ ok: boolean; output?: string }>(`/api/workspaces/${id}/merge`, { method: 'POST', body: JSON.stringify({ mode, ...(acknowledgeUnverified ? { acknowledgeUnverified: true } : {}) }) }),
    settings: () => call<{ persistToken: boolean }>('/api/settings'),
    setSettings: (s: { persistToken: boolean }) => call<{ persistToken: boolean }>('/api/settings', { method: 'PUT', body: JSON.stringify(s) }),
    configTrust: () => call<TrustStatus>('/api/config-trust'),
    approveConfigTrust: (hash: string) => call<TrustStatus>('/api/config-trust', { method: 'POST', body: JSON.stringify({ hash }) }),
    capabilities: (id: string) => call<Capabilities>(`/api/workspaces/${id}/capabilities`),
    push: (id: string) => call<{ output: string }>(`/api/workspaces/${id}/push`, { method: 'POST', body: JSON.stringify({ confirm: true }) }),
    pr: (id: string, title: string, body?: string) =>
      call<{ url: string }>(`/api/workspaces/${id}/pr`, { method: 'POST', body: JSON.stringify({ confirm: true, title, body }) }),
    branches: () => call<{ branches: string[]; current?: string }>('/api/repo/branches'),
    createWorkspace: (branch: string, opts: { baseBranch?: string; setupCommands?: string } = {}) =>
      call<Workspace>('/api/workspaces', { method: 'POST', body: JSON.stringify({ branch, ...opts }) }),
    approveSetup: (id: string, hash: string) => call<unknown>(`/api/workspaces/${id}/setup/approve`, { method: 'POST', body: JSON.stringify({ hash }) }),
  };
}
