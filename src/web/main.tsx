import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { createApi } from './api';
import { Dashboard } from './components/Dashboard';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { Tabs } from './components/Tabs';
import { parseRoute } from './route';
import type { AgentKind, AgentSession, RepoInfo, Workspace } from './types';

const token = new URLSearchParams(location.search).get('token') ?? sessionStorage.getItem('wb_token') ?? undefined;
if (token) sessionStorage.setItem('wb_token', token);
const api = createApi(undefined, token);

function App() {
  const [route, setRoute] = useState(() => parseRoute(location.pathname, location.search));
  const [repo, setRepo] = useState<RepoInfo | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [agents, setAgents] = useState<AgentSession[]>([]);
  const [kinds, setKinds] = useState<AgentKind[]>([]);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState('');

  const refresh = useCallback(() => {
    Promise.all([api.workspaces(), api.agents()])
      .then(([w, a]) => { setWorkspaces(w); setAgents(a); setNow(Date.now()); setError(''); })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    api.repo().then(setRepo).catch((e: Error) => setError(e.message));
    api.agentKinds().then(setKinds).catch(() => {});
    refresh();
    const t = setInterval(refresh, 3000);
    const pop = () => setRoute(parseRoute(location.pathname, location.search));
    addEventListener('popstate', pop);
    return () => { clearInterval(t); removeEventListener('popstate', pop); };
  }, [refresh]);

  // 未知のパスはダッシュボードへ戻す
  useEffect(() => {
    if (route.page === 'dashboard' && location.pathname !== '/') history.replaceState(null, '', '/');
  }, [route]);

  const navigate = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a');
    if (!a || e.metaKey || e.ctrlKey || a.origin !== location.origin) return;
    e.preventDefault();
    history.pushState(null, '', a.pathname + a.search);
    setRoute(parseRoute(a.pathname, a.search));
  };

  const add = async () => {
    const branch = prompt('ブランチ名（新規または既存）');
    if (!branch) return;
    try { await api.createWorkspace(branch); refresh(); } catch (e) { setError((e as Error).message); }
  };

  return (
    <div className="layout" onClick={navigate}>
      <Header repo={repo} />
      <Sidebar workspaces={workspaces} onAdd={add} />
      <Tabs route={route} workspaces={workspaces} />
      <main>
        {error && <p className="empty">{error}</p>}
        {route.page === 'dashboard' && <Dashboard workspaces={workspaces} agents={agents} kinds={kinds} now={now} />}
        {route.page === 'workspace' && <p className="empty">作業場の画面（別タスクで実装）</p>}
        {route.page === 'compare' && <p className="empty">作業場の比較（別タスクで実装）</p>}
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
