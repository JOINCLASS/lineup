import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import type { createApi } from '../api';
import { editTab, isSaveKey, loadTab, openTab, saveTab, type Tab } from '../editorState';
import type { AgentKind, AgentSession, Change, DiffResult, TreeEntry, Workspace } from '../types';
import { AgentTabs } from './AgentTabs';
import { LaunchDialog } from './LaunchDialog';
import { XTerm } from './XTerm';
import { ChangesList } from './ChangesList';
import { DiffPanel } from './DiffPanel';
import { EditorTabs } from './EditorTabs';
import { FileTree } from './FileTree';

const CodeEditor = lazy(() => import('./MonacoPanes').then((m) => ({ default: m.CodeEditor })));
const MonacoDiff = lazy(() => import('./MonacoPanes').then((m) => ({ default: m.MonacoDiff })));

type Api = ReturnType<typeof createApi>;

export function WorkspaceView({ api, workspace, onDeleted, kinds = [], token, initialAgent }: {
  api: Api;
  workspace: Workspace;
  onDeleted: () => void;
  kinds?: AgentKind[];
  token?: string;
  initialAgent?: string;
}) {
  const id = workspace.id;
  const [entries, setEntries] = useState<Record<string, TreeEntry[]>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['']));
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [changes, setChanges] = useState<Change[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [diff, setDiff] = useState<DiffResult | null>(null);
  const [error, setError] = useState('');
  const [agents, setAgents] = useState<AgentSession[]>([]);
  const [termTab, setTermTab] = useState<string | null>(initialAgent ?? null);
  const [launching, setLaunching] = useState(false);

  const fail = (e: unknown) => setError((e as Error).message);
  const loadDir = useCallback((dir: string) => api.tree(id, dir).then((l) => setEntries((m) => ({ ...m, [dir]: l }))).catch(fail), [api, id]);
  const loadChanges = useCallback(() => api.changes(id).then(setChanges).catch(fail), [api, id]);

  useEffect(() => {
    setEntries({});
    setExpanded(new Set(['']));
    setTabs([]);
    setActive(null);
    setSelected(null);
    setDiff(null);
    loadDir('');
    loadChanges();
  }, [id, loadDir, loadChanges]);

  const loadAgents = useCallback(
    () => api.agents().then((l) => setAgents(l.filter((a) => a.workspaceId === id))).catch(() => {}),
    [api, id],
  );
  useEffect(() => {
    loadAgents();
    const t = setInterval(loadAgents, 3000);
    return () => clearInterval(t);
  }, [loadAgents]);

  const launch = async (kindId: string, prompt: string) => {
    try {
      const a = await api.startAgent(id, kindId, prompt || undefined);
      setLaunching(false);
      await loadAgents();
      setTermTab(a.id);
    } catch (e) {
      fail(e);
    }
  };
  const stop = (aid: string) => api.stopAgent(aid).then(loadAgents).catch(fail);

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

  const open = async (path: string) => {
    if (!tabs.some((t) => t.path === path)) {
      const tab = await loadTab(api, id, path);
      setTabs((t) => openTab(t, tab));
    }
    setActive(path);
  };

  const save = async () => {
    if (!active) return;
    try {
      const next = await saveTab(api, id, tabs, active);
      setTabs(next);
      loadChanges();
    } catch (e) {
      fail(e);
    }
  };

  const close = (path: string) => {
    setTabs((t) => t.filter((x) => x.path !== path));
    if (active === path) setActive(tabs.find((t) => t.path !== path)?.path ?? null);
  };

  const select = (path: string) => {
    setSelected(path);
    api.diff(id, path).then(setDiff).catch(fail);
  };

  const remove = async () => {
    if (!confirm(`作業場「${workspace.branch}」を削除しますか？`)) return;
    try {
      await api.deleteWorkspace(id);
      onDeleted();
    } catch (e) {
      fail(e);
    }
  };

  const cur = tabs.find((t) => t.path === active);
  return (
    <div className="workspace-view" onKeyDown={(e) => isSaveKey(e) && (e.preventDefault(), save())}>
      <div className="ws-bar">
        <span className="branch">{workspace.branch}</span>
        <span className="meta">{workspace.path}</span>
        <a href={`/compare?left=${id}`}>比較</a>
        <button type="button" className="danger" disabled={workspace.isMain} onClick={remove}>
          削除
        </button>
        {error && <span className="error">{error}</span>}
      </div>
      <FileTree entries={entries} expanded={expanded} onToggle={toggle} onOpen={open} />
      <div className="editor-area">
        <EditorTabs tabs={tabs} active={active} onSelect={setActive} onClose={close} />
        <div className="editor-body">
          {cur && !cur.unsupported ? (
            <Suspense fallback={<p className="empty">読み込み中…</p>}>
              <CodeEditor path={cur.path} value={cur.content} onChange={(v) => setTabs((t) => editTab(t, cur.path, v))} onSave={save} />
            </Suspense>
          ) : (
            !cur && <p className="empty">左の木からファイルを開いてください</p>
          )}
        </div>
        <Suspense fallback={null}>
          <DiffPanel diff={diff} Editor={MonacoDiff} />
        </Suspense>
      </div>
      <ChangesList changes={changes} selected={selected} onSelect={select} />
      <div className="terminal-area">
        <AgentTabs agents={agents} active={termTab} onSelect={setTermTab} onStop={stop} onLaunch={() => setLaunching(true)} />
        {launching && <LaunchDialog kinds={kinds} onLaunch={launch} onCancel={() => setLaunching(false)} />}
        <XTerm key={termTab ?? 'shell'} path={termTab ? `/ws/agent/${termTab}` : `/ws/terminal/${id}`} token={token} />
      </div>
    </div>
  );
}
