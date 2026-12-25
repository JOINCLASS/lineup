import { useCallback, useRef, useEffect, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { initTheme } from './theme';
import { concurrencyTitle, type ConcurrencyBreakdown } from '../shared/concurrency';
import { concurrencyBreakdown } from './sidebarState';
import { createApi } from './api';
import { HomeScreen } from './components/HomeScreen';
import { TaskView } from './components/TaskView';
import { Stats } from './components/StatsView';
import { SettingsScreen } from './components/SettingsScreen';
import { ApprovalBanner, ConfigUnreadableBanner } from './components/ApprovalBanner';
import { Dashboard } from './components/Dashboard';
import { WorkspacesView } from './components/WorkspacesView';
import { liveTasks, taskHref, type TaskRow } from './taskListState';
import { CompletionToasts } from './components/Toasts';
import { ConfirmHost } from './components/ConfirmHost';
import { OPEN_PALETTE_EVENT } from './conflictKeys';
import { CommandPalette } from './components/CommandPalette';
import { confirmMessage } from './confirmState';
import { appKey, chordTarget, isTyping, sidebarToggles } from './appKeys';
import type { ComposeInitial } from './composeState';
import { QuickCompose } from './components/QuickCompose';
import { CreateWorkspaceDialog } from './components/CreateWorkspaceDialog';
import { ConfigTrustDialog } from './components/ConfigTrustDialog';
import { Sidebar } from './components/Sidebar';
import { ShortcutHelp } from './components/ShortcutHelp';
import { WorkspaceView } from './components/WorkspaceView';
import { ErrorBoundary, LoadErrorGuide } from './components/ErrorBoundary';
import { NotFoundView } from './components/NotFoundView';
import { WorkspaceSkeleton } from './components/WorkspaceSkeleton';
import { errorMessage, installGlobalErrorHandlers } from './errors';
import { notify } from './toastState';
import { needsApproval, reloadLimit, unreadableMessage } from './configTrustState';
import { showApprovalBand } from './settingsState';
import { useEvents } from './useEvents';
import { initToken } from './token';
import { agentTransitions, notifyTransitions } from './dashboardState';
import { parseRoute, statsHref, workspaceHref } from './route';
import type { AgentKind, AgentSession, RepoInfo, TrustStatus, Workspace } from './types';

const token = initToken(location, sessionStorage, history);
const api = createApi(undefined, token);

function App() {
  const [route, setRoute] = useState(() => parseRoute(location.pathname, location.search));
  const [repo, setRepo] = useState<RepoInfo | null>(null);
  // 取得に失敗したら骨格のままにせず、既定の名前に戻す
  const [repoFailed, setRepoFailed] = useState(false);
  const [workspaces, setWorkspaces] = useState<Workspace[]>(() => (window as unknown as { __WORKSPACES__?: Workspace[] }).__WORKSPACES__ ?? []);
  const [agents, setAgents] = useState<AgentSession[]>([]);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [kinds, setKinds] = useState<AgentKind[]>([]);
  const [now, setNow] = useState(Date.now());
  const [pendingApproval, setPendingApproval] = useState(false);
  const [unreadable, setUnreadable] = useState<string | null>(null);
  const [trust, setTrust] = useState<TrustStatus | null>(null);
  const loadTrust = useCallback(() => {
    api.configTrust().then((s) => { setTrust(s); setPendingApproval(needsApproval(s)); setUnreadable(unreadableMessage(s)); }).catch(() => {});
  }, []);
  const [limit, setLimit] = useState(4);
  // Agent が動いているタスクの数。サーバーの定義（TaskManager.activeCount）の値をそのまま表示する
  const [running, setRunning] = useState(0);
  // 内訳も同じ応答（数と同じ関数・同じ状態）から受け取る。無い古い応答だけ一覧から数える
  const [breakdown, setBreakdown] = useState<ConcurrencyBreakdown | undefined>(undefined);
  // 操作・未捕捉の失敗は通知（右下）へ出す。裏の定期更新の失敗はトーストにせず、左の欄の下に「接続が切れました · 再接続中」を出す
  const [disconnected, setDisconnected] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [sideOpen, setSideOpen] = useState(false);

  const prevStates = useRef(new Map<string, string>());
  const refresh = useCallback(() => {
    Promise.all([api.workspaces(), api.agents(), api.tasks(), api.concurrency().catch(() => undefined)])
      .then(([w, a, t, c]) => {
        if (c) { setRunning(c.running); setLimit(c.limit); setBreakdown(c.breakdown); }
        // 入力待ち・終了に変わったエージェントを OS 通知（Electron）する
        notifyTransitions(agentTransitions(prevStates.current, a));
        prevStates.current = new Map(a.map((x) => [x.id, x.status]));
        setWorkspaces(w); setAgents(a); setTasks(t); setNow(Date.now()); setDisconnected(false); setLoaded(true);
      })
      .catch((e: unknown) => { setDisconnected(true); setLoadError(errorMessage(e)); });
  }, []);

  // 未捕捉の Promise 拒否・error も画面に出す
  useEffect(() => installGlobalErrorHandlers(window, (m) => notify.error(m)), []);

  // 開いた Workspace が一覧に無いときは、すぐ「見つかりません」とせず、取り直しながら 2 秒だけ待つ（作られた直後・一覧の取り損ねを拾う）
  const [missedWs, setMissedWs] = useState<string | null>(null);
  const wsRouteId = route.page === 'workspace' ? route.id : null;
  const wsKnown = wsRouteId !== null && (workspaces.some((w) => w.id === wsRouteId) || tasks.some((t) => t.id === wsRouteId && workspaces.some((w) => w.id === t.workspaceId)));
  useEffect(() => {
    if (wsRouteId === null || !loaded || wsKnown) return;
    refresh();
    const t = setInterval(refresh, 500);
    const done = setTimeout(() => { clearInterval(t); setMissedWs(wsRouteId); }, 2000);
    return () => { clearInterval(t); clearTimeout(done); };
  }, [wsRouteId, loaded, wsKnown, refresh]);
  // 作業場・エージェントの変化は SSE で即時に反映する（定期更新は保険として残す）
  useEvents((e) => {
    // 設定ファイルが変わったら承認状態を取り直し、帯を出す（FR-7）。入力欄の上限・選択肢も次の読み込みで更新する
    if (e.type === 'config-changed') {
      loadTrust();
      void reloadLimit(api, setLimit);
      setApprovalVersion((v) => v + 1);
      return;
    }
    refresh();
  }, token);

  useEffect(() => {
    api.repo().then(setRepo).catch((e: unknown) => { setRepoFailed(true); notify.error(e); });
    api.agentKinds().then(setKinds).catch(() => {});
    api.taskOptions().then((o) => setLimit(o.maxConcurrentTasks)).catch(() => {});
    loadTrust();
    refresh();
    const t = setInterval(refresh, 3000);
    const pop = () => setRoute(parseRoute(location.pathname, location.search));
    addEventListener('popstate', pop);
    return () => { clearInterval(t); removeEventListener('popstate', pop); };
  }, [refresh]);

  // 入力欄へフォーカスを渡す合図（C・左の欄の New task・/tasks/new）
  const [composeSignal, setComposeSignal] = useState(0);
  // 未知のパスはダッシュボードへ戻す。/tasks/new（廃止）はホームの入力欄へ移す
  useEffect(() => {
    if (route.page !== 'dashboard') return;
    if (location.pathname !== '/') history.replaceState(null, '', '/');
    if (route.focusCompose) setComposeSignal((n) => n + 1);
  }, [route]);

  const go = useCallback(async (path: string, search = '') => {
    const w = window as unknown as { __wbHasUnsaved?: () => boolean };
    if (path === '/tasks/new') {
      setQuick((q) => q ?? { prompt: '' });
      return;
    }
    if (w.__wbHasUnsaved?.() && path !== location.pathname && !(await confirmMessage('未保存の変更があります。破棄して離れますか？', { confirmLabel: '破棄して離れる', danger: true }))) return;
    history.pushState(null, '', path + search);
    setRoute(parseRoute(path, search));
  }, []);
  const navigate = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a');
    if (e.defaultPrevented || !a || !a.closest('.app') || e.metaKey || e.ctrlKey || a.origin !== location.origin) return;
    e.preventDefault();
    void go(a.pathname, a.search);
  };

  // リンクのクリックは文書全体で受ける（div に onClick を付けない）
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  useEffect(() => {
    const h = (e: globalThis.MouseEvent) => navigateRef.current(e as unknown as MouseEvent);
    document.addEventListener('click', h);
    return () => document.removeEventListener('click', h);
  }, []);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [approvalVersion, setApprovalVersion] = useState(0);
  const [creating, setCreating] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  // ?compose=1 で開いたときは、最初から浮く入力欄を開く（どの画面でも有効）
  const [quick, setQuick] = useState<ComposeInitial | null>(() => (new URLSearchParams(location.search).get('compose') === '1' ? { prompt: '' } : null));
  const closeQuick = useCallback(() => {
    setQuick(null);
    const q = new URLSearchParams(location.search);
    if (q.get('compose') === '1') {
      q.delete('compose');
      history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : '') + location.hash);
    }
  }, []);

  // Editor の中の ⌘K（Monaco に取られるので、Editor 側から知らせてもらう）
  useEffect(() => {
    const open = () => setPaletteOpen(true);
    window.addEventListener(OPEN_PALETTE_EVENT, open);
    return () => window.removeEventListener(OPEN_PALETTE_EVENT, open);
  }, []);

  // 画面全体のキー: ⌘K・C・J/K・Enter。入力中は 1 文字キーを受けない
  const keyCtx = useRef({ tasks, route, go });
  keyCtx.current = { tasks, route, go };
  const gAt = useRef(0);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return; // 入力欄が自分で処理したキー（⌘↵ の開始など）
      // G のあとに T／S／W（順に押す）。入力中・ダイアログ中は受けない
      const plain = !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;
      if (plain && !isTyping(document.activeElement) && !document.querySelector('[aria-modal="true"]')) {
        const goto = chordTarget(gAt.current, e.key, e.timeStamp);
        gAt.current = e.key.toLowerCase() === 'g' ? e.timeStamp : 0;
        if (goto) { e.preventDefault(); void keyCtx.current.go(goto); return; }
      }
      const a = appKey(e, isTyping(document.activeElement));
      if (!a) return;
      const { tasks: ts, route: r, go: nav } = keyCtx.current;
      if (a === 'help') {
        // Workspace 画面は自分の一覧を持つ。ほかのダイアログが開いている間は開かない
        if (r.page !== 'workspace' && !document.querySelector('[aria-modal="true"]')) { e.preventDefault(); setHelpOpen(true); }
        return;
      }
      if (a === 'create') {
        // 全画面で、URL を変えず浮かせた入力を開く（開いていれば何もしない）
        e.preventDefault();
        setQuick((q) => q ?? { prompt: '' });
        return;
      }
      if (a === 'commandPalette') { e.preventDefault(); setPaletteOpen(true); return; }
      if (a === 'sidebar') { if (sidebarToggles(window.innerWidth)) setSideOpen((o) => !o); return; }
      if (a === 'settings') { e.preventDefault(); void nav('/settings/general'); return; }
      // Workspace 画面は自分のショートカット（shortcutAction）で Terminal を扱う。二重に処理しない
      if (a === 'terminal') { if (r.page !== 'workspace') document.querySelector<HTMLElement>('.xterm-helper-textarea')?.focus(); return; }
      if (a === 'submit') { document.querySelector<HTMLFormElement>('main form')?.requestSubmit(); return; }
      const live = liveTasks(ts);
      const cur = r.page === 'task' ? live.findIndex((t) => t.id === r.id) : -1;
      // ホームの J/K は一覧が受ける。ここはタスク画面の間の移動だけ
      if ((a === 'next' || a === 'prev') && r.page === 'task') {
        const next = live[a === 'next' ? Math.min(live.length - 1, cur + 1) : Math.max(0, cur === -1 ? 0 : cur - 1)];
        if (next) { e.preventDefault(); void nav(taskHref(next.id)); }
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  // 狭い幅で重ねて開いた左の欄: Esc・幕で閉じ、開く前の要素へフォーカスを戻す
  const sideReturn = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!sideOpen) return;
    sideReturn.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) setSideOpen(false); };
    addEventListener('keydown', onEsc);
    return () => { removeEventListener('keydown', onEsc); sideReturn.current?.focus?.(); };
  }, [sideOpen]);

  return (
    <div className={sideOpen ? 'app side-open' : 'app'}>
      {sideOpen && <button type="button" className="side-scrim" tabIndex={-1} aria-label="左の欄を閉じる" onClick={() => setSideOpen(false)} />}
      <CompletionToasts />
      <ConfirmHost />
      {helpOpen && <ShortcutHelp screen={route.page === 'task' || route.page === 'stats' || route.page === 'settings' || route.page === 'workspaces' ? route.page : 'home'} onClose={() => setHelpOpen(false)} />}
      {paletteOpen && (
        <CommandPalette
          tasks={tasks}
          onClose={() => setPaletteOpen(false)}
          pendingApproval={pendingApproval}
          canComplete={typeof (window as unknown as { __wbCompleteEmpty?: unknown }).__wbCompleteEmpty === 'function'}
          hasConflict={!!window.__wbConflict?.has()}
          onPick={(it) => { setPaletteOpen(false); if (it.action?.startsWith('conflict-')) window.__wbConflict?.choose(it.action.slice(9) as 'main' | 'task' | 'both'); else if (it.action === 'complete') (window as unknown as { __wbCompleteEmpty?: () => void }).__wbCompleteEmpty?.(); else if (it.action === 'compose') setQuick({ prompt: it.prompt ?? '' }); else if (it.action === 'settings') void go('/settings/general'); else if (it.action === 'approve') setReviewOpen(true); else if (it.action === 'keys') void go('/settings/keys'); else if (it.action === 'rescan') { api.agentsRescan().then(() => { setApprovalVersion((v) => v + 1); notify.success('Agent を再検出しました'); }).catch((e: unknown) => notify.error(e)); } else if (it.href) void go(it.href); }}
        />
      )}
      <Sidebar tasks={tasks} workspaces={workspaces} repoName={repo?.name} running={running} breakdown={breakdown} limit={limit} onSearch={() => setPaletteOpen(true)} onHelp={() => setHelpOpen(true)} route={route} pendingApproval={pendingApproval} onReviewApproval={() => setReviewOpen(true)} open={sideOpen} disconnected={disconnected} repoLoading={!repo && !repoFailed} countsLoading={!loaded} />
      {quick && (
        <QuickCompose api={api} repoName={repo?.name} initial={quick} running={running} runningTitle={concurrencyTitle(running, limit, breakdown ?? concurrencyBreakdown(tasks))} limit={limit} approvalVersion={approvalVersion} onClose={closeQuick} onStarted={refresh} go={go} />
      )}
      {reviewOpen && (
        <ConfigTrustDialog
          api={api}
          onClose={() => setReviewOpen(false)}
          onApproved={() => { setPendingApproval(false); setApprovalVersion((v) => v + 1); void reloadLimit(api, setLimit); refresh(); }}
        />
      )}
      {creating && (
        <CreateWorkspaceDialog
          api={api}
          onCancel={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false);
            history.pushState(null, '', workspaceHref(id));
            setRoute(parseRoute(workspaceHref(id), ''));
            refresh();
          }}
        />
      )}
      <main className="main">
        {/* 初回の取得が失敗したままのときだけ、原因と再読み込みの案内を出す（以後の切断は左の欄の下の表示のみ） */}
        {!loaded && disconnected && <LoadErrorGuide message={loadError} onReload={() => location.reload()} />}
        {unreadable && <ConfigUnreadableBanner message={unreadable} onReview={() => setReviewOpen(true)} />}
        {showApprovalBand(route, pendingApproval) && <ApprovalBanner hasPrevious={!!trust?.previousContent} onReview={() => setReviewOpen(true)} />}
        {route.page === 'dashboard' && (
          <HomeScreen
            api={api}
            tasks={tasks}
            loading={!loaded && !disconnected}
            now={now}
            repoName={repo?.name}
            running={running}
            breakdown={breakdown}
            limit={limit}
            pendingApproval={pendingApproval}
            hasPrevious={!!trust?.previousContent}
            unapprovedAgents={pendingApproval ? trust?.unapprovedAgents : undefined}
            verifyPending={pendingApproval && trust?.verifyCommandsChanged !== false}
            approvalVersion={approvalVersion}
            focusSignal={composeSignal}
            onReviewApproval={() => setReviewOpen(true)}
            go={go}
            onStarted={refresh}
          />
        )}
        {route.page === 'stats' && <Stats api={api} approvalVersion={approvalVersion} kind={route.kind} days={route.days} onChange={(n) => { const h = statsHref(n); const [p, q] = h.split('?'); void go(p, q ? `?${q}` : ''); }} />}
        {route.page === 'settings' && (
          <SettingsScreen api={api} section={route.section} tasks={tasks} workspaces={workspaces} token={token} go={go} pendingApproval={pendingApproval} hasPrevious={!!trust?.previousContent} onReviewApproval={() => setReviewOpen(true)} />
        )}
        {route.page === 'task' && (
          <TaskView
            key={route.id}
            titleHint={tasks.find((t) => t.id === route.id)?.title}
            api={api}
            id={route.id}
            token={token}
            onLeave={(href) => { history.pushState(null, '', href); const [p, s = ''] = href.split('?'); setRoute(parseRoute(p, s ? `?${s}` : '')); refresh(); }}
            onCompose={(d) => setQuick(d)}
          />
        )}
        {route.page === 'workspaces' && (
          <WorkspacesView workspaces={workspaces} tasks={tasks} now={now} onOpen={(h) => void go(h)} repoName={repo?.name} onAdd={() => setCreating(true)} agentGrid={<Dashboard workspaces={workspaces} agents={agents} kinds={kinds} now={now} embedded />} />
        )}
        {route.page === 'workspace' && (() => {
          // タスク ID（例: demo-02）でも開けるようにし、そのタスクの Workspace を出す
          const byTask = tasks.find((t) => t.id === route.id);
          const ws = workspaces.find((w) => w.id === route.id) ?? (byTask ? workspaces.find((w) => w.id === byTask.workspaceId) : undefined);
          // 取得前は「無い」と決めない（読み込み中に「見つかりません」を出さない）
          if (!ws && !loaded && !disconnected) return <WorkspaceSkeleton />;
          if (!ws && loaded && !disconnected && missedWs !== route.id) return <WorkspaceSkeleton />;
          return ws ? (
            <WorkspaceView
              api={api}
              workspace={ws}
              kinds={kinds}
              unapprovedAgents={pendingApproval ? trust?.unapprovedAgents : undefined}
              token={token}
              initialAgent={route.tab === 'agent' ? route.agent : undefined}
              initialFile={route.file}
              task={byTask && byTask.workspaceId === ws.id ? byTask : (tasks.find((t) => t.workspaceId === ws.id && (t.status === 'active' || t.status === 'conflict')) ?? null)}
              onNavigate={go}
              onDeleted={() => {
                history.pushState(null, '', '/');
                setRoute(parseRoute('/', ''));
                refresh();
              }}
            />
          ) : (
            <NotFoundView />
          );
        })()}
      </main>
    </div>
  );
}

// Mac のアプリでは窓の帯を画面が持つ（左上に本物の窓のボタンが来る分を空け、上の帯で窓を動かせるようにする）
document.documentElement.classList.toggle('mac-app', /Electron/.test(navigator.userAgent) && /Mac/.test(navigator.platform));

initTheme();
createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
