import type { Route } from '../route';
import { workspaceHref } from '../route';
import type { Workspace } from '../types';

export function Tabs({ route, workspaces }: { route: Route; workspaces: Workspace[] }) {
  const cls = (on: boolean) => (on ? 'tab active' : 'tab');
  return (
    <nav className="tabs">
      <a className={cls(route.page === 'dashboard')} href="/">ダッシュボード</a>
      {workspaces.map((w) => (
        <a key={w.id} className={cls(route.page === 'workspace' && route.id === w.id)} href={workspaceHref(w.id)}>
          {w.branch}
        </a>
      ))}
      <a className={cls(route.page === 'runNew' || route.page === 'runs' || route.page === 'run')} href="/runs/new">並列で試す</a>
      <a className={cls(route.page === 'compare')} href="/compare">比較</a>
    </nav>
  );
}
