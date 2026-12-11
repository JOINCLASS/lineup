import type { Workspace } from '../types';
import { workspaceHref } from '../route';
import { baseLabel } from '../dashboardState';

export function Sidebar({ workspaces, onAdd }: { workspaces: Workspace[]; onAdd?: () => void }) {
  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <span>作業場</span>
        <button type="button" onClick={onAdd}>＋作業場</button>
      </div>
      <ul>
        {workspaces.map((w) => (
          <li key={w.id}>
            <a href={workspaceHref(w.id)}>
              <span className="branch">{w.branch}</span>
              <span className="meta">
                変更 {w.changedCount} · {baseLabel(w)}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </aside>
  );
}
