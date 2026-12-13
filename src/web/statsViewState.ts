import type { StatsRow } from '../server/statsAggregate';
import type { RecommendResult } from '../server/statsRecommend';

export type { StatsRow, RecommendResult };

export const filterRows = (rows: StatsRow[], kind: string): StatsRow[] => (kind ? rows.filter((r) => r.kind === kind) : rows);

export const pct = (v: number | null): string => (v == null ? '—' : `${Math.round(v * 100)}%`);

export function durationText(ms: number | null): string {
  if (ms == null) return '—';
  const s = Math.round(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)} 分 ${s % 60} 秒` : `${s} 秒`;
}

const num = (n: number) => (Math.round(n * 100) / 100).toString();

export function costText(c: { amount: number; currency: string } | null): string {
  return c ? `${num(c.amount)} ${c.currency}` : '';
}

export function tokensCostText(r: Pick<StatsRow, 'avgTokens' | 'avgCost'>): string {
  const parts: string[] = [];
  if (r.avgTokens) parts.push(`入力 ${Math.round(r.avgTokens.input)} / 出力 ${Math.round(r.avgTokens.output)}`);
  if (r.avgCost) parts.push(costText(r.avgCost));
  return parts.length ? parts.join(' / ') : '不明';
}

/** 推奨の根拠 1 行（または推奨なしの理由） */
export function recommendLine(r: RecommendResult, modelLabel: (agentKind: string, model: string) => string): string {
  if (!r.recommendation) return `推奨なし: ${r.reason}`;
  const x = r.recommendation;
  const bits = [`${x.count} 件`, `合格率 ${pct(x.passRate)}`];
  if (x.avgCost) bits.push(`平均費用 ${costText(x.avgCost)}`);
  return `推奨: ${x.agentKind} / ${modelLabel(x.agentKind, x.model)}（${bits.join('・')}）`;
}
