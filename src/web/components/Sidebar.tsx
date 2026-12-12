import type { AgentSession, Workspace } from '../types';
import type { Route } from '../route';
import { workspaceHref } from '../route';
import { baseLabel } from '../dashboardState';

const FIXED = [
  { href: '/', label: 'ダッシュボード', on: (r: Route) => r.page === 'dashboard' },
  { href: '/runs/new', label: '並列で試す', on: (r: Route) => r.page === 'runNew' || r.page === 'runs' || r.page === 'run' || r.page === 'runCompare' },
  { href: '/compare', label: '比較', on: (r: Route) => r.page === 'compare' },
];

const STATE_LABEL = { running: '動作中', idle: '入力待ち' } as const;

/** 作業場の状態: 入力待ちを優先し、次に動作中。終了だけなら出さない */
function stateOf(agents: AgentSession[]): { state: 'running' | 'idle'; idle: number } | null {
  const idle = agents.filter((a) => a.status === 'idle').length;
  if (idle) return { state: 'idle', idle };
  return agents.some((a) => a.status === 'running') ? { state: 'running', idle: 0 } : null;
}

export function Sidebar({ workspaces, onAdd, route, agents = [] }: { workspaces: Workspace[]; onAdd?: () => void; route?: Route; agents?: AgentSession[] }) {
  const current = (on: boolean) => (on ? ({ 'aria-current': 'page' } as const) : {});
  return (
    <aside className="sidebar">
      <nav aria-label="メイン">
        <ul className="sidebar-fixed">
          {FIXED.map((f) => (
            <li key={f.href}>
              <a href={f.href} {...current(!!route && f.on(route))}>{f.label}</a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="sidebar-head">
        <span>作業場</span>
        <button type="button" className="primary" onClick={onAdd}>＋作業場</button>
      </div>
      <ul>
        {workspaces.map((w) => {
          const s = stateOf(agents.filter((a) => a.workspaceId === w.id));
          return (
            <li key={w.id}>
              <a href={workspaceHref(w.id)} {...current(route?.page === 'workspace' && route.id === w.id)}>
                <span className="ws-line">
                  <span className="branch">{w.branch}</span>
                  {s && (
                    <span className="ws-state">
                      <span className={`state-dot ${s.state}`} title={STATE_LABEL[s.state]} role="img" aria-label={STATE_LABEL[s.state]} />
                      {s.idle > 0 && <span className="badge">{s.idle}</span>}
                    </span>
                  )}
                </span>
                <span className="meta">
                  変更 {w.changedCount} · {baseLabel(w)}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
