import type { AgentSession } from './types';

export const SETTINGS_SECTIONS = ['general', 'agents', 'tasks', 'config-files', 'keys'] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

export type Route =
  | { page: 'dashboard'; focusCompose?: true }
  | { page: 'workspaces' }
  | { page: 'stats'; kind?: string; days?: number | null }
  | { page: 'settings'; section: SettingsSection }
  | { page: 'task'; id: string }
  | { page: 'workspace'; id: string; tab?: string; agent?: string; file?: string };

export function parseRoute(pathname: string, search: string): Route {
  const q = new URLSearchParams(search);
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] === 'workspaces' && parts.length === 2) {
    const r: Route = { page: 'workspace', id: decodeURIComponent(parts[1]) };
    const tab = q.get('tab');
    const agent = q.get('agent');
    if (tab) r.tab = tab;
    if (agent) r.agent = agent;
    const file = q.get('file');
    if (file) r.file = file;
    return r;
  }
  if (parts[0] === 'tasks' && parts.length === 2) {
    // /tasks/new は廃止。ホームの入力欄へ移す
    return parts[1] === 'new' ? { page: 'dashboard', focusCompose: true } : { page: 'task', id: decodeURIComponent(parts[1]) };
  }
  if (parts[0] === 'stats' && parts.length === 1) {
    const r: Route = { page: 'stats' };
    const kind = q.get('kind');
    if (kind) r.kind = kind === 'all' ? '' : kind;
    const range = q.get('range');
    if (range === 'all') r.days = null;
    else if (range && /^\d+d$/.test(range)) r.days = Number(range.slice(0, -1));
    return r;
  }
  if (parts[0] === 'settings' && parts.length <= 2) {
    // 旧い /settings/config は設定ファイルの区分へ。/settings・未知の区分は一般へ
    const s = parts[1] === 'config' ? 'config-files' : parts[1];
    return { page: 'settings', section: (SETTINGS_SECTIONS as readonly string[]).includes(s ?? '') ? (s as SettingsSection) : 'general' };
  }
  if (parts[0] === 'workspaces' && parts.length === 1) return { page: 'workspaces' };
  return { page: 'dashboard' };
}

/** /stats?kind=…&range=7d。range が無いときの期間は Stats が過去 30 日にする。「すべて」は range=all */
export function statsHref({ kind, days }: { kind?: string; days?: number | null }): string {
  const q = new URLSearchParams();
  if (kind != null) q.set('kind', kind || 'all');
  if (days === null) q.set('range', 'all');
  else if (days !== undefined) q.set('range', `${days}d`);
  return q.size ? `/stats?${q}` : '/stats';
}

export const workspaceHref = (id: string) => `/workspaces/${encodeURIComponent(id)}`;
export const agentHref = (a: Pick<AgentSession, 'id' | 'workspaceId'>) =>
  `${workspaceHref(a.workspaceId)}?tab=agent&agent=${encodeURIComponent(a.id)}`;
