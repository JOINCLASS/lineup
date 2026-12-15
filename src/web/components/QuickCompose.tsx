import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { createApi } from '../api';
import { agentChoices, inferKind, pickAgent, startTask, type ComposeInitial, type Draft } from '../composeState';
import type { TaskOptions } from '../taskNewState';
import { notify } from '../toastState';
import type { AgentDetection } from '../types';
import type { StatsRow } from '../statsViewState';
import { Composer, type ComposeMenu, type ComposerProps } from './Composer';
import { Kbd } from './Kbd';
import { FOCUSABLE, listKey, modalKey } from '../modalState';

type Api = ReturnType<typeof createApi>;

/** 浮かせた入力の見た目（どの画面でも同じ。Composer を 1 枚の箱に入れる） */
export function QuickComposeView({ composerProps, onClose }: { composerProps: ComposerProps | null; onClose: () => void }) {
  return (
    <div className="overlay-layer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="quick-compose" role="dialog" aria-modal="true" aria-label="新しいタスク">
        <div className="quick-head">
          <span className="ttl">New task</span>
          <span className="kbds"><Kbd>Esc</Kbd></span>
        </div>
        {composerProps ? <Composer {...composerProps} /> : <p className="empty">使える Agent がありません。Settings › Agents で設定してください</p>}
      </div>
    </div>
  );
}

/** どの画面からでも開ける浮かせた入力。始めても画面は移らない（⌘⇧↵ のときだけタスク画面へ） */
export function QuickCompose({ api, initial, running, limit, approvalVersion = 0, onClose, onStarted, go }: {
  api: Api;
  initial: ComposeInitial;
  running: number;
  limit: number;
  approvalVersion?: number;
  onClose: () => void;
  onStarted: () => void;
  go: (path: string) => void | Promise<void>;
}) {
  const [options, setOptions] = useState<TaskOptions | null>(null);
  const [detections, setDetections] = useState<AgentDetection[] | null>(null);
  const [branches, setBranches] = useState<{ list: string[]; current?: string }>({ list: [] });
  const [prompt, setPrompt] = useState(initial.prompt);
  const [pinnedKind, setPinnedKind] = useState<string | null>(initial.kind ?? null);
  const [pinnedAgent, setPinnedAgent] = useState<{ agentKind: string; model: string } | null>(null);
  const [stats, setStats] = useState<StatsRow[]>([]);
  const [rec, setRec] = useState<{ agentKind: string; model: string } | null>(null);
  const [baseBranch, setBaseBranch] = useState<string | null>(initial.baseBranch ?? null);
  const [verify, setVerify] = useState<string | null>(null);
  const [openMenu, setOpenMenu] = useState<ComposeMenu | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const textarea = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    Promise.all([api.taskOptions(), api.agentsStatus(), api.branches()])
      .then(([o, d, b]) => { setOptions(o); setDetections(d.agents); setBranches({ list: b.branches, current: b.current }); })
      .catch((e: unknown) => notify.error(e));
  }, [api, approvalVersion]);

  const kind = pinnedKind ?? inferKind(prompt) ?? options?.taskKinds[0] ?? '';
  useEffect(() => {
    if (!kind) return;
    api.statsModels(kind).then(setStats).catch(() => setStats([]));
    api.statsRecommend(kind).then((r) => setRec(r.recommendation ? { agentKind: r.recommendation.agentKind, model: r.recommendation.model } : null)).catch(() => setRec(null));
  }, [api, kind]);
  const choices = useMemo(() => (options && detections ? agentChoices({ options, detections, stats, recommended: rec }) : null), [options, detections, stats, rec]);
  const agent = choices && pickAgent(choices, pinnedAgent);
  const defaultBranch = branches.list.includes('main') ? 'main' : branches.list[0] ?? '';
  const branch = baseBranch ?? (branches.current && !branches.current.startsWith('task/') ? branches.current : defaultBranch);
  const draft: Draft = { prompt, kind, agentKind: agent?.agentKind ?? '', model: agent?.model ?? '', baseBranch: branch, verifyCommand: verify ?? options?.verifyCommands[0] ?? '' };

  const ready = !!choices && choices.usable.length > 0;
  useEffect(() => { if (ready) { const t = textarea.current; t?.focus(); t?.setSelectionRange(t.value.length, t.value.length); } }, [ready]);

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

  const props: ComposerProps | null = choices && options && ready ? {
    draft, kindInferred: pinnedKind === null, choices, kinds: options.taskKinds, branches: branches.list, verifyCommands: options.verifyCommands,
    busy, running, limit, openMenu, error, textareaRef: textarea,
    onChange: (p, by) => {
      if (p.prompt !== undefined) setPrompt(p.prompt);
      if (p.kind !== undefined && by) setPinnedKind(p.kind);
      if (p.agentKind !== undefined && p.model !== undefined && by) setPinnedAgent({ agentKind: p.agentKind, model: p.model });
      if (p.baseBranch !== undefined) setBaseBranch(p.baseBranch);
      if (p.verifyCommand !== undefined) setVerify(p.verifyCommand);
    },
    onMenu: setOpenMenu,
    onStart: (open) => void start(open),
  } : null;
  return <QuickComposeView composerProps={props} onClose={onClose} />;
}
