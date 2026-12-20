// 同時実行数の計数（画面とサーバが共用）。status が active か conflict（解消済み）で Agent が動いているタスクを数える
export interface ConcurrencyItem {
  status: string;
  /** Agent のプロセスが動いている */
  running: boolean;
}

export const countConcurrent = (items: readonly ConcurrencyItem[]): number =>
  items.filter((i) => (i.status === 'active' || i.status === 'conflict') && i.running).length;

/** 上限に達しているか（達していれば新しいタスクは拒否） */
export const atConcurrencyLimit = (count: number, limit: number): boolean => count >= limit;
