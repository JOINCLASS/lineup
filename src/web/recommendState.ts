import type { StatsRow } from './statsViewState';

export interface Recommended { agentKind: string; model: string }
interface RecApi {
  statsModels: (kind?: string) => Promise<StatsRow[]>;
  statsRecommend: (kind: string) => Promise<{ recommendation?: { agentKind: string; model: string } | null }>;
}

/** 種類ごとの実績と推奨を取る。ホームと浮く入力欄で同じ関数を使い、同じ推奨を出す（FR-6） */
export async function loadRecommendation(api: RecApi, kind: string): Promise<{ stats: StatsRow[]; rec: Recommended | null }> {
  const [stats, r] = await Promise.all([
    api.statsModels(kind).catch((): StatsRow[] => []),
    api.statsRecommend(kind).catch(() => null),
  ]);
  const result = { stats, rec: r?.recommendation ? { agentKind: r.recommendation.agentKind, model: r.recommendation.model } : null };
  recCache.set(kind, result);
  return result;
}

export interface KindRecommendation { stats: StatsRow[]; rec: Recommended | null }
const recCache = new Map<string, KindRecommendation>();

/** 前に取った種類ごとの推奨。開いた瞬間に前回の推奨で描き、取り直した値で上書きする */
export const cachedRecommendation = (kind: string): KindRecommendation | undefined => recCache.get(kind);

/** テスト用 */
export function resetRecommendationCache(): void { recCache.clear(); }
