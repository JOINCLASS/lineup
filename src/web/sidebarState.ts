import { countConcurrent } from '../shared/concurrency';
import type { TaskStatusKey } from './taskStatus';
import type { TaskRow } from './taskListState';

/** 左の欄に出す状態（設計書 2.2）。停止・完了・Discard 済みは出さない */
export type SideStatus = Extract<TaskStatusKey, 'attention' | 'conflict' | 'waiting' | 'working'>;

/** タスクの記録と一覧の状態から、左の欄用の状態を決める。出さないものは null */
export function sideStatusOf(t: Pick<TaskRow, 'status' | 'state'> & { conflictResolved?: boolean }): SideStatus | null {
  // 競合を解消して Commit 済み: 「競合」ではなく Agent の状態（止まっていれば、もう一度 Merge を待つ入力待ち）で出す
  if (t.status === 'conflict' && t.conflictResolved) return t.state === 'attention' || t.state === 'working' ? t.state : 'waiting';
  if (t.status === 'conflict') return 'conflict';
  if (t.status !== 'active') return null;
  return t.state === 'attention' || t.state === 'waiting' || t.state === 'working' ? t.state : null;
}

export interface SideGroup {
  title: string;
  /** 件数の丸を橙にする（要対応のグループ） */
  attn: boolean;
  items: { task: TaskRow; state: SideStatus }[];
}

const ATTN_ORDER: SideStatus[] = ['attention', 'conflict'];

/** 「要対応」（要対応・競合の順。ホームの一覧の要対応と同じ定義）・「入力待ち」・「作業中」。0 件のグループは作らない */
export function sideGroups(tasks: TaskRow[]): SideGroup[] {
  const live = tasks.flatMap((task) => {
    const state = sideStatusOf(task);
    return state ? [{ task, state }] : [];
  });
  const byUpdated = (a: { task: TaskRow }, b: { task: TaskRow }) => b.task.updatedAt.localeCompare(a.task.updatedAt);
  const attn = ATTN_ORDER.flatMap((s) => live.filter((x) => x.state === s).sort(byUpdated));
  const waiting = live.filter((x) => x.state === 'waiting').sort(byUpdated);
  const working = live.filter((x) => x.state === 'working').sort(byUpdated);
  return [
    { title: '要対応', attn: true, items: attn },
    { title: '入力待ち', attn: false, items: waiting },
    { title: '作業中', attn: false, items: working },
  ].filter((g) => g.items.length > 0);
}

/** Agent のプロセスが動いているタスク（要対応・入力待ち・作業中）の数。競合は Agent が止まっているので数えない */
export const runningCount = (tasks: TaskRow[]): number => countConcurrent(tasks.map((t) => {
  const s = sideStatusOf(t);
  return { status: t.status, running: s !== null && s !== 'conflict' && t.state !== 'stopped' };
}));

/** 今日作った定額タスクの API 換算の合計（参考。費用には含めない）。無ければ null */
export function todayEquivalent(tasks: TaskRow[], now = new Date()): number | null {
  const day = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const xs = tasks.flatMap((t) => {
    const paid = (t.cost ?? t.metrics?.cost)?.amount;
    const amount = t.billing === 'subscription' && typeof paid !== 'number' ? (t.apiEquivalentCost ?? t.metrics?.apiEquivalentCost)?.amount : undefined;
    const created = new Date(t.createdAt);
    return typeof amount === 'number' && !Number.isNaN(created.getTime()) && day(created) === day(now) ? [amount] : [];
  });
  return xs.length ? xs.reduce((a, b) => a + b, 0) : null;
}

/** 今日作ったタスクの費用の合計。費用が取れるタスクが 1 件も無ければ null */
export function todayCost(tasks: TaskRow[], now = new Date()): number | null {
  const day = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const costs = tasks.flatMap((t) => {
    const amount = (t.cost ?? t.metrics?.cost)?.amount;
    const created = new Date(t.createdAt);
    return typeof amount === 'number' && !Number.isNaN(created.getTime()) && day(created) === day(now) ? [amount] : [];
  });
  return costs.length ? costs.reduce((a, b) => a + b, 0) : null;
}
