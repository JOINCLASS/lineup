import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { createApi } from '../api';
import { copyCommand, runInNewTerminal } from '../agentsState';
import { errorMessage } from '../errors';
import { wsUrl } from '../terminalBinding';
import { terminalPath } from '../terminalState';
import { notify } from '../toastState';
import type { AgentDetection, Workspace } from '../types';
import type { TaskRow } from '../taskListState';
import type { TaskOptions } from '../taskNewState';
import { AgentsView } from './AgentsView';

type Api = ReturnType<typeof createApi>;

const rel = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60000));
  return m < 1 ? 'たった今' : m < 60 ? `${m}分前` : `${Math.round(m / 60)}時間前`;
};

/** /settings/agents。検出結果を読み、再検出・コピー・Terminal で実行をつなぐ */
export function AgentsScreen({ api, tasks, workspaces, token, go, onDetected, nav }: {
  /** Settings の左の区分 */
  nav?: ReactNode;
  /** 検出し直すたびに結果を知らせる（左の区分の数の丸用） */
  onDetected?: (agents: AgentDetection[]) => void;
  api: Api;
  tasks: TaskRow[];
  workspaces: Workspace[];
  token?: string;
  go: (path: string) => void | Promise<void>;
}) {
  const [agents, setAgents] = useState<AgentDetection[]>([]);
  const [opts, setOpts] = useState<TaskOptions | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);

  useEffect(() => {
    api.agentsStatus().then((r) => { setAgents(r.agents); setAt(Date.now()); onDetected?.(r.agents); }, (e) => notify.error(errorMessage(e)))
      .then(() => api.taskOptions()).then(setOpts, () => { /* モデル一覧が無くても状態は出す */ });
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, [api]);

  // URL の #codex など、指定の Agent へスクロールする
  useEffect(() => {
    if (agents.length && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView?.({ block: 'nearest' });
  }, [agents]);

  const rescan = useCallback(async () => {
    setBusy(true);
    try {
      const r = await api.agentsRescan();
      setAgents(r.agents);
      onDetected?.(r.agents);
      setAt(Date.now());
      setOpts(await api.taskOptions().catch(() => null));
    } catch (e) {
      notify.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }, [api]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of tasks) c[t.agentKind] = (c[t.agentKind] ?? 0) + 1;
    return c;
  }, [tasks]);

  const copy = (command: string) =>
    copyCommand(navigator.clipboard, command).then(() => notify.success('コピーしました'), () => notify.error('コピーできませんでした'));

  const run = async (command: string) => {
    const ws = workspaces[0];
    if (!ws) { notify.error('Terminal を開く Workspace がありません。先に Workspace を作ってください'); return; }
    try {
      await runInNewTerminal(
        { api, openSocket: (wid, tid) => new WebSocket(wsUrl(location, terminalPath(wid, tid), token)) as unknown as ReturnType<Parameters<typeof runInNewTerminal>[0]['openSocket']> },
        ws.id,
        command,
      );
      void go(`/workspaces/${encodeURIComponent(ws.id)}`);
    } catch (e) {
      notify.error(errorMessage(e));
    }
  };

  return (
    <AgentsView
      agents={agents}
      models={opts?.models}
      hiddenModels={opts?.hiddenModels}
      counts={counts}
      nav={nav}
      checked={at ? { rel: rel(Date.now() - at), title: new Date(at).toLocaleString('ja-JP') } : undefined}
      busy={busy}
      onRescan={() => void rescan()}
      onCopy={(c) => void copy(c)}
      onRun={(c) => void run(c)}
    />
  );
}
