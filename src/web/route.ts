import type { AgentSession } from './types';

export type Route =
  | { page: 'dashboard' }
  | { page: 'workspaces' }
  | { page: 'workspace'; id: string; tab?: string; agent?: string }
  | { page: 'runNew' }
  | { page: 'runs' }
  | { page: 'run'; id: string }
  | { page: 'runCompare'; id: string; left?: string; right?: string }
  | { page: 'compare'; left?: string; right?: string };

export function parseRoute(pathname: string, search: string): Route {
  const q = new URLSearchParams(search);
  const parts = pathname.split('/').filter(Boolean);
  if (parts[0] === 'workspaces' && parts.length === 2) {
    const r: Route = { page: 'workspace', id: decodeURIComponent(parts[1]) };
    const tab = q.get('tab');
    const agent = q.get('agent');
    if (tab) r.tab = tab;
    if (agent) r.agent = agent;
    return r;
  }
  if (parts[0] === 'workspaces' && parts.length === 1) return { page: 'workspaces' };
  if (parts[0] === 'runs') {
    if (parts.length === 1) return { page: 'runs' };
    if (parts.length === 3 && parts[2] === 'compare' && parts[1] !== 'new') {
      const r: Route = { page: 'runCompare', id: decodeURIComponent(parts[1]) };
      const left = q.get('left');
      const right = q.get('right');
      if (left) r.left = left;
      if (right) r.right = right;
      return r;
    }
    if (parts.length === 2) return parts[1] === 'new' ? { page: 'runNew' } : { page: 'run', id: decodeURIComponent(parts[1]) };
  }
  if (parts[0] === 'compare'&& parts.length === 1) {
    const r: Route = { page: 'compare' };
    const left = q.get('left');
    const right = q.get('right');
    if (left) r.left = left;
    if (right) r.right = right;
    return r;
  }
  return { page: 'dashboard' };
}

export const workspaceHref = (id: string) => `/workspaces/${encodeURIComponent(id)}`;
export const agentHref = (a: Pick<AgentSession, 'id' | 'workspaceId'>) =>
  `${workspaceHref(a.workspaceId)}?tab=agent&agent=${encodeURIComponent(a.id)}`;
