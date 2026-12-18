/** 推奨関数（純粋関数）。推奨の決め方はここに集約する */
import { isVerifyExempt } from '../shared/stats';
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

/** 何で比べたか */
export type RecommendBasis = 'cost' | 'tokens' | 'duration';

/** 推奨の対象から外した候補と理由 */
export interface ExcludedCandidate {
  agentKind: string;
  model: string;
  reason: string;
}

export type RecommendResult =
  | { recommendation: Recommendation; reason: null; basis?: RecommendBasis; excluded?: ExcludedCandidate[] }
  | { recommendation: null; reason: string; basis?: null; excluded?: ExcludedCandidate[] };

const tokenTotal = (r: StatsRow): number => {
  const t = r.avgTokens!;
  return t.input + t.output + (t.cacheRead ?? 0) + (t.cacheWrite ?? 0);
};

/**
 * 比較指標を全候補で揃える: 費用が分かる候補が1つでもあれば費用、無ければトークン、それも無ければ作業時間。
 * 指標が分からない候補は推奨対象から外し、理由を返す。通貨が混在するときは費用で比べない。
 */
function pickBasis(cands: StatsRow[]): { basis: RecommendBasis; metric: (r: StatsRow) => number; known: (r: StatsRow) => boolean; unknown: string } {
  const costs = cands.filter((r) => r.avgCost);
  if (costs.length && new Set(costs.map((r) => r.avgCost!.currency)).size === 1) {
    return { basis: 'cost', metric: (r) => r.avgCost!.amount, known: (r) => !!r.avgCost, unknown: '費用不明（価格未設定または使用量が取れない）' };
  }
  if (cands.some((r) => r.avgTokens)) {
    return { basis: 'tokens', metric: tokenTotal, known: (r) => !!r.avgTokens, unknown: 'トークン不明（使用量が取れない）' };
  }
  return { basis: 'duration', metric: (r) => r.avgDurationMs!, known: (r) => r.avgDurationMs != null, unknown: '作業時間不明' };
}

export function recommend(rows: StatsRow[], kind: string, config: Partial<StatsConfig> = {}): RecommendResult {
  const c = { ...DEFAULT_STATS_CONFIG, ...config };
  const mine = rows.filter((r) => r.kind === kind);
  if (!mine.length) return { recommendation: null, reason: '実績がありません', basis: null, excluded: [] };
  const enough = mine.filter((r) => r.count >= c.minCount);
  if (!enough.length) return { recommendation: null, reason: `件数不足（各組み合わせ ${c.minCount} 件未満）`, basis: null, excluded: [] };
  const cands = enough.filter(
    (r) => r.completionRate >= c.minCompletionRate && (isVerifyExempt(r) || (r.passRate != null && r.passRate >= c.minPassRate)),
  );
  if (!cands.length) {
    return {
      recommendation: null,
      reason: `基準未満（完了率 ${c.minCompletionRate} 以上かつ検証合格率 ${c.minPassRate} 以上の組み合わせがありません）`,
      basis: null,
      excluded: [],
    };
  }
  const { basis, metric, known, unknown } = pickBasis(cands);
  const usable = cands.filter(known);
  const excluded = cands.filter((r) => !known(r)).map((r) => ({ agentKind: r.agentKind, model: r.model, reason: unknown }));
  if (!usable.length) return { recommendation: null, reason: `${unknown}の候補のみです`, basis: null, excluded };
  const best = usable.reduce((a, b) => (metric(b) < metric(a) ? b : a));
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
    basis,
    excluded,
  };
}
