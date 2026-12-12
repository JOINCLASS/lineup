// T2: workbench.config.json のタスク関連設定。承認済み（trusted）のときだけ反映する。
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const DEFAULT_TASK_KINDS = ['不具合修正', '機能追加', 'リファクタ', 'テスト追加', '調査', 'ドキュメント'];
export const DEFAULT_MAX_CONCURRENT_TASKS = 4;
/** モデル名に使える文字（引数配列で渡すが、先頭 - や特殊文字は拒否する） */
export const MODEL_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]*$/;

export interface ModelEntry {
  agentKind: string;
  model: string;
  label: string;
  effort?: string;
  description?: string;
}

export interface TaskConfig {
  models: ModelEntry[];
  taskKinds: string[];
  maxConcurrentTasks: number;
  verifyCommands: string[];
  allowCustomModel: boolean;
  warnings: string[];
}

/** 設定に含まれるタスク関連キー。承認の要否判定にも使う */
export const TASK_CONFIG_KEYS = ['models', 'taskKinds', 'maxConcurrentTasks', 'verifyCommands', 'allowCustomModel'] as const;

const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const strList = (v: unknown): string[] | null => (Array.isArray(v) && v.every(isStr) ? v.map((s: string) => s.trim()) : null);

export function loadTaskConfig(repo: string, trusted = true): TaskConfig {
  const out: TaskConfig = {
    models: [],
    taskKinds: [...DEFAULT_TASK_KINDS],
    maxConcurrentTasks: DEFAULT_MAX_CONCURRENT_TASKS,
    verifyCommands: [],
    allowCustomModel: false,
    warnings: [],
  };
  if (!trusted) return out;
  let j: Record<string, unknown>;
  try {
    const p = JSON.parse(readFileSync(join(repo, 'workbench.config.json'), 'utf8'));
    if (!p || typeof p !== 'object' || Array.isArray(p)) return out;
    j = p;
  } catch {
    return out;
  }
  const warn = (k: string, why: string) => out.warnings.push(`${k}: ${why}。既定値を使う`);

  if (j.models !== undefined) {
    if (!Array.isArray(j.models)) warn('models', '配列で指定する');
    else {
      for (const m of j.models as Array<Record<string, unknown>>) {
        if (!m || !isStr(m.agentKind) || !isStr(m.model) || !MODEL_NAME_RE.test(m.model)) {
          out.warnings.push('models: agentKind と有効な model が無い項目を無視した');
          continue;
        }
        out.models.push({
          agentKind: m.agentKind,
          model: m.model,
          label: isStr(m.label) ? m.label : m.model,
          ...(isStr(m.effort) ? { effort: m.effort } : {}),
          ...(typeof m.description === 'string' ? { description: m.description } : {}),
        });
      }
    }
  }
  if (j.taskKinds !== undefined) {
    const l = strList(j.taskKinds);
    if (l && l.length > 0) out.taskKinds = l;
    else warn('taskKinds', '空でない文字列の配列で指定する');
  }
  if (j.maxConcurrentTasks !== undefined) {
    const n = j.maxConcurrentTasks;
    if (typeof n === 'number' && Number.isInteger(n) && n >= 1) out.maxConcurrentTasks = n;
    else warn('maxConcurrentTasks', '1 以上の整数で指定する');
  }
  if (j.verifyCommands !== undefined) {
    const l = strList(j.verifyCommands);
    if (l) out.verifyCommands = l;
    else warn('verifyCommands', '文字列の配列で指定する');
  }
  if (j.allowCustomModel !== undefined) {
    if (typeof j.allowCustomModel === 'boolean') out.allowCustomModel = j.allowCustomModel;
    else warn('allowCustomModel', 'true / false で指定する');
  }
  return out;
}
