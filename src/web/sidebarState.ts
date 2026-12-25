import { runningCount } from '../shared/concurrency';
import type { TaskStatusKey } from './taskStatus';
import { paidCost, type TaskRow } from './taskListState';
import type { CostDisplayProps } from './components/CostDisplay';

/** 左の欄に出す状態（設計書 2.2）。停止・完了・Discard 済みは出さない */
export type SideStatus = Extract<TaskStatusKey, 'attention' | 'conflict' | 'waiting' | 'working'>;

/** タスクの記録と一覧の状態から、左の欄用の状態を決める。出さないものは null */
export function sideStatusOf(t: Pick<TaskRow, 'status' | 'state'> & { conflictResolved?: boolean }): SideStatus | null {
  // 競合を解消して merge を確定済み: Agent が動いていればその状態、止まっていれば「Merge 待ち」（要対応の群。「入力待ち」「停止」とは言わない）
  if (t.status === 'conflict' && t.conflictResolved) return t.state === 'attention' || t.state === 'working' ? t.state : 'conflict';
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
export { runningCount };

/** 同時実行の内訳（title 用）: 生きている Agent の作業中・入力待ち・要対応の件数 */
export function concurrencyBreakdown(tasks: TaskRow[]): { working: number; waiting: number; attention: number; conflict: number } {
  const b = { working: 0, waiting: 0, attention: 0, conflict: 0 };
  for (const t of tasks) {
    if (runningCount([t]) !== 1) continue;
    if (t.status === 'conflict') b.conflict++;
    else if (t.state === 'working' || t.state === 'waiting' || t.state === 'attention') b[t.state]++;
  }
  return b;
}

/** 今日作った定額タスクの API 換算の合計（参考。費用には含めない）。無ければ null */
export function todayEquivalent(tasks: TaskRow[], now = new Date()): number | null {
  const day = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const xs = tasks.flatMap((t) => {
    const paid = paidCost(t)?.amount;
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
    const amount = paidCost(t)?.amount;
    const created = new Date(t.createdAt);
    return typeof amount === 'number' && !Number.isNaN(created.getTime()) && day(created) === day(now) ? [amount] : [];
  });
  return costs.length ? costs.reduce((a, b) => a + b, 0) : null;
}

/** 下の帯「今日」の費用表示の入力（CostDisplay に渡す）。main は費用・API 換算・単価不明のいずれか、費用と定額が両方あれば定額を eq に */
export function todayCostDisplay(tasks: TaskRow[], now = new Date()): { main: CostDisplayProps | null; eq: CostDisplayProps | null } {
  const day = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const today = tasks.filter((t) => { const c = new Date(t.createdAt); return !Number.isNaN(c.getTime()) && day(c) === day(now); });
  const paid = todayCost(tasks, now);
  const eqAmount = todayEquivalent(tasks, now);
  const usd = (amount: number) => ({ amount, currency: 'USD' });
  const eq: CostDisplayProps | null = eqAmount === null ? null : { billing: 'subscription', apiEquivalent: usd(eqAmount), compact: true };
  if (paid !== null) {
    const onlyDefault = today.filter((t) => paidCost(t)).every((t) => t.costSource === 'default');
    return { main: { cost: usd(paid), billing: 'api', ...(onlyDefault ? { source: 'default' as const } : {}), compact: true }, eq };
  }
  if (eq) return { main: eq, eq: null };
  if (today.some((t) => t.billing === 'unknown')) return { main: { billing: 'unknown', source: 'unknown', compact: true }, eq: null };
  return { main: null, eq: null };
}
