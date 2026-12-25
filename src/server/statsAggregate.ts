/** 成績の集計（純粋関数）。metrics を持つ Task を 種類×（種別・モデル）で集計する */
import { isNoChangeDone, summarizeStats, type StatsSummary } from '../shared/stats';
import { withDefaultPrice, type PriceSource } from '../shared/defaultPricing';
import { isFailedTask, resolveBilling, taskWorkMs, type Billing, type Task, type TokenCounts } from '../shared/task';

export interface StatsRow {
  kind: string;
  agentKind: string;
  /** 空は「CLI の既定」 */
  model: string;
  count: number;
  /** 完了/（完了＋やめる）。件数 0 は無いので常に数値 */
  completionRate: number;
  /** 検証を実行したタスクだけが分母。0 件なら null */
  passRate: number | null;
  avgDurationMs: number | null;
  avgExtraPrompts: number | null;
  avgTokens: TokenCounts | null;
  /** 通貨が混在する場合は null */
  avgCost: { amount: number; currency: string } | null;
  /** 件数が閾値未満 */
  insufficient: boolean;
  /** 画面が合算・割り算に使う shared 集計の素（古い呼び出し元では省略されうる） */
  verifiedCount?: number;
  passCount?: number;
  /** 費用が取れない・通貨混在は null */
  totalCost?: { amount: number; currency: string } | null;
  /** 変更なしで完了した件数（完了に数え、Discard・失敗に数えない） */
  noChangeCount?: number;
  /** 落ちた（終了コード ≠ 0）タスクの件数。count・完了率には入れない */
  failedCount?: number;
  /** 課金形態（集計時に billingOf を渡したときのみ） */
  billing?: Billing;
  /** 定額向け: 合格 1 件あたりの重み付きトークン。合格 0 件・トークン不明は null */
  weightedTokensPerPass?: number | null;
  /** 定額向け: 合格 1 件あたりの作業時間（ms）。合格 0 件は null */
  workMsPerPass?: number | null;
  /** 上限で停止した回数の合計（旧データは 0 扱い） */
  limitHits?: number;
  /** 定額の API 換算（参考）の合計。単価が無い・通貨混在は null。費用の合計には含めない */
  apiEquivalentCost?: { amount: number; currency: string } | null;
  /** 単価の由来（API の応答で付ける。Stats の費用表示の title と注記に使う） */
  costSource?: PriceSource;
}

/** 重み付きトークン = input + cache_creation + output + cache_read × 0.1 */
export function weightedTokens(t: TokenCounts): number {
  return t.input + (t.cacheWrite ?? 0) + t.output + (t.cacheRead ?? 0) * 0.1;
}

function sumCost(xs: Array<{ amount: number; currency: string }>): { amount: number; currency: string } | null {
  if (!xs.length || xs.some((x) => x.currency !== xs[0].currency)) return null;
  return { amount: xs.reduce((a, x) => a + x.amount, 0), currency: xs[0].currency };
}

const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function avgTokens(toks: TokenCounts[]): TokenCounts {
  return {
    input: mean(toks.map((t) => t.input))!,
    output: mean(toks.map((t) => t.output))!,
    cacheRead: mean(toks.map((t) => t.cacheRead ?? 0))!,
    cacheWrite: mean(toks.map((t) => t.cacheWrite ?? 0))!,
  };
}

export interface OverallCost extends StatsSummary {
  /** 集計対象の最初の作成時刻と最後の時刻（終了時刻、無ければ作成時刻） */
  period: { from: string; to: string } | null;
}

/** 単価が無い（unknown）タスクは費用に入れない: 集計に渡す前に metrics の費用を外す */
const withoutCost = (t: Task): Task => (t.metrics ? { ...t, metrics: { ...t.metrics, cost: null } } : t);

/** 全体の費用合計・合格率・合格1件あたり費用・期間（集計は shared/stats の summarizeStats） */
export function aggregateOverall(tasks: Task[], billingOf?: (t: Task) => Billing): OverallCost {
  const items = tasks.filter((t) => t.metrics);
  const valid = (x: string) => Number.isFinite(Date.parse(x));
  const starts = items.map((t) => t.createdAt).filter(valid);
  const ends = items.map((t) => t.finishedAt ?? t.createdAt).filter(valid);
  const pick = (xs: string[], dir: 1 | -1) => xs.reduce((a, b) => (dir * (Date.parse(b) - Date.parse(a)) > 0 ? b : a));
  const period = starts.length && ends.length ? { from: pick(starts, -1), to: pick(ends, 1) } : null;
  return { ...summarizeStats(billingOf ? items.map((t) => (billingOf(t) === 'unknown' ? withoutCost(t) : t)) : items, billingOf && ((t) => billingOf(t) === 'api')), period };
}

export function aggregateStats(tasks: Task[], minCount: number, billingOf?: (t: Task) => Billing): StatsRow[] {
  const groups = new Map<string, { kind: string; agentKind: string; model: string; items: Array<{ m: NonNullable<Task['metrics']>; t: Task }> }>();
  for (const t of tasks) {
    const m = t.metrics;
    if (!m) continue;
    const model = t.model || '';
    const key = JSON.stringify([t.kind, t.agentKind, model]);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { kind: t.kind, agentKind: t.agentKind, model, items: [] }));
    g.items.push({ m, t });
  }
  const rows: StatsRow[] = [];
  for (const all of groups.values()) {
    // 落ちたタスクは完了率・合格率・平均の分母には入れず、行と費用の合計には残す（件数は failedCount）
    const g = { ...all, items: all.items.filter((i) => !isFailedTask(i.t)) };
    const failed = all.items.filter((i) => isFailedTask(i.t));
    const ms = g.items.map((i) => i.m);
    // 変更なし完了は完了に数える（合格率の分母・分子からは summarizeStats が除く）
    const done = g.items.filter((i) => i.m.outcome === 'done').length;
    const billing = billingOf?.(all.items[0].t);
    const sm = summarizeStats(g.items.map((i) => (billing === 'unknown' ? withoutCost(i.t) : i.t)));
    const toks = ms.flatMap((m) => (m.tokens ? [m.tokens] : []));
    const workOf = (t: Task, m: NonNullable<Task['metrics']>) => t.workMs ?? taskWorkMs(t, Date.parse(t.finishedAt ?? t.createdAt)) ?? m.durationMs;
    const works = g.items.flatMap((i) => { const d = workOf(i.t, i.m); return d == null ? [] : [d]; });
    const wts = toks.map(weightedTokens);
    rows.push({
      ...(billing ? { billing } : {}),
      weightedTokensPerPass: sm.passCount > 0 && wts.length ? wts.reduce((a, b) => a + b, 0) / sm.passCount : null,
      workMsPerPass: sm.passCount > 0 && works.length ? works.reduce((a, b) => a + b, 0) / sm.passCount : null,
      limitHits: ms.reduce((a, m) => a + (m.limitHits ?? 0), 0),
      apiEquivalentCost: sumCost(ms.flatMap((m) => (m.apiEquivalentCost ? [m.apiEquivalentCost] : []))),
      kind: g.kind,
      agentKind: g.agentKind,
      model: g.model,
      count: ms.length,
      completionRate: ms.length ? done / ms.length : 0,
      passRate: sm.passRate,
      // 作業時間（作業中区間の和）を優先し、無い旧データは所要時間
      avgDurationMs: mean(
        g.items.flatMap((i) => {
          const d = i.t.workMs ?? taskWorkMs(i.t, Date.parse(i.t.finishedAt ?? i.t.createdAt)) ?? i.m.durationMs;
          return d == null ? [] : [d];
        }),
      ),
      avgExtraPrompts: mean(ms.flatMap((m) => (m.extraPrompts == null ? [] : [m.extraPrompts]))),
      avgTokens: toks.length ? avgTokens(toks) : null,
      avgCost: sm.avgCost,
      insufficient: ms.length < minCount,
      verifiedCount: sm.verifiedCount,
      passCount: sm.passCount,
      totalCost: failed.length ? summarizeStats(all.items.map((i) => (billing === 'unknown' ? withoutCost(i.t) : i.t))).totalCost : sm.totalCost,
      failedCount: failed.length,
      noChangeCount: g.items.filter((i) => isNoChangeDone(i.t)).length,
    });
  }
  return rows;
}

/** Stats と推奨の表が共通で使う集計（モデル設定から billing を決めて行を作る。保存済みの metrics をそのまま集計する） */
export function statsRowsFor(
  tasks: Task[],
  minCount: number,
  models: Array<{ agentKind: string; model: string; price?: unknown; billing?: Billing }>,
): StatsRow[] {
  const billingOf = (t: Task) => resolveBilling(withDefaultPrice(models.find((x) => x.agentKind === t.agentKind && x.model === t.model) as never, t));
  return aggregateStats(tasks, minCount, billingOf);
}

/** 期間（直近 days 日）に終わった（終了時刻、無ければ作成時刻）タスクだけ。days が null なら全期間 */
export function filterByPeriod<T extends Pick<Task, 'createdAt' | 'finishedAt'>>(tasks: T[], days: number | null, now = Date.now()): T[] {
  if (days == null) return tasks;
  const from = now - days * 86_400_000;
  return tasks.filter((t) => Date.parse(t.finishedAt ?? t.createdAt) >= from);
}
