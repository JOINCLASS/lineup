import type { TaskOptions } from './taskNewState';
import type { RecentLimits } from './composeState';
import type { AgentDetection } from './types';

/** 入力欄の選択肢の元（種類・Agent の検出・ブランチ）。ホームと浮く入力欄で共有し、2回目以降は開いた瞬間から前回の値で描く（12/16 CEO「タスク種類が一瞬変わる」） */
export interface ComposeBase {
  options: TaskOptions;
  detections: AgentDetection[];
  searched?: string[];
  recentLimits?: RecentLimits;
  branches: { list: string[]; current?: string };
}

interface BaseApi {
  taskOptions: () => Promise<TaskOptions>;
  agentsStatus: () => Promise<{ agents: AgentDetection[]; searched?: string[]; recentLimits?: RecentLimits }>;
  branches: () => Promise<{ branches: string[]; current?: string }>;
}

let base: ComposeBase | null = null;

export const cachedComposeBase = (): ComposeBase | null => base;

export async function loadComposeBase(api: BaseApi): Promise<ComposeBase> {
  const [o, d, b] = await Promise.all([api.taskOptions(), api.agentsStatus(), api.branches()]);
  base = { options: o, detections: d.agents, searched: d.searched, recentLimits: d.recentLimits, branches: { list: b.branches, current: b.current } };
  return base;
}

/** テスト用: 共有の値を消す */
export function resetComposeCache(): void { base = null; }
