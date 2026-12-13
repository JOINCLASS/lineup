/** 推奨関数（純粋関数）。推奨の決め方はここに集約する */
import { DEFAULT_STATS_CONFIG, type StatsConfig } from '../shared/task';
import type { StatsRow } from './statsAggregate';

export interface Recommendation {
  agentKind: string;
  /** 空は「CLI の既定」 */
  model: string;
  count: number;
  completionRate: number;
  passRate: number | null;
  avgCost: StatsRow['avgCost'];
  avgTokens: StatsRow['avgTokens'];
  avgDurationMs: number | null;
}

export type RecommendResult =
  | { recommendation: Recommendation; reason: null }
  | { recommendation: null; reason: string };

/** 比較キー: 費用 → トークン合計 → 作業時間。全員が持つ最初の指標で比べる */
function pickMetric(cands: StatsRow[]): (r: StatsRow) => number {
  // 費用は全員が持ち、通貨が揃っているときだけ比べる（通貨が混在ならトークンへ）
  if (cands.every((r) => r.avgCost) && new Set(cands.map((r) => r.avgCost!.currency)).size === 1) return (r) => r.avgCost!.amount;
  if (cands.every((r) => r.avgTokens)) return (r) => r.avgTokens!.input + r.avgTokens!.output;
  return (r) => r.avgDurationMs ?? Number.POSITIVE_INFINITY;
}

export function recommend(rows: StatsRow[], kind: string, config: Partial<StatsConfig> = {}): RecommendResult {
  const c = { ...DEFAULT_STATS_CONFIG, ...config };
  const mine = rows.filter((r) => r.kind === kind);
  if (!mine.length) return { recommendation: null, reason: '実績がありません' };
  const enough = mine.filter((r) => r.count >= c.minCount);
  if (!enough.length) return { recommendation: null, reason: `件数不足（各組み合わせ ${c.minCount} 件未満）` };
  const cands = enough.filter(
    (r) => r.completionRate >= c.minCompletionRate && r.passRate != null && r.passRate >= c.minPassRate,
  );
  if (!cands.length) {
    return {
      recommendation: null,
      reason: `基準未満（完了率 ${c.minCompletionRate} 以上かつ検証合格率 ${c.minPassRate} 以上の組み合わせがありません）`,
    };
  }
  const metric = pickMetric(cands);
  const best = cands.reduce((a, b) => (metric(b) < metric(a) ? b : a));
  return {
    recommendation: {
      agentKind: best.agentKind,
      model: best.model,
      count: best.count,
      completionRate: best.completionRate,
      passRate: best.passRate,
      avgCost: best.avgCost,
      avgTokens: best.avgTokens,
      avgDurationMs: best.avgDurationMs,
    },
    reason: null,
  };
}
