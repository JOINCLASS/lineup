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
  return { stats, rec: r?.recommendation ? { agentKind: r.recommendation.agentKind, model: r.recommendation.model } : null };
}
