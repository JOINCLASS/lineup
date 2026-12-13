import type { createApi } from './api';
import { errorMessage } from './errors';
import { taskHref } from './taskListState';
import { allowsCliDefault, CLI_DEFAULT_MODEL_LABEL, effectiveModels } from '../shared/models';

import { recommendLine, type RecommendResult } from './statsViewState';

type Api =ReturnType<typeof createApi>;

export interface ModelOption { agentKind: string; model: string; label: string; effort?: string; description?: string }
export interface KindOption { id: string; label: string; installed: boolean; reason?: string }
export interface TaskOptions {
  models: ModelOption[];
  taskKinds: string[];
  verifyCommands: string[];
  allowCustomModel: boolean;
  maxConcurrentTasks: number;
  kinds: KindOption[];
}

export interface TaskForm {
  title: string;
  prompt: string;
  kind: string;
  agentKind: string;
  model: string;
  customModel: string;
  baseBranch: string;
  verifyCommand: string;
}

/** 設定の一覧（空なら既定一覧）に、モデル必須でない種別なら「CLI の既定モデル」（model が空）を末尾に足す */
export function modelsFor(o: TaskOptions, agentKind: string): ModelOption[] {
  const list: ModelOption[] = effectiveModels(o.models).filter((m) => m.agentKind === agentKind);
  return allowsCliDefault(agentKind) ? [...list, { agentKind, model: '', label: CLI_DEFAULT_MODEL_LABEL }] : list;
}

/** 導入済みの最初の種別と、そのモデルを初期選択にする */
export function emptyForm(o: TaskOptions, baseBranch: string): TaskForm {
  const agentKind = (o.kinds.find((k) => k.installed) ?? o.kinds[0])?.id ?? '';
  return {
    title: '', prompt: '', kind: o.taskKinds[0] ?? '', agentKind,
    model: modelsFor(o, agentKind)[0]?.model ?? '', customModel: '', baseBranch, verifyCommand: '',
  };
}

/** 種別を変えたらモデルを新しい種別の先頭へ戻す */
export function withAgentKind(o: TaskOptions, f: TaskForm, agentKind: string): TaskForm {
  return { ...f, agentKind, model: modelsFor(o, agentKind)[0]?.model ?? '', customModel: '' };
}

/** 推奨があり、導入済みの種別かつ一覧にあるモデルなら、種別・モデルを初期選択にする。無ければ変えない */
export function applyRecommendation(o: TaskOptions, f: TaskForm, r: RecommendResult): TaskForm {
  const rec = r.recommendation;
  if (!rec) return f;
  if (!o.kinds.find((k) => k.id === rec.agentKind)?.installed) return f;
  if (!modelsFor(o, rec.agentKind).some((m) => m.model === rec.model)) return f;
  return { ...f, agentKind: rec.agentKind, model: rec.model, customModel: '' };
}

/** 推奨の根拠 1 行（または理由） */
export function recommendText(o: TaskOptions, r: RecommendResult): string {
  return recommendLine(r, (agentKind, model) => modelsFor(o, agentKind).find((m) => m.model === model)?.label ?? model);
}

export type SubmitResult = { ok: true; href: string } | { ok: false; error: string };

export async function submitTask(api: Api, f: TaskForm): Promise<SubmitResult> {
  const model = f.customModel.trim() || f.model;
  try {
    const t = await api.createTask({
      title: f.title, prompt: f.prompt, kind: f.kind, agentKind: f.agentKind, model, baseBranch: f.baseBranch,
      ...(f.verifyCommand ? { verifyCommand: f.verifyCommand } : {}),
    });
    return { ok: true, href: taskHref(t.id) };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export async function saveMaxConcurrent(api: Api, n: number): Promise<number> {
  return (await api.setTaskLimit(n)).maxConcurrentTasks;
}
