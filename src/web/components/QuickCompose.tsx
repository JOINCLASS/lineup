import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { createApi } from '../api';
import { agentChoices, inferKind, pickAgent, startTask, type ComposeInitial, type Draft, type RecentLimits } from '../composeState';
import type { TaskOptions } from '../taskNewState';
import { notify } from '../toastState';
import type { AgentDetection } from '../types';
import type { StatsRow } from '../statsViewState';
import { cachedRecommendation, loadRecommendation, type KindRecommendation } from '../recommendState';
import { cachedComposeBase, loadComposeBase } from '../composeCache';
import { Composer, type ComposeMenu, type ComposerProps } from './Composer';
import { KeyCaps } from './KeyCaps';
import { GitBranch } from 'lucide-react';
import { FOCUSABLE, listKey, modalKey } from '../modalState';
import { useRestoreFocus } from '../useRestoreFocus';

type Api = ReturnType<typeof createApi>;

/** 浮かせた入力の見た目（どの画面でも同じ。Composer を 1 枚の箱に入れる） */
export function QuickComposeView({ composerProps, onClose, repoName }: { composerProps: ComposerProps | null; onClose: () => void; repoName?: string }) {
  return (
    <div className="overlay-layer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="quick-compose" role="dialog" aria-modal="true" aria-label="新しいタスク">
        <div className="quick-head">
          <span className="ttl">New task</span>
          {repoName && <span className="repo" title={repoName}><GitBranch className="icon-sm" aria-hidden="true" />{repoName}</span>}
        </div>
        {composerProps ? <Composer {...composerProps} /> : <p className="empty">使える Agent がありません。Settings › Agents で設定してください</p>}
        <div className="quick-foot">
          <span><KeyCaps keys={['⌘⇧↵']} />開始してタスクを開く</span>
          <span><KeyCaps keys={['Esc']} />閉じる</span>
        </div>
      </div>
    </div>
  );
}

const NO_CHOICES: ComposerProps['choices'] = { usable: [], unusable: [] };
const EMPTY_STATS: StatsRow[] = [];

/** どの画面からでも開ける浮かせた入力。始めても画面は移らない（⌘⇧↵ のときだけタスク画面へ） */
export function QuickCompose({ api, initial, running, runningTitle, limit, approvalVersion = 0, repoName, onClose, onStarted, go }: {
  api: Api;
  repoName?: string;
  initial: ComposeInitial;
  running: number;
  runningTitle?: string;
  limit: number;
  approvalVersion?: number;
  onClose: () => void;
  onStarted: () => void;
  go: (path: string) => void | Promise<void>;
}) {
  useRestoreFocus();
  const [options, setOptions] = useState<TaskOptions | null>(() => cachedComposeBase()?.options ?? null);
  const [detections, setDetections] = useState<AgentDetection[] | null>(() => cachedComposeBase()?.detections ?? null);
  const [recentLimits, setRecentLimits] = useState<RecentLimits | undefined>(() => cachedComposeBase()?.recentLimits);
  const [branches, setBranches] = useState<{ list: string[]; current?: string }>(() => cachedComposeBase()?.branches ?? { list: [] });
  const [prompt, setPrompt] = useState(initial.prompt);
  const [pinnedKind, setPinnedKind] = useState<string | null>(initial.kind ?? null);
  const [pinnedAgent, setPinnedAgent] = useState<{ agentKind: string; model: string } | null>(null);
  const [fetched, setFetched] = useState<(KindRecommendation & { kind: string }) | null>(null);
  const [baseBranch, setBaseBranch] = useState<string | null>(initial.baseBranch ?? null);
  const [verify, setVerify] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<ComposeMenu | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const textarea = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    loadComposeBase(api)
      .then((b) => { setOptions(b.options); setDetections(b.detections); setRecentLimits(b.recentLimits); setBranches(b.branches); })
      .catch((e: unknown) => notify.error(e));
  }, [api, approvalVersion]);

  const kind = pinnedKind ?? inferKind(prompt) ?? options?.taskKinds[0] ?? '';
  useEffect(() => {
    if (!kind) return;
    let live = true;
    void loadRecommendation(api, kind).then((r) => { if (live) setFetched({ kind, ...r }); });
    return () => { live = false; };
  }, [api, kind, approvalVersion]);
  // 今の種類の推奨（取り直し中は前に取った値。初めての種類は直前の種類の値のまま、差し替わるまで待つ）
  const recFor = (fetched?.kind === kind ? fetched : undefined) ?? cachedRecommendation(kind) ?? fetched ?? undefined;
  const stats = recFor?.stats ?? EMPTY_STATS;
  const rec = recFor?.rec ?? null;
  const choices = useMemo(() => (options && detections ? agentChoices({ options, detections, stats, recommended: rec }) : null), [options, detections, stats, rec]);
  const agent = choices && pickAgent(choices, pinnedAgent);
  const defaultBranch = branches.list.includes('main') ? 'main' : branches.list[0] ?? '';
  const branch = baseBranch ?? (branches.current && !branches.current.startsWith('task/') ? branches.current : defaultBranch);
  const draft: Draft = { prompt, kind, agentKind: agent?.agentKind ?? '', model: agent?.model ?? '', baseBranch: branch, verifyCommand: verify ?? options?.verifyCommands[0] ?? '' };

  const loaded = !!choices && !!options && !!recFor;
  const noAgent = loaded && choices.usable.length === 0;
  // 入力欄は読み込みを待たずに出し、開いた瞬間から書けるようにする
  useEffect(() => { const t = textarea.current; t?.focus(); t?.setSelectionRange(t.value.length, t.value.length); }, []);

  const start = useCallback(async (open: boolean) => {
    if (!choices || !prompt.trim()) return;
    if (!choices.usable.some((c) => c.agentKind === draft.agentKind && c.model === draft.model)) { setOpenMenu('agent'); return; }
    setBusy(true); setError('');
    const r = await startTask(api, draft, open);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    notify.success('開始しました');
    onStarted();
    onClose();
    if (r.navigate) void go(r.href);
  }, [api, choices, draft, prompt, go, onStarted, onClose]);

  // Esc で閉じる（IME 変換中は閉じない。選択の箱が開いているときは Composer が先に閉じる）
  // ↑↓ は開いた選択の箱の中で選択を動かし、Tab は浮く入力欄の中で巡回する
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const root = document.querySelector<HTMLElement>('.quick-compose');
      const options = Array.from(root?.querySelectorAll<HTMLElement>('[role="listbox"] [role="option"]:not([aria-disabled="true"])') ?? []);
      const cur = options.indexOf(document.activeElement as HTMLElement);
      const move = listKey(e, options.length, cur);
      if (move !== null) { e.preventDefault(); options[move]?.focus(); return; }
      const items = Array.from(root?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
      const r = modalKey(e, items.length, items.indexOf(document.activeElement as HTMLElement));
      if (!r) return;
      if (r.type === 'close') onClose();
      else { e.preventDefault(); if (r.type === 'focus') items[r.index]?.focus(); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onClose]);

  const props: ComposerProps | null = noAgent ? null : {
    draft, kindInferred: pinnedKind === null, choices: choices ?? NO_CHOICES, kinds: options?.taskKinds ?? [], branches: branches.list, verifyCommands: options?.verifyCommands ?? [],
    busy, running, runningTitle, limit, recentLimits, openMenu, error, textareaRef: textarea, loading: !loaded,
    onChange: (p, by) => {
      if (p.prompt !== undefined) setPrompt(p.prompt);
      if (p.kind !== undefined && by) setPinnedKind(p.kind);
      if (p.agentKind !== undefined && p.model !== undefined && by) setPinnedAgent({ agentKind: p.agentKind, model: p.model });
      if (p.baseBranch !== undefined) setBaseBranch(p.baseBranch);
      if (p.verifyCommand !== undefined) setVerify(p.verifyCommand);
    },
    onMenu: setOpenMenu,
    onStart: (open) => void start(open),
  };
  return <QuickComposeView composerProps={props} onClose={onClose} repoName={repoName} />;
}
