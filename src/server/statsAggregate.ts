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

export function aggregateStats(tasks: Task[], minCount: number): StatsRow[] {
  const groups = new Map<string, { kind: string; agentKind: string; model: string; items: NonNullable<Task['metrics']>[] }>();
  for (const t of tasks) {
    const m = t.metrics;
    if (!m) continue;
    const model = t.model || '';
    const key = JSON.stringify([t.kind, t.agentKind, model]);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { kind: t.kind, agentKind: t.agentKind, model, items: [] }));
    g.items.push(m);
  }
  const rows: StatsRow[] = [];
  for (const g of groups.values()) {
    const ms = g.items;
    const done = ms.filter((m) => m.outcome === 'done').length;
    const verified = ms.filter((m) => m.verifyResult !== 'notRun');
    const passed = verified.filter((m) => m.verifyResult === 'passed').length;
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
      avgDurationMs: mean(ms.flatMap((m) => (m.durationMs == null ? [] : [m.durationMs]))),
      avgExtraPrompts: mean(ms.flatMap((m) => (m.extraPrompts == null ? [] : [m.extraPrompts]))),
      avgTokens: toks.length ? avgTokens(toks) : null,
      avgCost: avgCostAmount == null ? null : { amount: avgCostAmount, currency: costs[0].currency },
      insufficient: ms.length < minCount,
    });
  }
  return rows;
}
