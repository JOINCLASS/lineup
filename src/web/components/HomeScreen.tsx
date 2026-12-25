import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { createApi } from '../api';
import { agentDisplayName } from '../../shared/agentNames';
import { agentChoices, inferKind, pickAgent, startTask, type Draft, type RecentLimits } from '../composeState';
import { errorMessage } from '../errors';
import { appKey, isTyping } from '../appKeys';
import { filterTasks, groupTasks, homeKey, taskHref, type HomeFilter, type TaskRow } from '../taskListState';
import type { TaskOptions } from '../taskNewState';
import type { StatsRow } from '../statsViewState';
import { notify } from '../toastState';
import type { AgentDetection } from '../types';
import { cachedRecommendation, loadRecommendation, type KindRecommendation } from '../recommendState';
import { cachedComposeBase, loadComposeBase } from '../composeCache';
import { Composer, type ComposeMenu } from './Composer';
import { FirstRun } from './FirstRun';
import { HomeView } from './Home';

type Api = ReturnType<typeof createApi>;

const draftKey = (repo: string) => `lineup.draft.${repo}`;

/** ホーム: 常設の入力欄1つと状態別の一覧。始めても画面は移らない（⌘⇧↵ のときだけ移る） */
const EMPTY_STATS: StatsRow[] = [];

import { concurrencyTitle, type ConcurrencyBreakdown } from '../../shared/concurrency';
import { concurrencyBreakdown } from '../sidebarState';

export function HomeScreen({ api, tasks, loading = false, now, repoName = 'repository', running, breakdown, limit, pendingApproval, hasPrevious, unapprovedAgents, verifyPending, approvalVersion = 0, focusSignal, onReviewApproval, go, onStarted }: {
  /** サーバーが数と同じ関数で作った内訳 */
  breakdown?: ConcurrencyBreakdown;
  api: Api;
  tasks: TaskRow[];
  now: number;
  repoName?: string;
  running: number;
  limit: number;
  pendingApproval: boolean;
  hasPrevious?: boolean;
  /** 承認待ちで開始を断られる Agent の id（モデルの一覧に印を付ける） */
  unapprovedAgents?: string[];
  /** 検証コマンドが承認待ち（変わっていなければ、承認済みの検証が動く） */
  verifyPending?: boolean;
  /** 承認が済んだら増える。選択肢を取り直す */
  approvalVersion?: number;
  /** 増えたら入力欄へフォーカスする（C・/tasks/new・左の欄の New task） */
  focusSignal: number;
  /** 初回の取得前（行を骨組みにする） */
  loading?: boolean;
  onReviewApproval: () => void;
  go: (path: string) => void | Promise<void>;
  onStarted: () => void;
}) {
  const [options, setOptions] = useState<TaskOptions | null>(() => cachedComposeBase()?.options ?? null);
  const [detections, setDetections] = useState<AgentDetection[] | null>(() => cachedComposeBase()?.detections ?? null);
  const [searched, setSearched] = useState<string[] | undefined>(() => cachedComposeBase()?.searched);
  const [recentLimits, setRecentLimits] = useState<RecentLimits | undefined>(() => cachedComposeBase()?.recentLimits);
  const [branches, setBranches] = useState<{ list: string[]; current?: string }>(() => cachedComposeBase()?.branches ?? { list: [] });
  const [fetched, setFetched] = useState<(KindRecommendation & { kind: string }) | null>(null);
  const [prompt, setPrompt] = useState(() => { try { return localStorage.getItem(draftKey(repoName)) ?? ''; } catch { return ''; } });
  const [pinnedKind, setPinnedKind] = useState<string | null>(null);
  const [pinnedAgent, setPinnedAgent] = useState<{ agentKind: string; model: string } | null>(null);
  const [baseBranch, setBaseBranch] = useState<string | null>(null);
  const [verify, setVerify] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<ComposeMenu | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [newIds, setNewIds] = useState<string[]>([]);
  const [filter, setFilter] = useState<HomeFilter>({ state: 'all' });
  const [showSearch, setShowSearch] = useState(false);
  const [selectedId, setSelectedId] = useState<string>();
  const [collapsed, setCollapsed] = useState<string[]>(['discarded']);
  const [rescanning, setRescanning] = useState(false);
  const textarea = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    loadComposeBase(api)
      .then((b) => { setOptions(b.options); setDetections(b.detections); setSearched(b.searched); setRecentLimits(b.recentLimits); setBranches(b.branches); })
      .catch((e: unknown) => notify.error(e));
  }, [api, approvalVersion]);

  const kind = pinnedKind ?? inferKind(prompt) ?? options?.taskKinds[0] ?? '';
  useEffect(() => {
    if (!kind) return;
    let live = true;
    void loadRecommendation(api, kind).then((r) => { if (live) setFetched({ kind, ...r }); });
    return () => { live = false; };
  }, [api, kind, approvalVersion]);
  const recFor = (fetched?.kind === kind ? fetched : undefined) ?? cachedRecommendation(kind) ?? fetched ?? undefined;
  const stats = recFor?.stats ?? EMPTY_STATS;
  const rec = recFor?.rec ?? null;

  useEffect(() => { try { if (prompt) localStorage.setItem(draftKey(repoName), prompt); else localStorage.removeItem(draftKey(repoName)); } catch { /* 保存できなくても書ける */ } }, [prompt, repoName]);

  const choices = useMemo(() => (options && detections ? agentChoices({ options, detections, stats, recommended: rec }) : null), [options, detections, stats, rec]);
  // 承認待ちの Agent は既定にも選択にもしない（一覧には無効の行として出る）
  const agent = choices && pickAgent({ usable: choices.usable.filter((c) => !unapprovedAgents?.includes(c.agentKind)) }, pinnedAgent);
  const defaultBranch = branches.list.includes('main') ? 'main' : branches.list[0] ?? '';
  const branch = baseBranch ?? (branches.current && !branches.current.startsWith('task/') ? branches.current : defaultBranch);
  const draft: Draft = { prompt, kind, agentKind: agent?.agentKind ?? '', model: agent?.model ?? '', baseBranch: branch, verifyCommand: verify ?? options?.verifyCommands[0] ?? '' };

  // フォーカスの指示（C・/tasks/new）。入力欄が出てから渡す
  const ready = !!choices && choices.usable.length > 0;
  useEffect(() => { if (focusSignal > 0) textarea.current?.focus(); }, [focusSignal]);

  const start = useCallback(async (open: boolean) => {
    if (!choices || !prompt.trim()) return;
    const usable = choices.usable.some((c) => c.agentKind === draft.agentKind && c.model === draft.model) && !unapprovedAgents?.includes(draft.agentKind);
    if (!usable) { setOpenMenu('agent'); return; }
    setBusy(true); setError('');
    const r = await startTask(api, draft, open);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setPrompt(''); setPinnedKind(null);
    setNewIds((ids) => [...ids, r.id]);
    notify.success('開始しました');
    onStarted();
    if (r.navigate) void go(r.href);
  }, [api, choices, draft, prompt, go, onStarted, unapprovedAgents]);

  const onChange = (p: Partial<Draft>, by?: 'user') => {
    if (p.prompt !== undefined) setPrompt(p.prompt);
    if (p.kind !== undefined && by) setPinnedKind(p.kind);
    if (p.agentKind !== undefined && p.model !== undefined && by) setPinnedAgent({ agentKind: p.agentKind, model: p.model });
    if (p.baseBranch !== undefined) setBaseBranch(p.baseBranch);
    if (p.verifyCommand !== undefined) setVerify(p.verifyCommand);
  };

  const visible = useMemo(() => groupTasks(filterTasks(tasks, filter)).filter((g) => !collapsed.includes(g.state)).flatMap((g) => g.items), [tasks, filter, collapsed]);
  const keyCtx = useRef({ visible, selectedId, go });
  keyCtx.current = { visible, selectedId, go };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (appKey(e, false) === 'create') return; // C・⌘K は画面全体が浮く入力欄で受ける
      const a = homeKey(e, isTyping(document.activeElement));
      if (!a) return;
      const { visible: v, selectedId: sel } = keyCtx.current;
      if (a === 'compose') { e.preventDefault(); textarea.current?.focus(); return; }
      if (a === 'filter') { e.preventDefault(); setShowSearch(true); return; }
      if (a === 'open') {
        // リンクやボタンにフォーカスがあるときは、その要素の Enter を優先する
        if (document.activeElement && document.activeElement !== document.body) return;
        if (sel) { e.preventDefault(); void keyCtx.current.go(taskHref(sel)); }
        return;
      }
      const i = v.findIndex((t) => t.id === sel);
      const next = v[a === 'next' ? Math.min(v.length - 1, i + 1) : Math.max(0, i === -1 ? 0 : i - 1)];
      if (next) { e.preventDefault(); setSelectedId(next.id); const el = document.querySelector<HTMLElement>(`[data-id="${CSS.escape(next.id)}"]`); if (document.activeElement?.classList.contains('row')) el?.focus(); el?.scrollIntoView({ block: 'nearest' }); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const labels = useMemo(() => new Map([...(options?.kinds ?? []).map((k): [string, string] => [k.id, k.label]), ...(detections ?? []).map((d): [string, string] => [d.id, d.label])]), [options, detections]);
  const agentLabel = (k: string) => labels.get(k) ?? agentDisplayName(k);
  const rescan = async () => {
    setRescanning(true);
    try { const r = await api.agentsRescan(); setDetections(r.agents); setSearched(r.searched); } catch (e) { notify.error(errorMessage(e)); }
    setRescanning(false);
  };
  const copy = (c: string) => { void navigator.clipboard?.writeText(c).then(() => notify.success('コピーしました'), () => notify.error('コピーできませんでした')); };

  const noAgent = !!choices && choices.usable.length === 0;
  return (
    <HomeView
      tasks={tasks}
      loading={loading}
      now={now}
      agentLabel={agentLabel}
      pendingApproval={pendingApproval}
      hasPrevious={hasPrevious}
      onReviewApproval={onReviewApproval}
      filter={filter}
      onFilter={(f) => { setFilter(f); if (f.text === undefined) setShowSearch(false); else setShowSearch(true); }}
      showSearch={showSearch}
      agentKinds={[...new Set(tasks.map((t) => t.agentKind))]}
      taskKinds={options?.taskKinds}
      newIds={newIds}
      selectedId={selectedId}
      collapsed={collapsed}
      onToggleGroup={(s) => setCollapsed((c) => (c.includes(s) ? c.filter((x) => x !== s) : [...c, s]))}
      firstRun={noAgent ? <FirstRun agents={detections ?? []} searched={searched} busy={rescanning} onRescan={rescan} onCopy={copy} onRun={(a) => void go(`/settings/agents#${a.id}`)} /> : undefined}
      composer={
        !noAgent ? (
          <Composer
            draft={draft}
            kindInferred={pinnedKind === null}
            choices={choices ?? { usable: [], unusable: [] }}
            kinds={options?.taskKinds ?? []}
            branches={branches.list}
            verifyCommands={options?.verifyCommands ?? []}
            recentLimits={recentLimits}
            loading={!choices || !options || !recFor}
            busy={busy}
            running={running}
            runningTitle={concurrencyTitle(running, limit, breakdown ?? concurrencyBreakdown(tasks))}
            limit={limit}
            openMenu={openMenu}
            onEscape={() => {
              // 入力欄を離れ、選択中（なければ先頭）の行へフォーカスを移す。続く J K は一覧が受ける
              const rows = Array.from(document.querySelectorAll<HTMLElement>('.row[data-id]'));
              const row = rows.find((r) => r.dataset.id === keyCtx.current.selectedId) ?? rows[0];
              if (row) row.focus(); else textarea.current?.blur();
            }}
            error={error}
            approvalPending={verifyPending ?? pendingApproval}
            unapprovedAgents={unapprovedAgents}
            onReviewApproval={onReviewApproval}
            textareaRef={textarea}
            onChange={onChange}
            onMenu={setOpenMenu}
            onStart={(open) => void start(open)}
          />
        ) : null
      }
    />
  );
}
