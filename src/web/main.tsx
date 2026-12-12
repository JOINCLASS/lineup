import { lazy, Suspense, useCallback, useRef, useEffect, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { createApi } from './api';
import { Dashboard } from './components/Dashboard';
import { ComparePage } from './components/ComparePage';
import { CompletionToasts } from './components/Toasts';
import { RunNew, RunList, RunDetail, type RunForm } from './components/Runs';
import { CompareBoard } from './components/CompareBoard';
import { switchTarget } from './compareState';
import { runVerifyAndReload } from './compareBoardState';
import { startRun, adoptRun } from './runsState';
import { Header } from './components/Header';
import { CreateWorkspaceDialog } from './components/CreateWorkspaceDialog';
import { Sidebar } from './components/Sidebar';
import { WorkspaceView } from './components/WorkspaceView';
import { ErrorBoundary, LoadErrorGuide } from './components/ErrorBoundary';
import { NotFoundView } from './components/NotFoundView';
import { errorMessage, installGlobalErrorHandlers } from './errors';
import { notify, SUCCESS } from './toastState';
import { useEvents } from './useEvents';
import { initToken } from './token';
import { agentTransitions, notifyTransitions } from './dashboardState';
import { parseRoute, workspaceHref } from './route';
import type { RunCompareData, RunFileDiff, AdoptResult, RunGroup, CompareFile, CompareResult, AgentKind, AgentSession, RepoInfo, Workspace } from './types';

const token = initToken(location, sessionStorage, history);
const api = createApi(undefined, token);

const MonacoDiff = lazy(() => import('./components/MonacoPanes').then((m) => ({ default: m.MonacoDiff })));

function CompareRoute({ workspaces, left, right }: { workspaces: Workspace[]; left?: string; right?: string }) {
  const [result, setResult] = useState<CompareResult | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [file, setFile] = useState<CompareFile | null>(null);
  const [error, setError] = useState('');
  // 最新の要求だけを反映する（古い応答が後から届いても捨てる）
  const seq = useRef(0); // 作業場の組
  const fseq = useRef(0); // ファイル選択
  useEffect(() => {
    const my = ++seq.current;
    fseq.current++;
    setResult(null);
    setSelected(null);
    setFile(null);
    setError('');
    if (left && right)
      api
        .compare(left, right)
        .then((r) => my === seq.current && setResult(r))
        .catch((e: Error) => my === seq.current && setError(e.message));
    return () => {
      seq.current++;
      fseq.current++;
    };
  }, [left, right]);
  const pick = (path: string) => {
    setSelected(path);
    if (!left || !right) return;
    const my = ++fseq.current;
    api
      .compareFile(left, right, path)
      .then((f) => my === fseq.current && setFile(f))
      .catch((e: Error) => my === fseq.current && setError(e.message));
  };
  const choose = (l: string, r: string) => {
    const q = new URLSearchParams();
    if (l) q.set('left', l);
    if (r) q.set('right', r);
    history.pushState(null, '', `/compare${q.size ? `?${q}` : ''}`);
    dispatchEvent(new PopStateEvent('popstate'));
  };
  return (
    <>
      {error && <p className="empty">{error}</p>}
      <Suspense fallback={null}>
        <ComparePage
          workspaces={workspaces}
          left={left}
          right={right}
          result={result}
          file={file}
          selected={selected}
          onSelectWorkspaces={choose}
          onSelectFile={pick}
          Editor={MonacoDiff}
        />
      </Suspense>
    </>
  );
}

const go = (href: string) => {
  history.pushState(null, '', href);
  dispatchEvent(new PopStateEvent('popstate'));
};

function RunNewRoute({ kinds, workspaces, repo }: { kinds: AgentKind[]; workspaces: Workspace[]; repo: RepoInfo | null }) {
  const branches = [...new Set([repo?.branch, ...workspaces.filter((w) => !w.detached).map((w) => w.branch)].filter((b): b is string => !!b))];
  const [form, setForm] = useState<RunForm>({ instruction: '', baseBranch: '', shortName: '', counts: {}, verifyCommand: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const baseBranch = form.baseBranch || branches[0] || '';
  const start = () => {
    setBusy(true);
    setError('');
    startRun(api, { instruction: form.instruction, baseBranch, shortName: form.shortName, counts: form.counts, verifyCommand: form.verifyCommand }, go)
      .then((failures) => failures.length && alert(`一部の起動に失敗しました:\n${failures.join('\n')}`))
      .catch((e: unknown) => setError(errorMessage(e)))
      .finally(() => setBusy(false));
  };
  return <RunNew {...form} baseBranch={baseBranch} kinds={kinds} branches={branches} busy={busy} error={error} onChange={(p) => setForm({ ...form, ...p })} onStart={start} />;
}

function RunListRoute() {
  const [runs, setRuns] = useState<RunGroup[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    api.runs().then(setRuns).catch((e: unknown) => setError(errorMessage(e)));
  }, []);
  return (
    <>
      {error && <LoadErrorGuide message={error} onReload={() => location.reload()} />}
      <RunList runs={runs} />
    </>
  );
}

function RunDetailRoute({ id, refreshKey }: { id: string; refreshKey: number }) {
  const [run, setRun] = useState<RunGroup | null>(null);
  const [cleanup, setCleanup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<AdoptResult | null>(null);
  const load = useCallback(() => api.run(id).then(setRun).catch((e: unknown) => setError(errorMessage(e))), [id]);
  useEffect(() => {
    load();
  }, [load, refreshKey]);
  const adopt = (wid: string) => {
    const msg = cleanup ? '採用して、残りの作業場を削除します。よろしいですか？' : '採用します（残りの作業場は残ります）。よろしいですか？';
    if (!confirm(msg)) return;
    setBusy(true);
    setError('');
    adoptRun(api, id, wid, cleanup)
      .then((r) => {
        setResult(r);
        notify.success(SUCCESS.adopt);
      })
      .then(load)
      .catch((e: unknown) => setError(errorMessage(e)))
      .finally(() => setBusy(false));
  };
  if (!run) return <p className="empty">{error || '読み込み中…'}</p>;
  return <RunDetail run={run} cleanup={cleanup} busy={busy} error={error} result={result} onCleanup={setCleanup} onAdopt={adopt} />;
}

function RunCompareRoute({ id, left, right }: { id: string; left?: string; right?: string }) {
  const [data, setData] = useState<RunCompareData | null>(null);
  const [files, setFiles] = useState<string[]>([]);
  const [file, setFile] = useState<string | undefined>();
  const [diff, setDiff] = useState<RunFileDiff | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const fail = (e: unknown) => setError(errorMessage(e));
  useEffect(() => {
    api.runCompare(id).then(setData).catch(fail);
  }, [id]);
  // URL に left / right が無いときは先頭 2 候補を左右に使う
  const cands = data?.candidates ?? [];
  const a = left ?? cands[0]?.id;
  const b = right ?? cands[1]?.id;
  useEffect(() => {
    let live = true;
    setFiles([]);
    setFile(undefined);
    setDiff(null);
    if (a && b) {
      // エージェントが書いただけの未コミットのファイルも出すため、作業ツリーの変更も合わせる
      Promise.all([api.compare(a, b), api.changes(a), api.changes(b)])
        .then(([r, ca, cb]) => live && setFiles([...new Set([...r.left, ...r.right, ...ca, ...cb].map((c) => c.path))].sort()))
        .catch((e: unknown) => live && fail(e));
    }
    return () => {
      live = false;
    };
  }, [a, b]);
  useEffect(() => {
    let live = true;
    setDiff(null);
    if (a && b && file) api.runFileDiff(id, file, a, b).then((d) => live && setDiff(d)).catch((e: unknown) => live && fail(e));
    return () => {
      live = false;
    };
  }, [id, a, b, file]);
  if (!data) return <p className="empty">{error || '読み込み中…'}</p>;
  return (
    <Suspense fallback={null}>
    <CompareBoard
      Editor={MonacoDiff}
      data={data}
      a={a}
      b={b}
      files={files}
      file={file}
      diff={diff}
      verifying={verifying}
      error={error}
      onPick={(side, v) => switchTarget(go, id, { left: a, right: b }, side === 'a' ? 'left' : 'right', v)}
      onFile={setFile}
      onVerify={(command) => {
        setVerifying(true);
        setError('');
        runVerifyAndReload(api, id, command || undefined).then(setData).catch(fail).finally(() => setVerifying(false));
      }}
      onAdopt={(wid) => {
        if (!confirm(`${cands.find((c) => c.id === wid)?.branch ?? '選んだ候補'} を採用します（残りの作業場は残ります）。よろしいですか？`)) return;
        setError('');
        api.adoptRun(id, wid, false).then(() => notify.success(SUCCESS.adopt)).then(() => api.runCompare(id)).then(setData).catch(fail);
      }}
    />
    </Suspense>
  );
}

function App() {
  const [route, setRoute] = useState(() => parseRoute(location.pathname, location.search));
  const [repo, setRepo] = useState<RepoInfo | null>(null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>(() => (window as unknown as { __WORKSPACES__?: Workspace[] }).__WORKSPACES__ ?? []);
  const [agents, setAgents] = useState<AgentSession[]>([]);
  const [kinds, setKinds] = useState<AgentKind[]>([]);
  const [now, setNow] = useState(Date.now());
  // 操作・未捕捉の失敗は通知（右下・閉じるまで残る）へ出す。定期更新の失敗は成功すれば消える
  const [loadError, setLoadError] = useState('');

  const prevStates = useRef(new Map<string, string>());
  const refresh = useCallback(() => {
    Promise.all([api.workspaces(), api.agents()])
      .then(([w, a]) => {
        // 入力待ち・終了に変わったエージェントを OS 通知（Electron）する
        notifyTransitions(agentTransitions(prevStates.current, a));
        prevStates.current = new Map(a.map((x) => [x.id, x.status]));
        setWorkspaces(w); setAgents(a); setNow(Date.now()); setLoadError('');
      })
      .catch((e: unknown) => setLoadError(errorMessage(e)));
  }, []);

  // 未捕捉の Promise 拒否・error も画面に出す
  useEffect(() => installGlobalErrorHandlers(window, (m) => notify.error(m)), []);
  // 作業場・エージェントの変化は SSE で即時に反映する（定期更新は保険として残す）
  useEvents(() => refresh(), token);

  useEffect(() => {
    api.repo().then(setRepo).catch((e: unknown) => notify.error(e));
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
    if (!a || !a.closest('.layout') || e.metaKey || e.ctrlKey || a.origin !== location.origin) return;
    e.preventDefault();
    const w = window as unknown as { __wbHasUnsaved?: () => boolean };
    if (w.__wbHasUnsaved?.() && a.pathname !== location.pathname && !confirm('未保存の変更があります。破棄して離れますか？')) return;
    history.pushState(null, '', a.pathname + a.search);
    setRoute(parseRoute(a.pathname, a.search));
  };

  // リンクのクリックは文書全体で受ける（div に onClick を付けない）
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  useEffect(() => {
    const h = (e: globalThis.MouseEvent) => navigateRef.current(e as unknown as MouseEvent);
    document.addEventListener('click', h);
    return () => document.removeEventListener('click', h);
  }, []);

  const [creating, setCreating] = useState(false);

  return (
    <div className="layout">
      <Header repo={repo} />
      <CompletionToasts token={token} />
      <Sidebar workspaces={workspaces} onAdd={() => setCreating(true)} route={route} agents={agents} />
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
      <main>
        {loadError && <LoadErrorGuide message={loadError} onReload={() => location.reload()} />}
        {route.page === 'dashboard' && <Dashboard workspaces={workspaces} agents={agents} kinds={kinds} now={now} />}
        {route.page === 'workspaces' && (
          <ul className="ws-list">
            {workspaces.map((w) => (
              <li key={w.id}>
                <a href={workspaceHref(w.id)}>{w.branch}</a>
              </li>
            ))}
          </ul>
        )}
        {route.page === 'workspace' && (() => {
          const ws = workspaces.find((w) => w.id === route.id);
          return ws ? (
            <WorkspaceView
              api={api}
              workspace={ws}
              kinds={kinds}
              token={token}
              initialAgent={route.tab === 'agent' ? route.agent : undefined}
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
        {route.page === 'runNew' && <RunNewRoute kinds={kinds} workspaces={workspaces} repo={repo} />}
        {route.page === 'runs' && <RunListRoute />}
        {route.page === 'run' && <RunDetailRoute id={route.id} refreshKey={now} />}
        {route.page === 'runCompare' && <RunCompareRoute id={route.id} left={route.left} right={route.right} />}
        {route.page === 'compare' && <CompareRoute workspaces={workspaces} left={route.left} right={route.right} />}
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
