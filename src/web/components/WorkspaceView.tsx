import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type { createApi } from '../api';
import { isTyping } from '../appKeys';
import { humanizeGitOutput } from '../gitOutput';
import { notify, SUCCESS, MERGE_COMMIT_NOTICE } from '../toastState';
import { confirmMessage } from '../confirmState';
import { baseDiffRequest, DIFF_PREFIX, openDiffTab, closeTabChoice, editTab, hasUnsaved, isSaveKey, loadTab, openTab, isDirty, overwriteTab, refreshTabs, saveTab, syncSaved, takeDisk, type Tab } from '../editorState';
import { useEvents } from '../useEvents';
import { ConflictDialog } from './ConflictDialog';
import type { AgentKind, AgentSession, Capabilities, Change, TerminalInfo, TreeEntry, Workspace } from '../types';
import { AgentTabs } from './AgentTabs';
import { TerminalTabs } from './TerminalTabs';
import { deleteWorkspaceSafely, ensureTerminals, terminalPath } from '../terminalState';
import { LaunchDialog } from './LaunchDialog';
import type { ModelOption } from '../taskNewState';
import { XTerm } from './XTerm';
import { GitPanel } from './GitPanel';
import { conflictMergeReason } from '../../shared/mergeability';
import { guideFromRefusal, type ConflictGuideFile } from '../conflictGuide';
import { completeTask, mergeAsksConfirm, mergeGate, STOP_AGENT_MESSAGE } from '../taskViewState';
import { confirmAndRun, draftMessage, ownChangedFiles, loadCommitDraft, saveCommitDraft, latestOnly, mergeModeChoices, runCommit, runMerge, toggleStage, type MergeMode, type VerifyState } from '../gitPanelState';
import { HunkPanel } from './HunkPanel';
import { applyHunkAndReload, loadHunks } from '../hunkState';
import type { DiffFile } from '../hunkDiff';
import { SplitEditor, type Side } from './SplitEditor';
import { FileTree } from './FileTree';
import { SearchPanel } from './SearchPanel';
import { FilePalette } from './FilePalette';
import type { SearchResponse } from '../searchState';
import { allKeys, buildTargets, toggleKey, type ReplaceFileResult, type ReplacePreview } from '../replaceState';
import { ShortcutHelp } from './ShortcutHelp';
import { WorkspaceBar } from './WorkspaceBar';
import { DEFAULT_PANES, dragPane, loadPanes, savePanes, shortcutAction, type PaneKey, type Panes } from '../paneState';
import { applyDelete, applyRename, createFileAt, deleteFileAt, deleteFolderAt, renameFileAt } from '../fileTreeOps';

/** 木の行の右端の丸（変更 黄・新規 緑・競合 紫。設計 7.7） */
const treeMarks = (changes: Change[]): Record<string, 'm' | 'a' | 'x'> =>
  Object.fromEntries(changes.filter((c) => !c.status.startsWith('D')).map((c) => [c.path, c.status.startsWith('U') ? 'x' : c.status.startsWith('?') || c.status.startsWith('A') ? 'a' : 'm']));

const CodeEditor = lazy(() => import('./MonacoPanes').then((m) => ({ default: m.CodeEditor })));
const MarkdownView = lazy(() => import('./MarkdownView').then((m) => ({ default: m.MarkdownView })));
const MonacoDiff = lazy(() => import('./MonacoPanes').then((m) => ({ default: m.MonacoDiff })));

type Api = ReturnType<typeof createApi>;

export function WorkspaceView({ api, workspace, onDeleted, onNavigate, kinds = [], unapprovedAgents, token, initialAgent, initialFile, task }: {
  api: Api;
  workspace: Workspace;
  onDeleted: () => void;
  /** 画面遷移（App の go）。未保存の確認を通す */
  onNavigate?: (path: string) => void | Promise<void>;
  kinds?: AgentKind[];
  /** 承認待ちで開始を断られる Agent の id（起動ダイアログで無効にする） */
  unapprovedAgents?: string[];
  token?: string;
  initialAgent?: string;
  /** タスク画面のファイルリンクから来たとき、最初に開くファイル */
  initialFile?: string;
  /** この Workspace のタスク（上部にタスクへ戻るリンクを出す） */
  task?: { id: string; title: string; state?: string; status?: string; changes?: { files: number } } | null;
}) {
  const id = workspace.id;
  const [entries, setEntries] = useState<Record<string, TreeEntry[]>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['']));
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [split, setSplit] = useState(false);
  const [focus, setFocus] = useState<Side>('left');
  const [rightTabs, setRightTabs] = useState<Tab[]>([]);
  const [rightActive, setRightActive] = useState<string | null>(null);
  const [changes, setChanges] = useState<Change[]>([]);
  // 最初の変更一覧が届くまでは「変更はありません」を出さない（骨組みを出し Merge を無効にする）
  const [changesLoaded, setChangesLoaded] = useState(false);
  const [treeLoaded, setTreeLoaded] = useState(false);
  // Terminal の一覧が届くまでは「Terminal がありません」を出さない
  const [terminalsLoaded, setTerminalsLoaded] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [hunks, setHunks] = useState<{ unstaged: DiffFile[]; staged: DiffFile[] }>({ unstaged: [], staged: [] });
  const [hunkError, setHunkError] = useState('');
  const [agents, setAgents] = useState<AgentSession[]>([]);
  const [termTab, setTermTab] = useState<string | null>(initialAgent ?? null);
  const [launching, setLaunching] = useState(false);
  const [closedAgents, setClosedAgents] = useState<Set<string>>(new Set());
  const [terminals, setTerminals] = useState<TerminalInfo[]>([]);
  const [termId, setTermId] = useState<string | null>(null);

  const [commitMsg, setCommitMsg] = useState('');
  const [mergeMode, setMergeMode] = useState<MergeMode>('merge');
  const [conflicts, setConflicts] = useState<string[]>([]);
  const [searchQ, setSearchQ] = useState('');
  const [searchCase, setSearchCase] = useState(false);
  const [searchRes, setSearchRes] = useState<SearchResponse | null>(null);
  const [searchErr, setSearchErr] = useState('');
  const [replaceTo, setReplaceTo] = useState('');
  const replInput = useRef<{ q: string; to: string; cs: boolean } | null>(null);
  const [replPreview, setReplPreview] = useState<ReplacePreview | null>(null);
  const [replSel, setReplSel] = useState<Set<string>>(new Set());
  const [replResults, setReplResults] = useState<ReplaceFileResult[] | null>(null);
  const [palette, setPalette] = useState<{ files: string[]; query: string; index: number } | null>(null);
  const [revealLine, setRevealLine] = useState<{ path: string; n: number; seq: number } | undefined>();
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const [panes, setPanes] = useState<Panes>(() => loadPanes());
  const [dragging, setDragging] = useState<PaneKey | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  /** Settings はページ。遷移は App の go()（未保存の確認つき）に任せる */
  const openSettings = () => void onNavigate?.('/settings/general');

  // 失敗は作業場バーに流さず、通知（右下）へ出す
  const fail = (e: unknown) => notify.error(e);
  const act = (fn: () => Promise<unknown>) => fn().then(() => loadChanges(), fail);
  useEffect(() => {
    setConflicts([]);
    setCommitMsg(loadCommitDraft(id));
    api.capabilities(id).then(setCaps, () => setCaps(null));
  }, [api, id]);
  // 変更一覧の取得は重なりうる（監視イベントと stage 後の取り直し）。古い応答が新しい状態を上書きしないよう、最後に始めた取得だけを反映する
  const takeChanges = useRef(latestOnly<Change[]>(setChanges)).current;
  // Merge した Workspace は取り込み後に消える。以後は取得しない（404 を起こさない）
  const merged = useRef(false);
  // トーストは右の欄（Merge ボタン）に重ねず、その左へ寄せる
  const changesColRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = changesColRef.current;
    if (!el) return;
    const root = document.documentElement;
    const apply = () => root.style.setProperty('--toast-inset-right', `${Math.round(el.getBoundingClientRect().width) + 16}px`);
    apply();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      root.style.removeProperty('--toast-inset-right');
    };
  }, []);
  const loadChanges = useCallback(() => (merged.current ? Promise.resolve() : takeChanges(api.changes(id)).catch(fail)), [api, id, takeChanges]);
  const loadDir = useCallback((dir: string) => (merged.current ? Promise.resolve() : api.tree(id, dir).then((l) => setEntries((m) => ({ ...m, [dir]: l }))).catch(fail)), [api, id]);
  const [verifyState, setVerifyState] = useState<VerifyState | undefined>();
  // タスク画面と同じ数え方（元ブランチとの merge-base 差分。commit 済みを含む）の変更件数。元ブランチが無い Workspace では出さない
  const [baseChanges, setBaseChanges] = useState<Change[] | null>(null);
  const [baseName, setBaseName] = useState<string | undefined>();
  const branchCount = baseChanges ? baseChanges.length : null;
  useEffect(() => {
    let live = true;
    Promise.resolve()
      .then(() => api.workspaces())
      .then((list) => {
        const w = list.find((x) => x.id === id);
        const b = w && !w.isMain && !w.baseReason && w.baseBranch ? w.baseBranch : undefined;
        if (live) setBaseName(b);
        return b && !merged.current ? api.changes(id, b) : null;
      })
      .then((l) => live && setBaseChanges(l), () => live && setBaseChanges(null));
    return () => {
      live = false;
    };
  }, [api, id, changes]);
  // 競合中のタスクは、競合のファイルを「U 競合」にする（タスク画面と同じ表記）。Base との差の取り直しとは別に取る
  const [conflictFiles, setConflictFiles] = useState<string[]>([]);
  const [conflictInfo, setConflictInfo] = useState<{ status?: string; conflictResolved?: boolean; conflictMarkers?: boolean; merging?: boolean; conflictFiles?: string[] } | null>(null);
  const [conflictGuide, setConflictGuide] = useState<ConflictGuideFile[]>([]);
  // Merge を断られた直後など、変更一覧が変わらなくても競合の案内を取り直すための合図
  const [guideTick, setGuideTick] = useState(0);
  const conflictTaskId = task?.status === 'conflict' ? task.id : null;
  useEffect(() => {
    if (!conflictTaskId) { setConflictFiles([]); setConflictInfo(null); setConflictGuide([]); return; }
    if (merged.current) return; // Merge 後は消える Workspace のタスクを取り直さない
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Commit・編集のたび（changes が変わるたび）に取り直し、Merge の可否を最新にする。取れなかったときは少し待って取り直す（取れないままだと理由が「競合を直すと押せます」で止まる）
    const fetchInfo = (retries: number) => api.task(conflictTaskId).then((t) => {
      if (!live || merged.current) return;
      setConflictFiles(t.conflictFiles ?? []);
      setConflictGuide(t.conflictGuide ?? guideFromRefusal(t.conflictFiles ?? []));
      setConflictInfo({ status: t.status, conflictResolved: t.conflictResolved, conflictMarkers: t.conflictMarkers, merging: t.merging, conflictFiles: t.conflictFiles });
    }, () => { if (live && retries > 0) timer = setTimeout(() => void fetchInfo(retries - 1), 1000); });
    void fetchInfo(3);
    return () => { live = false; if (timer) clearTimeout(timer); };
  }, [api, conflictTaskId, changes, guideTick]);
  const merging = task?.status === 'conflict' && !!conflictInfo?.merging;
  const shownBaseChanges = baseChanges && conflictFiles.length > 0 ? baseChanges.map((c) => (conflictFiles.includes(c.path) ? { ...c, status: 'U' } : c)) : baseChanges;
  // 変更一覧が変わるたび（stage・編集・commit 後）に hunk 一覧を取り直す
  useEffect(() => {
    let live = true;
    loadHunks(api, id).then(
      (h) => live && setHunks(h),
      () => live && setHunks({ unstaged: [], staged: [] }),
    );
    return () => {
      live = false;
    };
  }, [api, id, changes]);
  const hunkAct = (file: DiffFile, hunk: DiffFile['hunks'][number], op: 'stage' | 'unstage' | 'discard') =>
    applyHunkAndReload(api, id, file, hunk, op).then((r) => {
      setHunkError(r.error ? humanizeGitOutput(r.error) : r.error);
      if (r.hunks) setHunks(r.hunks);
      return loadChanges();
    });

  useEffect(() => {
    setEntries({});
    setExpanded(new Set(['']));
    setTabs([]);
    setActive(null);
    setSplit(false);
    setFocus('left');
    setRightTabs([]);
    setRightActive(null);
    setSelected(null);
    merged.current = false;
    setVerifyState(undefined);
    // 作業場を替えたら旧作業場のエージェントタブを引きずらない（端末タブへ戻す）
    setTermTab(initialAgent ?? null);
    setAgents([]);
    setChangesLoaded(false);
    setTreeLoaded(false);
    let live = true;
    void loadDir('').then(() => live && setTreeLoaded(true));
    void loadChanges().then(() => live && setChangesLoaded(true));
    return () => {
      live = false;
    };
  }, [id, loadDir, loadChanges]);

  // 未保存の公開（Electron の終了確認・ブラウザの beforeunload 用）
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const rightTabsRef = useRef(rightTabs);
  rightTabsRef.current = rightTabs;
  useEffect(() => {
    const w = window as unknown as { __wbHasUnsaved?: () => boolean };
    w.__wbHasUnsaved = () => hasUnsaved(tabsRef.current) || hasUnsaved(rightTabsRef.current);
    const bu = (e: BeforeUnloadEvent) => {
      if (hasUnsaved(tabsRef.current) || hasUnsaved(rightTabsRef.current)) e.preventDefault();
    };
    addEventListener('beforeunload', bu);
    return () => {
      delete w.__wbHasUnsaved;
      removeEventListener('beforeunload', bu);
    };
  }, []);

  // files-changed: 木・変更一覧・開いているタブを更新する
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  useEvents((e) => {
    if (e.type !== 'files-changed' || e.data.workspaceId !== id) return;
    for (const dir of Object.keys(entriesRef.current)) loadDir(dir);
    loadChanges();
    const refresh = (snapshot: Tab[], set: (f: (cur: Tab[]) => Tab[]) => void) =>
      refreshTabs(api, id, snapshot)
        .then((next) =>
          // 読み込み中に編集が進んだタブは触らない
          set((cur) =>
            cur.map((t) => {
              const before = snapshot.find((s) => s.path === t.path);
              const n = next.find((x) => x.path === t.path);
              return before && n && before.content === t.content ? n : t;
            }),
          ),
        )
        .catch(fail);
    void refresh(tabsRef.current, setTabs);
    void refresh(rightTabsRef.current, setRightTabs);
  }, token);

  const loadAgents = useCallback(
    () => api.agents().then((l) => setAgents(l.filter((a) => a.workspaceId === id))).catch(() => {}),
    [api, id],
  );
  useEffect(() => {
    loadAgents();
    const t = setInterval(loadAgents, 3000);
    return () => clearInterval(t);
  }, [loadAgents]);

  const [launchModels, setLaunchModels] = useState<ModelOption[]>([]);
  useEffect(() => {
    if (!launching) return;
    let live = true;
    api.taskOptions().then((o) => { if (live) setLaunchModels(o.models); }, () => undefined);
    return () => { live = false; };
  }, [launching, api]);
  const launch = async (kindId: string, prompt: string, model?: string) => {
    try {
      const a = await api.startAgent(id, kindId, prompt || undefined, model);
      setLaunching(false);
      await loadAgents();
      setTermTab(a.id);
    } catch (e) {
      fail(e);
    }
  };
  // 端末はサーバー側に残る。作業場を開くたびに一覧を取り直して再接続する（無いときだけ作る）
  useEffect(() => {
    let live = true;
    setTerminals([]);
    setTermId(null);
    setTerminalsLoaded(false);
    ensureTerminals(api, id)
      .then((l) => {
        if (!live) return;
        setTerminals(l);
        setTermId(l[0]?.id ?? null);
        setTerminalsLoaded(true);
      })
      .catch((e) => {
        if (live) setTerminalsLoaded(true);
        fail(e);
      });
    return () => {
      live = false;
    };
  }, [api, id]);
  const addTerm = () =>
    api
      .addTerminal(id)
      .then((t) => {
        setTerminals((l) => [...l, t]);
        setTermId(t.id);
        setTermTab(null);
      })
      .catch(fail);
  const closeTerm = (tid: string) =>
    api
      .closeTerminal(id, tid)
      .then(() => {
        const rest = terminals.filter((t) => t.id !== tid);
        setTerminals(rest);
        if (termId === tid) setTermId(rest[0]?.id ?? null);
      })
      .catch(fail);
  const selectTerm = (tid: string) => {
    setTermId(tid);
    setTermTab(null);
  };
  const stop = (aid: string) =>
    confirmMessage(STOP_AGENT_MESSAGE, { title: 'Agent を停止しますか', confirmLabel: '停止する', danger: true }).then((ok) => (ok ? api.stopAgent(aid).then(loadAgents) : undefined)).catch(fail);

  const toggle = (path: string) => {
    const open = expanded.has(path);
    setExpanded((s) => {
      const n = new Set(s);
      if (open) n.delete(path);
      else n.add(path);
      return n;
    });
    if (!open && !entries[path]) loadDir(path); // 初めて開くときだけ取得（node_modules の遅延展開）
  };

  const open = async (path: string, line?: number) => {
    const right = split && focus === 'right';
    if (!(right ? rightTabs : tabs).some((t) => t.path === path)) {
      const tab = await loadTab(api, id, path);
      (right ? setRightTabs : setTabs)((t) => openTab(t, tab));
    }
    (right ? setRightActive : setActive)(path);
    if (line) setRevealLine((r) => ({ path, n: line, seq: (r?.seq ?? 0) + 1 }));
  };

  useEffect(() => {
    if (initialFile) {
      void open(initialFile).catch(() => {});
      // 開くファイルの親のフォルダを木で開く（src/settings.ts なら src）
      const parents = initialFile.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'));
      setExpanded((s) => new Set([...s, ...parents]));
      for (const p of parents) loadDir(p);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, initialFile]);

  const runSearch = async () => {
    if (!searchQ) return;
    try {
      setSearchErr('');
      setSearchRes(await api.search(id, searchQ, searchCase));
    } catch (e) {
      setSearchErr(e instanceof Error ? e.message : String(e));
    }
  };
  const runReplacePreview = async () => {
    if (!searchQ) return;
    try {
      setSearchErr('');
      setReplResults(null);
      const p = await api.replacePreview(id, searchQ, replaceTo, searchCase);
      setReplPreview(p);
      replInput.current = { q: searchQ, to: replaceTo, cs: searchCase };
      setReplSel(allKeys(p));
    } catch (e) {
      setSearchErr(e instanceof Error ? e.message : String(e));
    }
  };
  const runReplaceApply = async () => {
    if (!replPreview || !replInput.current) return;
    const { q, to, cs } = replInput.current; // プレビュー時点の入力で適用する
    try {
      setSearchErr('');
      const r = await api.replaceApply(id, q, to, cs,buildTargets(replPreview, replSel));
      setReplResults(r.results);
      setReplPreview(null);
    } catch (e) {
      setSearchErr(e instanceof Error ? e.message : String(e));
    }
  };
  const openPalette = async () => {
    try {
      setPalette({ files: (await api.files(id)).files, query: '', index: 0 });
    } catch (e) {
      fail(e);
    }
  };
  const onShortcut = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    const typing = isTyping(document.activeElement) || (!!t && isTyping(t));
    // 他のダイアログ（承認・設定・起動）が開いている間は、後ろの画面のショートカットを効かせない
    const dialogOpen = !!document.querySelector('[aria-modal="true"]');
    if (dialogOpen) return; // 一覧を含むどのモーダルも、閉じる操作は Modal 自身が受ける
    const action = shortcutAction(e, typing, helpOpen);
    if (!action) return;
    e.preventDefault();
    if (action === 'save') void save();
    else if (action === 'palette') void openPalette();
    else if (action === 'search') {
      setSearchOpen(true);
      setTimeout(() => document.getElementById('search-input')?.focus(), 0);
    }
    else if (action === 'split') void toggleSplit();
    else if (action === 'rename') { const cur = focus === 'right' ? rightActive : active; if (cur) void renameFile(cur); }
    else if (action === 'terminal') document.querySelector<HTMLElement>('.terminal-area .xterm-helper-textarea')?.focus();
    else setHelpOpen(action === 'help');
  };
  // ショートカットは window で受ける（木・変更一覧など、どこを押した後でも効く）。最新の state を見るため ref 経由
  const shortcutRef = useRef(onShortcut);
  shortcutRef.current = onShortcut;
  useEffect(() => {
    const h = (e: KeyboardEvent) => shortcutRef.current(e);
    addEventListener('keydown', h);
    return () => removeEventListener('keydown', h);
  }, []);
  const startDrag = (key: PaneKey) => (e: React.PointerEvent) => {
    e.preventDefault();
    const start = panes;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let latest = start;
    setDragging(key);
    const move = (ev: PointerEvent) => {
      latest = dragPane(start, key, key === 'terminal' ? ev.clientY - y0 : ev.clientX - x0);
      setPanes(latest);
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      setDragging(null);
      savePanes(latest);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };

  const paneOf = (side: Side) =>
    side === 'left'
      ? { tabs, setTabs, active, setActive, other: setRightTabs }
      : { tabs: rightTabs, setTabs: setRightTabs, active: rightActive, setActive: setRightActive, other: setTabs };
  /** 保存したタブの内容と版を、他方のペインの同じファイルへ反映する（未保存なら競合表示） */
  const mirror = (next: Tab[], path: string, other: (f: (t: Tab[]) => Tab[]) => void) => {
    const saved = next.find((t) => t.path === path);
    if (saved && !saved.conflict && !isDirty(saved)) other((o) => syncSaved(o, saved));
  };
  const save = async (side: Side = split ? focus : 'left') => {
    const p = paneOf(side);
    if (!p.active) return;
    try {
      const next = await saveTab(api, id, p.tabs, p.active);
      p.setTabs(next);
      mirror(next, p.active, p.other);
      loadChanges();
      // 差分タブは保存の対象外（saveTab は何もしない）
      if (!next.find((t) => t.path === p.active)?.conflict && !p.active.startsWith(DIFF_PREFIX)) notify.success(SUCCESS.save);
    } catch (e) {
      fail(e);
    }
  };

  const takeDiskAction = (side: Side) => {
    const p = paneOf(side);
    if (p.active) p.setTabs((t) => takeDisk(t, p.active!));
  };
  const overwrite = async (side: Side) => {
    const p = paneOf(side);
    if (!p.active) return;
    try {
      const next = await overwriteTab(api, id, p.tabs, p.active);
      p.setTabs(next);
      mirror(next, p.active, p.other);
      loadChanges();
    } catch (e) {
      fail(e);
    }
  };

  const close = async (side: Side, path: string) => {
    const p = paneOf(side);
    const t = p.tabs.find((x) => x.path === path);
    if (t && isDirty(t)) {
      const r = await closeTabChoice(t);
      if (r === 'cancel') return;
      if (r === 'save') {
        try {
          const next = await saveTab(api, id, p.tabs, path);
          // 衝突などで保存できなかったときは閉じない
          if (isDirty(next.find((x) => x.path === path) ?? t)) {
            p.setTabs(next);
            return;
          }
          mirror(next, path, p.other);
          loadChanges();
          notify.success(SUCCESS.save);
        } catch (e) {
          fail(e);
          return;
        }
      }
    }
    p.setTabs((l) => l.filter((x) => x.path !== path));
    if (p.active === path) p.setActive(p.tabs.find((x) => x.path !== path)?.path ?? null);
  };

  const toggleSplit = async () => {
    if (!split) {
      setSplit(true);
      return;
    }
    // 解除: 右ペインのタブを左へ寄せる。左に同じファイルがあり未保存なら確認する
    const dupDirty = rightTabs.some((r) => isDirty(r) && tabs.some((l) => l.path === r.path));
    if (dupDirty && !(await confirmMessage('右ペインの未保存の変更は破棄されます。分割を解除しますか？', { confirmLabel: '解除', danger: true }))) return;
    setTabs((l) => rightTabs.reduce((acc, r) => openTab(acc, r), l));
    if (!active) setActive(rightActive);
    setRightTabs([]);
    setRightActive(null);
    setFocus('left');
    setSplit(false);
  };

  const select = (path: string, fromBase = false) => {
    setSelected(path);
    // 競合のファイルは差分ではなくファイルそのものを開く（印の塊を選んで直す）
    if (!fromBase && conflictFiles.includes(path)) {
      void open(path).catch(() => {});
      return;
    }
    // 差分はエディタのタブとして開く（分割中は操作中のペインへ）。Base との差はタスク画面と同じ base 付きの差分
    baseDiffRequest(api, id, path, fromBase ? baseName : undefined)
      .then((d) => {
        const right = split && focus === 'right';
        (right ? setRightTabs : setTabs)((t) => openDiffTab(t, d));
        (right ? setRightActive : setActive)(DIFF_PREFIX + d.path);
      })
      .catch(fail);
  };

  const remove = async () => {
    if (!(await confirmMessage(`Workspace「${workspace.branch}」を削除しますか？`, { confirmLabel: '削除', danger: true }))) return;
    try {
      if (await deleteWorkspaceSafely(api, id, (m) => confirmMessage(m, { confirmLabel: '停止して削除', danger: true }))) {
        notify.success(SUCCESS.delete);
        onDeleted();
      }
    } catch (e) {
      fail(e);
    }
  };

  const reloadTree = () => Object.keys(entries).forEach((dir) => void loadDir(dir));
  const createFile = async (dir: string) => {
    const input = window.prompt('作成するファイルのパス', dir ? `${dir}/` : '')?.trim();
    if (!input) return;
    try {
      const path = await createFileAt(api, id, input, loadDir);
      notify.success(SUCCESS.create);
      loadChanges();
      await open(path);
    } catch (e) {
      fail(e);
    }
  };
  const deleteFile = async (path: string, isDir = false) => {
    try {
      const confirmFn = (m: string) => confirmMessage(m, { confirmLabel: '削除', danger: true });
      const done = isDir ? await deleteFolderAt(api, id, path, confirmFn) : await deleteFileAt(api, id, path, confirmFn);
      if (!done) return;
      notify.success(SUCCESS.delete);
      const r = applyDelete(tabs, path, active);
      setTabs(r.tabs);
      setActive(r.active);
      const rr = applyDelete(rightTabs, path, rightActive);
      setRightTabs(rr.tabs);
      setRightActive(rr.active);
      reloadTree();
      loadChanges();
    } catch (e) {
      fail(e);
    }
  };
  const renameFile = async (path: string) => {
    const to = window.prompt('新しいパス', path)?.trim();
    if (!to) return;
    try {
      await renameFileAt(api, id, path, to);
      const r = applyRename(tabs, path, to, active);
      setTabs(r.tabs);
      setActive(r.active);
      const rr = applyRename(rightTabs, path, to, rightActive);
      setRightTabs(rr.tabs);
      setRightActive(rr.active);
      reloadTree();
      if (to.includes('/')) loadDir(to.slice(0, to.lastIndexOf('/')));
      loadChanges();
    } catch (e) {
      fail(e);
    }
  };

  return (
    <div
      className="workspace-view"
      style={{ '--pane-tree': `${panes.tree}px`, '--pane-changes': `${panes.changes}px`, ...(panes.tree === DEFAULT_PANES.tree ? { '--pane-tree-cap': '160px' } : {}), ...(panes.changes === DEFAULT_PANES.changes ? { '--pane-changes-cap': '220px' } : {}), gridTemplateRows: `auto minmax(0, 1fr) ${panes.terminal}px` } as CSSProperties}
    >
      {helpOpen && <ShortcutHelp screen="workspace" onClose={() => setHelpOpen(false)} />}
      {launching && <LaunchDialog kinds={kinds} models={launchModels} unapprovedAgents={unapprovedAgents} target={{ name: workspace.path.split('/').filter(Boolean).pop() ?? workspace.path, branch: workspace.branch, isMain: workspace.isMain }} onLaunch={launch} onCancel={() => setLaunching(false)} />}
      <div className={`pane-handle v tree${dragging === 'tree' ? ' dragging' : ''}`} role="separator" aria-orientation="vertical" onPointerDown={startDrag('tree')} />
      <div className={`pane-handle v changes${dragging === 'changes' ? ' dragging' : ''}`} role="separator" aria-orientation="vertical" onPointerDown={startDrag('changes')} />
      <div className={`pane-handle h${dragging === 'terminal' ? ' dragging' : ''}`} role="separator" aria-orientation="horizontal" onPointerDown={startDrag('terminal')} />
      {palette && (
        <FilePalette
          files={palette.files}
          query={palette.query}
          index={palette.index}
          onQuery={(query) => setPalette((p) => p && { ...p, query })}
          onIndex={(index) => setPalette((p) => p && { ...p, index })}
          onOpen={(p) => void open(p)}
          onClose={() => setPalette(null)}
        />
      )}
      <WorkspaceBar
        workspace={workspace}
        task={task}
        split={split}
        onPalette={() => void openPalette()}
        onSearch={() => setSearchOpen((o) => !o)}
        onSplit={() => void toggleSplit()}
        onSettings={openSettings}
        onHelp={() => setHelpOpen(true)}
        onDelete={() => void remove()}
      />
      {searchOpen ? (
        <SearchPanel query={searchQ} caseSensitive={searchCase} result={searchRes} error={searchErr} onQuery={setSearchQ} onCase={setSearchCase} onSearch={() => void runSearch()} onOpen={(p, l) => void open(p, l)} onClose={() => setSearchOpen(false)} replaceTo={replaceTo} onReplaceTo={setReplaceTo} onPreview={() => void runReplacePreview()} onApply={() => void runReplaceApply()} onToggle={(k) => setReplSel((s) => toggleKey(s, k))} preview={replPreview} selected={replSel} applyResults={replResults} />
      ) : (
        <FileTree entries={entries} expanded={expanded} onToggle={toggle} onOpen={open} onCreate={createFile} onDelete={deleteFile} onRename={renameFile} activePath={focus === 'right' ? rightActive : active} marks={treeMarks(changes)} />
      )}
      <div className="editor-area">
        <SplitEditor
          split={split}
          left={{ tabs, active }}
          right={{ tabs: rightTabs, active: rightActive }}
          focus={focus}
          Editor={CodeEditor}
          Markdown={MarkdownView}
          onOpenFile={(p) => void open(p).catch(() => {})}
          readFile={(p) => (/\.svg$/i.test(p) ? api.file(id, p) : api.imageDataUrl(id, p)).then((f) => f.content)}
          DiffEditor={MonacoDiff}
          line={revealLine}
          onFocus={setFocus}
          onSelect={(side, path) => paneOf(side).setActive(path)}
          onClose={close}
          onChange={(side, path, v) => paneOf(side).setTabs((t) => editTab(t, path, v))}
          onSave={(side) => void save(side)}
          onTakeDisk={takeDiskAction}
          onOverwrite={(side) => void overwrite(side)}
        />
        <Suspense fallback={null}>
          <HunkPanel
            unstaged={hunks.unstaged}
            staged={hunks.staged}
            error={hunkError}
            onStage={(f, h) => void hunkAct(f, h, 'stage')}
            onUnstage={(f, h) => void hunkAct(f, h, 'unstage')}
            onRevert={(f, h) =>
              void confirmMessage(`${f.path} のこの変更を、最後の Commit の状態に戻します。元に戻せません。`, { title: 'この変更を取り消しますか', confirmLabel: '取り消す', danger: true }).then((ok) => {
                if (ok) return hunkAct(f, h, 'discard');
              })}
          />
        </Suspense>
      </div>
      <div className="changes-col" ref={changesColRef}>
        <GitPanel
          selected={selected}
          onSelect={select}
          changes={changes}
          loading={!changesLoaded || !treeLoaded}
          branchCount={branchCount}
          baseName={baseName}
          baseChanges={shownBaseChanges ?? undefined}
          message={commitMsg}
          mergeMode={mergeMode}
          conflicts={conflicts}
          caps={caps}
          onToggle={(c) => void act(() => toggleStage(api, id, c))}
          onStageAll={(paths, stage) => void act(() => (stage ? api.stage(id, paths) : api.unstage(id, paths)))}
          onMessage={(m) => { setCommitMsg(m); saveCommitDraft(id, m); }}
          onDraft={
            task
              ? () => {
                  const d = draftMessage(task.title, merging ? ownChangedFiles(changes.filter((c) => c.staged), baseChanges) : changes.filter((c) => c.staged));
                  setCommitMsg(d);
                  saveCommitDraft(id, d);
                }
              : undefined
          }
          onCommit={() =>
            void act(async () => {
              if (task?.status === 'conflict') {
                const t = await api.task(task.id);
                if (t.conflictMarkers) {
                  await confirmMessage(`競合マーカー（<<<<<<< ======= >>>>>>>）が ${(t.conflictFiles ?? []).join(', ')} に残っています。消してから Commit してください。`, { title: 'Commit できません', confirmLabel: '戻る', single: true });
                  return;
                }
              }
              await runCommit(api, id, commitMsg, changes.filter((c) => c.staged).length, merging);
              setCommitMsg('');
              saveCommitDraft(id, '');
              if (merging) notify.success(MERGE_COMMIT_NOTICE);
              else notify.success(SUCCESS.commit);
            })
          }
          onMergeMode={setMergeMode}
          conflictFiles={conflictFiles}
          conflictGuide={task?.status === 'conflict' ? conflictGuide : undefined}
          onPrepareConflict={task ? () => void act(async () => { await api.taskConflictPrepare(task.id); setGuideTick((n) => n + 1); }) : undefined}
          onStageConflict={(path) => void act(async () => { await api.stage(id, [path]); setGuideTick((n) => n + 1); })}
          merging={merging}
          hideMerge={workspace.isMain}
          verifyState={verifyState}
          mergeModeInDialog={!!task}
          mergeDisabledReason={task?.status === 'conflict' ? conflictMergeReason(conflictInfo ?? { status: 'conflict' }) : task?.state === 'working' || task?.state === 'attention' ? mergeGate({ state: task.state, verify: 'none' }).reason : task?.changes?.files === 0 ? '変更がないので Merge するものがありません' : undefined}
          onMerge={() =>
            void act(async () => {
              if (task) {
                // タスクの Workspace はタスク画面と同じ確認ダイアログ・同じ Merge（mergeTask）
                const full = await api.task(task.id);
                // 方式は Merge の確認ダイアログの中で選ぶ（欄には切り替えを出さない）。確認が出ない（検証合格済み）ときは、方式だけの確認を先に出す
                let mode: MergeMode = mergeMode;
                const modeOpts = { choices: mergeModeChoices(), choice: mode as string, onChoice: (v: string) => { mode = v as MergeMode; setMergeMode(mode); } };
                if (!mergeAsksConfirm(full)) {
                  const go = await confirmMessage('変更を Commit して取り込みます。', { title: 'Merge しますか', confirmLabel: 'Merge する', ...modeOpts });
                  if (!go) return;
                }
                const r = await completeTask(api, task.id, (m, o) => confirmMessage(m, { ...o, ...modeOpts }), full, (ack) => {
                  // Merge 中に届く files-changed で、消える Workspace の changes を取りに行かない
                  merged.current = true;
                  return api.merge(id, mode, ack).catch((e: unknown) => { merged.current = false; throw e; });
                });
                if (r.ok) {
                  merged.current = true;
                  notify.success(SUCCESS.merge);
                  void onNavigate?.('/tasks/' + encodeURIComponent(task.id));
                } else if (r.runVerify) {
                  // 「検証を実行」: 既存の検証 API を呼び、実行中・結果を Merge 欄に反映する（Merge は押し直してもらう）
                  setVerifyState({ phase: 'running' });
                  try {
                    const v = await api.taskVerify(task.id);
                    setVerifyState({ phase: 'done', ok: v.ok });
                  } catch (e) {
                    setVerifyState(undefined);
                    throw e;
                  }
                } else if (!r.cancelled) {
                  notify.error(humanizeGitOutput(r.error ?? 'Merge できませんでした'));
                  // 競合で断られたら、Workspace の中に一覧・塊・次の一歩を出す
                  setGuideTick((n) => n + 1);
                }
                return;
              }
              merged.current = true;
              const r = await runMerge(api, id, mergeMode).catch((e: unknown) => { merged.current = false; throw e; });
              if (!r.ok) merged.current = false;
              setConflicts(r.ok ? [] : r.conflicts);
              if (r.ok) {
                merged.current = true;
                notify.success(SUCCESS.merge);
              } else notify.error(humanizeGitOutput(r.reason));
            })
          }
          onPush={() =>
            void act(async () => {
              const r = await confirmAndRun((m) => confirmMessage(m, { confirmLabel: '送信' }), 'このブランチを送信（push）しますか？', () => api.push(id));
              if (r) notify.success(SUCCESS.push);
            })
          }
          onPr={() =>
            void act(async () => {
              const title = window.prompt('PR のタイトル');
              if (!title) return;
              const body = window.prompt('PR の本文（任意）') ?? '';
              await confirmAndRun((m) => confirmMessage(m, { confirmLabel: '作成' }), 'PR を作成しますか？', async () => notify.success(`PR を作成しました: ${(await api.pr(id, title, body)).url}`));
            })
          }
        />
      </div>
      <div className="terminal-area">
        <AgentTabs
          agents={agents.filter((a) => !closedAgents.has(a.id))}
          kinds={kinds}
          onClose={(aid) => {
            setClosedAgents((c) => new Set(c).add(aid));
            if (termTab === aid) setTermTab(null);
          }}
          active={termTab}
          onSelect={setTermTab}
          onStop={stop}
          onLaunch={() => setLaunching(true)}
          terminalTabs={<TerminalTabs terminals={terminals} active={termTab === null ? termId : null} onSelect={selectTerm} onAdd={addTerm} onClose={closeTerm} />}
        />
        {termTab ? (
          <XTerm key={termTab} path={`/ws/agent/${termTab}`} token={token} />
        ) : termId ? (
          <XTerm key={`${id}:${termId}`} path={terminalPath(id, termId)} token={token} />
        ) : !terminalsLoaded ? (
          <div className="term-empty" aria-busy="true" aria-label="Terminal を読み込み中"><span className="skeleton" style={{ height: 16, width: '40%', display: 'block' }} /></div>
        ) : (
          <p className="term-empty">Terminal がありません。帯の ＋ で追加できます</p>
        )}
      </div>
    </div>
  );
}
