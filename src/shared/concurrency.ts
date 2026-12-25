// 同時実行数の計数（画面とサーバが共用）。status が active か conflict（解消済み）で Agent が動いているタスクを数える
export interface ConcurrencyItem {
  status: string;
  /** Agent のプロセスが動いている */
  running: boolean;
}

export const countConcurrent = (items: readonly ConcurrencyItem[]): number =>
  items.filter((i) => (i.status === 'active' || i.status === 'conflict') && i.running).length;

export interface ConcurrencyBreakdown {
  working: number;
  waiting: number;
  attention: number;
  conflict: number;
}

/** 数え上げの入力。state は一覧の状態（working・waiting・attention・stopped…） */
export interface ConcurrencyRow extends ConcurrencyItem {
  state?: string;
}

/**
 * 同時実行の数と内訳（1 つの関数・1 つの状態から作る。数 = 内訳の和）。
 * 数える対象は countConcurrent と同じ。未解消の競合は「競合」、動いている active は状態で振り分ける
 */
export function concurrencySnapshot(rows: readonly ConcurrencyRow[]): { running: number; breakdown: ConcurrencyBreakdown } {
  const breakdown: ConcurrencyBreakdown = { working: 0, waiting: 0, attention: 0, conflict: 0 };
  for (const r of rows) {
    if (!((r.status === 'active' || r.status === 'conflict') && r.running)) continue;
    if (r.status === 'conflict') breakdown.conflict++;
    else if (r.state === 'waiting' || r.state === 'attention') breakdown[r.state]++;
    else breakdown.working++;
  }
  return { running: countConcurrent(rows), breakdown };
}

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

/** 表示の書式。入力欄・サイドバーなど全ての表示がこれを使う */
export const concurrencyLabel = (running: number, limit: number): string => `同時実行 ${running} / ${limit}`;

/** title 用: 「同時実行 n / 上限（作業中 a・入力待ち b・要対応 c）」 */
export const concurrencyTitle = (running: number, limit: number, bd: { working: number; waiting: number; attention: number; conflict?: number }): string =>
  `${concurrencyLabel(running, limit)}（作業中 ${bd.working}・入力待ち ${bd.waiting}・要対応 ${bd.attention}${bd.conflict === undefined ? '' : `・競合 ${bd.conflict}`}）`;

/**
 * タスクの Agent が動いているか（サーバの算出。sessionStatus は Agent の状態、無ければ undefined）。
 * 生きた Agent が無い見本（LINEUP_DEMO）は、demoState があるタスクと競合中のタスクを動いているとみなす
 */
export const isTaskRunning = (sessionStatus: string | undefined, t: { status: string; demoState?: string; demoCost?: unknown }): boolean =>
  sessionStatus !== undefined ? sessionStatus !== 'exited' : !!t.demoState || (t.status === 'conflict' && t.demoCost !== undefined);
