import { AlertTriangle, BarChart3, CheckCircle2, FolderGit2, Hourglass, ListTodo, Loader, OctagonX, Plus, Settings } from 'lucide-react';
import type { TaskState } from '../../shared/task';
import type { TaskRow } from '../taskListState';
import { liveTasks, stateLabel, taskHref } from '../taskListState';
import type { AgentSession, Workspace } from '../types';
import type { Route } from '../route';
import { workspaceHref } from '../route';
import { baseLabel } from '../dashboardState';

const FIXED = [
  { href: '/', label: 'Tasks', Icon: ListTodo, on: (r: Route) => r.page === 'dashboard' || r.page === 'task' || r.page === 'task-new' },
  { href: '/stats', label: 'Stats', Icon: BarChart3, on: (r: Route) => r.page === 'stats' },
  { href: '/workspaces', label: 'Workspaces', Icon: FolderGit2, on: (r: Route) => r.page === 'workspaces' },
];

/** 状態は形（アイコン）＋色＋文字で表す */
const STATE_ICON: Record<TaskState, typeof Loader> = { attention: AlertTriangle, waiting: Hourglass, working: Loader, stopped: OctagonX, done: CheckCircle2 };

const STATE_LABEL = { running: '動作中', idle: '入力待ち' } as const;

/** 作業場の状態: 入力待ちを優先し、次に動作中。終了だけなら出さない */
function stateOf(agents: AgentSession[]): { state: 'running' | 'idle'; idle: number } | null {
  const idle = agents.filter((a) => a.status === 'idle').length;
  if (idle) return { state: 'idle', idle };
  return agents.some((a) => a.status === 'running') ? { state: 'running', idle: 0 } : null;
}

export function Sidebar({ workspaces, onAdd, onSettings, route, agents = [], tasks = [] }: { tasks?: TaskRow[]; workspaces: Workspace[]; onAdd?: () => void; onSettings?: () => void; route?: Route; agents?: AgentSession[] }) {
  const current = (on: boolean) => (on ? ({ 'aria-current': 'page' } as const) : {});
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">Lineup</div>
      <nav aria-label="メイン">
        <ul className="sidebar-fixed">
          {FIXED.map((f) => (
            <li key={f.href}>
              <a href={f.href} {...current(!!route && f.on(route))}><f.Icon aria-hidden="true" />{f.label}</a>
            </li>
          ))}
          <li>
            <button type="button" className="ghost nav-settings" data-nav="settings" onClick={onSettings}><Settings aria-hidden="true" />Settings</button>
          </li>
        </ul>
      </nav>
      <div className="sidebar-head">
        <span>実行中のタスク</span>
      </div>
      <ul className="sidebar-tasks">
        {liveTasks(tasks).map((t) => {
          const Icon = STATE_ICON[t.state] ?? Loader;
          return (
            <li key={t.id}>
              <a href={taskHref(t.id)} title={t.title} {...current(route?.page === 'task' && route.id === t.id)}>
                <Icon aria-hidden="true" className={`task-state ${t.state}`} />
                <span className="task-title">{t.title}</span>
                <span className="sr-only">{stateLabel(t.state)}</span>
              </a>
            </li>
          );
        })}
      </ul>
      <div className="sidebar-head">
        <span>Workspace</span>
        <button type="button" className="primary" onClick={onAdd}><Plus aria-hidden="true" />New workspace</button>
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
