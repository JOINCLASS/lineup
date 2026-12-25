import { CircleAlert, CircleCheck, CirclePause, CircleSlash, CircleStop, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ComponentType, SVGProps } from 'react';

/**
 * 状態7種の統一対応表（設計書 7.6）。状態 → 文字・印・色・class はここだけで決める。
 * 一覧の行・グループ見出し・左の欄・タスク画面・Terminal のタブ・⌘K は、すべて下の部品から出す
 */
export type TaskStatusKey = 'attention' | 'conflict' | 'waiting' | 'working' | 'stopped' | 'done' | 'discarded';

/** 自作の「作業中」の印。円の線＋右半分の塗り（見本 build.py の s-working） */
export const WorkingIcon: ComponentType<SVGProps<SVGSVGElement>> = (props) => (
  <svg viewBox="0 0 14 14" {...props}>
    <circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="M7 3.5a3.5 3.5 0 0 1 0 7z" fill="currentColor" />
  </svg>
);

type StatusIcon = LucideIcon | typeof WorkingIcon;

export interface TaskStatusEntry {
  label: string;
  Icon: StatusIcon;
  /** CSS の色（workbench.css の --status-*） */
  color: string;
  /** workbench.css の色 class（.s-attention など） */
  className: string;
}

const entry = (key: TaskStatusKey, label: string, Icon: StatusIcon): TaskStatusEntry => ({
  label,
  Icon,
  color: `var(--status-${key})`,
  className: `s-${key}`,
});

/** 並び（ホームのグループ・左の欄）: 要対応 → 競合 → 入力待ち → 作業中 → 停止 → 完了 → Discard 済み */
export const TASK_STATUS_ORDER: readonly TaskStatusKey[] = ['attention', 'conflict', 'waiting', 'working', 'stopped', 'done', 'discarded'];

export const TASK_STATUS: Record<TaskStatusKey, TaskStatusEntry> = {
  attention: entry('attention', '要対応', CircleAlert),
  conflict: entry('conflict', '競合', TriangleAlert),
  waiting: entry('waiting', '入力待ち', CirclePause),
  working: entry('working', '作業中', WorkingIcon),
  stopped: entry('stopped', '停止', CircleStop),
  done: entry('done', '完了', CircleCheck),
  discarded: entry('discarded', 'Discard 済み', CircleSlash),
};

export const taskStatusOf = (key: TaskStatusKey): TaskStatusEntry => TASK_STATUS[key];

/** 印だけ（14px）。点滅・回転はさせない */
export function TaskStatusIcon({ state }: { state: TaskStatusKey }) {
  const { Icon, className } = TASK_STATUS[state];
  return <Icon className={`icon-sm ${className}`} aria-hidden="true" />;
}

/** 印＋文字。見本の `<span class="status s-x"><svg/><span class="lbl">…</span></span>` */
export function StatusBadge({ state, label: shown }: { state: TaskStatusKey; label?: string }) {
  const { label, className } = TASK_STATUS[state];
  return (
    <span className={`status ${className}`}>
      <TaskStatusIcon state={state} />
      <span className="lbl">{shown ?? label}</span>
    </span>
  );
}
