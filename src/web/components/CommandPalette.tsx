import { useState, type KeyboardEvent } from 'react';
import { BarChart3, Bot, FolderGit2, Keyboard, Plus, RefreshCw, Settings, ShieldCheck } from 'lucide-react';
import type { TaskRow } from '../taskListState';
import { stateLabel, taskHref } from '../taskListState';
import { Modal } from './Modal';
import { Kbd } from './Kbd';

export interface PaletteItem { key: string; group: '操作' | 'タスク'; label: string; href?: string; action?: 'settings' | 'approve' | 'compose' | 'rescan' | 'keys'; hint?: string; prompt?: string }

const ACTIONS: PaletteItem[] = [
  { key: 'new', group: '操作', label: 'New task', href: '/tasks/new', hint: 'C' },
  { key: 'stats', group: '操作', label: 'Stats を開く', href: '/stats' },
  { key: 'workspaces', group: '操作', label: 'Workspaces を開く', href: '/workspaces' },
  { key: 'settings', group: '操作', label: 'Settings', action: 'settings' },
  { key: 'agents', group: '操作', label: 'Agents を開く', href: '/settings/agents' },
  { key: 'rescan', group: '操作', label: 'Agent を再検出', action: 'rescan' },
  { key: 'keys', group: '操作', label: 'キーの一覧', action: 'keys' },
];

/** 操作と生きているタスクを、題名・操作名で絞り込む */
export function paletteItems(tasks: TaskRow[], query: string, pendingApproval = false, withStart = false): PaletteItem[] {
  const q = query.trim().toLowerCase();
  const hit = (s: string) => !q || s.toLowerCase().includes(q);
  // 完了・破棄済みも検索の対象にする。入力が無いときは一覧が長くならないよう生きているものだけ
  const live = q ? tasks : tasks.filter((t) => t.status !== 'completed' && t.status !== 'aborted' && t.status !== 'discarded');
  const actions = pendingApproval ? [{ key: 'approve', group: '操作', label: '設定を承認', action: 'approve' } as PaletteItem, ...ACTIONS] : ACTIONS;
  const start: PaletteItem[] = withStart && q ? [{ key: 'start', group: '操作', label: `「${query.trim()}」で開始`, action: 'compose', prompt: query.trim() }] : [];
  return [
    ...start,
    ...actions.filter((a) => hit(a.label)),
    ...live.filter((t) => hit(t.title)).map((t): PaletteItem => ({ key: t.id, group: 'タスク', label: t.title, href: taskHref(t.id), hint: stateLabel(t.state) })),
  ];
}

const ICON = { new: Plus, stats: BarChart3, workspaces: FolderGit2, settings: Settings, agents: Bot, rescan: RefreshCw, keys: Keyboard, approve: ShieldCheck, start: Plus } as const;

export function CommandPalette({ tasks, pendingApproval = false, onClose, onPick }: { tasks: TaskRow[]; pendingApproval?: boolean; onClose: () => void; onPick: (item: PaletteItem) => void }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const items = paletteItems(tasks, q, pendingApproval, true);
  const idx = Math.min(active, Math.max(0, items.length - 1));
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(items.length - 1, idx + 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(0, idx - 1)); }
    else if (e.key === 'Enter' && items[idx]) { e.preventDefault(); onPick(items[idx]); }
  };
  return (
    <Modal title="コマンド" className="command-palette" onClose={onClose}>
      <input
        type="text" role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-label="操作・タスクを検索"
        placeholder="操作・タスクを検索" value={q} onChange={(e) => { setQ(e.target.value); setActive(0); }} onKeyDown={onKeyDown}
      />
      <ul id="cmdk-list" role="listbox">
        {items.map((it, i) => {
          const Icon = it.group === '操作' ? ICON[it.key as keyof typeof ICON] : null;
          return (
            <li key={it.key} role="option" aria-selected={i === idx} className={i === idx ? 'active' : undefined} onMouseDown={(e) => { e.preventDefault(); onPick(it); }}>
              {Icon && <Icon aria-hidden="true" />}
              <span className="label">{it.label}</span>
              {it.hint && (it.group === '操作' ? <Kbd>{it.hint}</Kbd> : <span className="meta">{it.hint}</span>)}
            </li>
          );
        })}
        {items.length === 0 && <li className="empty">一致するものがありません</li>}
      </ul>
    </Modal>
  );
}
