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

/** runningCount の入力。画面の一覧行（status と state）をそのまま渡せる */
export interface RunningRow {
  status: string;
  state?: string;
  conflictResolved?: boolean;
}

/**
 * Agent が動いているタスク（要対応・入力待ち・作業中）の数。画面の「Agent n / 上限」の数え方。
 * 未解消の競合と停止済みは数えず、解消済みの競合は数える
 */
export const runningCount = (rows: readonly RunningRow[]): number =>
  countConcurrent(
    rows.map((t) => ({
      status: t.status,
      running:
        (t.status === 'active' || (t.status === 'conflict' && !!t.conflictResolved)) &&
        (t.state === 'attention' || t.state === 'waiting' || t.state === 'working'),
    })),
  );
