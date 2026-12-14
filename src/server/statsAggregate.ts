/** 成績の集計（純粋関数）。metrics を持つ Task を 種類×（種別・モデル）で集計する */
import type { Task, TokenCounts } from '../shared/task';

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

export interface OverallCost {
  /** 費用が1件も無い・通貨が混在するとき null */
  totalCost: { amount: number; currency: string } | null;
  /** 費用総額 ÷ 合格件数（変更なし完了を除く）。合格 0 件・費用不明なら null */
  costPerPass: { amount: number; currency: string } | null;
  /** 集計対象の最初の作成時刻と最後の時刻（終了時刻、無ければ作成時刻） */
  period: { from: string; to: string } | null;
  /** 検証を実行した件数（未検証・Discard 済みは含めない） */
  verifiedCount: number;
  /** 検証に合格した件数（変更なし完了を除く） */
  passCount: number;
  /** passCount のうち費用が分かるもの */
  costedPassCount: number;
}

/** 全体の費用合計・合格1件あたり費用・期間（metrics を持つ Task が対象） */
export function aggregateOverall(tasks: Task[]): OverallCost {
  const items = tasks.filter((t) => t.metrics);
  if (!items.length) return { totalCost: null, costPerPass: null, period: null, verifiedCount: 0, passCount: 0, costedPassCount: 0 };
  const costs = items.flatMap((t) => (t.metrics!.cost ? [t.metrics!.cost] : []));
  const same = costs.length > 0 && costs.every((c) => c.currency === costs[0].currency);
  const totalCost = same ? { amount: costs.reduce((a, c) => a + c.amount, 0), currency: costs[0].currency } : null;
  const verifiedCount = items.filter((t) => t.metrics!.verifyResult !== 'notRun' && t.metrics!.outcome !== 'abandoned').length;
  const passedItems = items.filter((t) => t.metrics!.verifyResult === 'passed' && !t.noChanges);
  const passed = passedItems.length;
  const costedPassCount = passedItems.filter((t) => t.metrics!.cost).length;
  const costPerPass = totalCost && passed > 0 ? { amount: totalCost.amount / passed, currency: totalCost.currency } : null;
  const valid = (x: string) => Number.isFinite(Date.parse(x));
  const starts = items.map((t) => t.createdAt).filter(valid);
  const ends = items.map((t) => t.finishedAt ?? t.createdAt).filter(valid);
  const pick = (xs: string[], dir: 1 | -1) => xs.reduce((a, b) => (dir * (Date.parse(b) - Date.parse(a)) > 0 ? b : a));
  const period = starts.length && ends.length ? { from: pick(starts, -1), to: pick(ends, 1) } : null;
  return { totalCost, costPerPass, period, verifiedCount, passCount: passed, costedPassCount };
}

export function aggregateStats(tasks: Task[], minCount: number): StatsRow[] {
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
  for (const g of groups.values()) {
    const ms = g.items.map((i) => i.m);
    // 変更なし完了は件数には入れるが、完了率・合格率の分子には入れない
    const done = g.items.filter((i) => i.m.outcome === 'done' && !i.t.noChanges).length;
    const verified = ms.filter((m) => m.verifyResult !== 'notRun');
    const passed = g.items.filter((i) => i.m.verifyResult === 'passed' && !i.t.noChanges).length;
    const toks = ms.flatMap((m) => (m.tokens ? [m.tokens] : []));
    const costs = ms.flatMap((m) => (m.cost ? [m.cost] : []));
    const sameCurrency = costs.length > 0 && costs.every((c) => c.currency === costs[0].currency);
    const avgCostAmount = sameCurrency ? mean(costs.map((c) => c.amount)) : null;
    rows.push({
      kind: g.kind,
      agentKind: g.agentKind,
      model: g.model,
      count: ms.length,
      completionRate: done / ms.length,
      passRate: verified.length ? passed / verified.length : null,
      // 作業時間（作業中区間の和）を優先し、無い旧データは所要時間
      avgDurationMs: mean(
        g.items.flatMap((i) => {
          const d = i.t.workMs ?? i.m.durationMs;
          return d == null ? [] : [d];
        }),
      ),
      avgExtraPrompts: mean(ms.flatMap((m) => (m.extraPrompts == null ? [] : [m.extraPrompts]))),
      avgTokens: toks.length ? avgTokens(toks) : null,
      avgCost: avgCostAmount == null ? null : { amount: avgCostAmount, currency: costs[0].currency },
      insufficient: ms.length < minCount,
    });
  }
  return rows;
}

/** 期間（直近 days 日）に終わった（終了時刻、無ければ作成時刻）タスクだけ。days が null なら全期間 */
export function filterByPeriod<T extends Pick<Task, 'createdAt' | 'finishedAt'>>(tasks: T[], days: number | null, now = Date.now()): T[] {
  if (days == null) return tasks;
  const from = now - days * 86_400_000;
  return tasks.filter((t) => Date.parse(t.finishedAt ?? t.createdAt) >= from);
}
