import { Fragment, useState, type KeyboardEvent } from 'react';
import { BarChart3, Bot, CircleCheck, FolderGit2, Keyboard, Plus, RefreshCw, Settings, ShieldCheck } from 'lucide-react';
import type { TaskRow } from '../taskListState';
import { stateLabel, statusKeyOf, taskHref } from '../taskListState';
import { TASK_STATUS_ORDER, TaskStatusIcon, type TaskStatusKey } from '../taskStatus';
import { Modal } from './Modal';
import { Kbd } from './Kbd';

export interface PaletteItem { key: string; group: '操作' | 'タスク'; label: string; href?: string; action?: 'settings' | 'approve' | 'compose' | 'rescan' | 'keys' | 'complete' | 'conflict-main' | 'conflict-task' | 'conflict-both'; hint?: string; prompt?: string; state?: TaskStatusKey }

const ACTIONS: PaletteItem[] = [
  { key: 'new', group: '操作', label: 'New task', href: '/tasks/new', hint: 'C' },
  { key: 'stats', group: '操作', label: 'Stats を開く', href: '/stats' },
  { key: 'workspaces', group: '操作', label: 'Workspaces を開く', href: '/workspaces' },
  { key: 'settings', group: '操作', label: 'Settings を開く', action: 'settings' },
  { key: 'agents', group: '操作', label: 'Agents を開く', href: '/settings/agents' },
  { key: 'rescan', group: '操作', label: 'Agent を再検出', action: 'rescan' },
  { key: 'keys', group: '操作', label: 'キーの一覧', action: 'keys' },
];

/** Editor に競合の塊があるときだけ出す（カーソルのある塊に効く） */
const CONFLICT_ACTIONS: PaletteItem[] = [
  { key: 'conflict-main', group: '操作', label: '競合: main 側を使う', action: 'conflict-main' },
  { key: 'conflict-task', group: '操作', label: '競合: タスク側を使う', action: 'conflict-task' },
  { key: 'conflict-both', group: '操作', label: '競合: 両方を使う', action: 'conflict-both' },
];

/** 操作と生きているタスクを、題名・操作名で絞り込む */
export function paletteItems(tasks: TaskRow[], query: string, pendingApproval = false, withStart = false, canComplete = false, hasConflict = false): PaletteItem[] {
  const q = query.trim().toLowerCase();
  const hit = (s: string) => !q || s.toLowerCase().includes(q);
  // 完了・破棄済みも検索の対象にする。入力が無いときは一覧が長くならないよう生きているものだけ
  const live = q ? tasks : tasks.filter((t) => t.status !== 'completed' && t.status !== 'aborted' && t.status !== 'discarded');
  const extra: PaletteItem[] = [
    ...(canComplete ? [{ key: 'complete', group: '操作', label: '完了にする', action: 'complete' } as PaletteItem] : []),
    ...(hasConflict ? CONFLICT_ACTIONS : []),
    ...(pendingApproval ? [{ key: 'approve', group: '操作', label: '設定を承認', action: 'approve' } as PaletteItem] : []),
  ];
  const actions = [...extra, ...ACTIONS];
  const start: PaletteItem[] = withStart && q ? [{ key: 'start', group: '操作', label: `「${query.trim()}」で開始`, action: 'compose', prompt: query.trim() }] : [];
  // 並びは状態の順（要対応→競合→入力待ち→作業中→停止→完了→Discard 済み）。同じ状態は更新が新しい順
  const taskItems = live
    .filter((t) => hit(t.title))
    .sort((a, b) => TASK_STATUS_ORDER.indexOf(statusKeyOf(a)) - TASK_STATUS_ORDER.indexOf(statusKeyOf(b)) || b.updatedAt.localeCompare(a.updatedAt))
    .map((t): PaletteItem => ({ key: t.id, group: 'タスク', label: t.title, href: taskHref(t.id), hint: stateLabel(t.state, t.status), state: statusKeyOf(t) }));
  // 入力が操作名に当たるもの（例「完了」→「完了にする」）は「で開始」より先に出す
  const matched = actions.filter((a) => hit(a.label));
  const first = q ? matched.filter((a) => a.key === 'complete' || a.key.startsWith('conflict-')) : [];
  return [...first, ...start, ...matched.filter((a) => !first.includes(a)), ...taskItems];
}

const ICON = { new: Plus, stats: BarChart3, workspaces: FolderGit2, settings: Settings, agents: Bot, rescan: RefreshCw, keys: Keyboard, approve: ShieldCheck, complete: CircleCheck, start: Plus } as const;

export function CommandPalette({ tasks, pendingApproval = false, canComplete = false, hasConflict = false, onClose, onPick }: { tasks: TaskRow[]; pendingApproval?: boolean; canComplete?: boolean; hasConflict?: boolean; onClose: () => void; onPick: (item: PaletteItem) => void }) {
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const items = paletteItems(tasks, q, pendingApproval, true, canComplete, hasConflict);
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
          const heading = i === 0 || items[i - 1].group !== it.group;
          return (
            <Fragment key={it.key}>
              {heading && <li role="presentation" className="heading" data-testid="cmdk-heading">{it.group}</li>}
              <li role="option" aria-selected={i === idx} className={i === idx ? 'active' : undefined} onMouseDown={(e) => { e.preventDefault(); onPick(it); }}>
                {Icon && <Icon aria-hidden="true" />}
                {it.state && <span className="st" data-task-status={it.state} style={{ color: `var(--status-${it.state})` }}><TaskStatusIcon state={it.state} /></span>}
                <span className="label">{it.label}</span>
                {it.hint && (it.group === '操作' ? <Kbd>{it.hint}</Kbd> : <span className="meta">{it.hint}</span>)}
              </li>
            </Fragment>
          );
        })}
        {items.length === 0 && <li className="empty">一致するものがありません</li>}
      </ul>
    </Modal>
  );
}
