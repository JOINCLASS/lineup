import type { createApi } from './api';
import { allowsCliDefault, CLI_DEFAULT_MODEL_LABEL, effectiveModels } from '../shared/models';

type Api = ReturnType<typeof createApi>;

export interface ModelOption { agentKind: string; model: string; label: string; effort?: string; description?: string; price?: { input: number; output: number; currency: string }; billing?: 'subscription' | 'api'; plan?: string }
export interface KindOption { id: string; label: string; installed: boolean; reason?: string }
export interface TaskOptions {
  models: ModelOption[];
  /** 一覧から外した Agent とその理由 */
  hiddenModels?: Array<{ agentKind: string; reason: string }>;
  taskKinds: string[];
  verifyCommands: string[];
  allowCustomModel: boolean;
  maxConcurrentTasks: number;
  stats?: { minCount: number; minPassRate: number };
  kinds: KindOption[];
}

/** 設定の一覧（空なら既定一覧）に、モデル必須でない種別なら「CLI の既定モデル」（model が空）を末尾に足す */
export function modelsFor(o: TaskOptions, agentKind: string): ModelOption[] {
  const list: ModelOption[] = effectiveModels(o.models).filter((m) => m.agentKind === agentKind);
  return allowsCliDefault(agentKind) ? [...list, { agentKind, model: '', label: CLI_DEFAULT_MODEL_LABEL }] : list;
}

export async function saveMaxConcurrent(api: Api, n: number): Promise<number> {
  return (await api.setTaskLimit(n)).maxConcurrentTasks;
}
