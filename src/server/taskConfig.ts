// T2: workbench.config.json のタスク関連設定。承認済み（trusted）のときだけ反映する。
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_MODELS } from '../shared/models';
import { DEFAULT_STATS_CONFIG, type ModelPrice, type StatsConfig } from '../shared/task';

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
  price?: ModelPrice;
  /** 課金形態。設定から読んだ項目には resolveBilling で解決済みの値が入る */
  billing?: Billing;
  /** 契約プラン名（任意、1〜64 文字） */
  plan?: string;
}

export type Billing = 'subscription' | 'api';
export const BILLINGS: Billing[] = ['subscription', 'api'];
export const PLAN_MAX_LENGTH = 64;

/** billing の既定解決（唯一の場所）: 明示指定 > 単価あり=api > subscription */
export function resolveBilling(e: { billing?: Billing; price?: ModelPrice }): Billing {
  return e.billing ?? (e.price ? 'api' : 'subscription');
}

/** 実績確定時の費用。subscription は cost を null にし、単価があれば API 換算を別に持つ。api は従来どおり */
export function settleCost(
  usageCost: { amount: number; currency: string } | null,
  billing: Billing,
): { cost: { amount: number; currency: string } | null; apiEquivalentCost?: { amount: number; currency: string } | null } {
  return billing === 'subscription' ? { cost: null, apiEquivalentCost: usageCost } : { cost: usageCost };
}

/** Agent 定義の billing / plan の検査 */
export function validateBillingFields(e: { billing?: unknown; plan?: unknown }): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (e.billing !== undefined && !BILLINGS.includes(e.billing as Billing)) errors.push(`billing が不正: ${String(e.billing)}（${BILLINGS.join(' / ')} のいずれか）`);
  if (e.plan !== undefined && !(typeof e.plan === 'string' && e.plan.length >= 1 && e.plan.length <= PLAN_MAX_LENGTH)) {
    errors.push(`plan は 1〜${PLAN_MAX_LENGTH} 文字の文字列で指定する`);
  }
  return { ok: errors.length === 0, errors };
}

export interface TaskConfig {
  models: ModelEntry[];
  taskKinds: string[];
  maxConcurrentTasks: number;
  verifyCommands: string[];
  allowCustomModel: boolean;
  stats: StatsConfig;
  warnings: string[];
  /** 既定一覧から外した Agent とその理由（画面に出す） */
  hiddenModels?: Array<{ agentKind: string; reason: string }>;
}

export interface DetectedModels { ollama: string[] | null }
export const OLLAMA_HIDDEN_REASON = 'Ollama のサーバーに接続できないため、ローカルモデルを出せません。ollama serve で起動してから「再検出」を押してください';

/** 設定に models が無いときの既定一覧。Ollama は検出したローカルモデルから作る */
export function defaultModels(d: DetectedModels = { ollama: null }): Pick<TaskConfig, 'models' | 'hiddenModels'> {
  const models: ModelEntry[] = DEFAULT_MODELS.map((m) => ({ ...m }));
  const hiddenModels: Array<{ agentKind: string; reason: string }> = [];
  if (d.ollama && d.ollama.length > 0) for (const m of d.ollama) models.push({ agentKind: 'ollama', model: m, label: m });
  else hiddenModels.push({ agentKind: 'ollama', reason: d.ollama ? 'Ollama にローカルモデルがありません（ollama pull で入れてください）' : OLLAMA_HIDDEN_REASON });
  return { models, hiddenModels };
}

/** 設定に含まれるタスク関連キー。承認の要否判定にも使う */
export const TASK_CONFIG_KEYS = ['models', 'taskKinds', 'maxConcurrentTasks', 'verifyCommands', 'allowCustomModel', 'stats'] as const;

const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const rate = (v: unknown): v is number => num(v) && v <= 1;
const strList = (v: unknown): string[] | null => (Array.isArray(v) && v.every(isStr) ? v.map((s: string) => s.trim()) : null);

export function loadTaskConfig(repo: string, trusted = true, detected?: DetectedModels): TaskConfig {
  const c = loadRaw(repo, trusted);
  return c.models.length > 0 ? c : { ...c, ...defaultModels(detected) };
}

function loadRaw(repo: string, trusted: boolean): TaskConfig {
  const out: TaskConfig = {
    models: [],
    taskKinds: [...DEFAULT_TASK_KINDS],
    maxConcurrentTasks: DEFAULT_MAX_CONCURRENT_TASKS,
    verifyCommands: [],
    allowCustomModel: false,
    stats: { ...DEFAULT_STATS_CONFIG },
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
        const pr = m.price as Record<string, unknown> | undefined;
        const price: ModelPrice | undefined = pr && num(pr.input) && num(pr.output) && isStr(pr.currency)
          ? {
            input: pr.input, output: pr.output, currency: pr.currency,
            ...(typeof pr.cacheRead === 'number' && pr.cacheRead >= 0 ? { cacheRead: pr.cacheRead } : {}),
            ...(typeof pr.cacheWrite === 'number' && pr.cacheWrite >= 0 ? { cacheWrite: pr.cacheWrite } : {}),
          } : undefined;
        if (m.price !== undefined && !price) out.warnings.push('models: price が不正な項目は価格なしとした');
        const bp = validateBillingFields(m);
        if (!bp.ok) out.warnings.push(`models(${m.model}): ${bp.errors.join(' / ')}。該当項目は既定値を使う`);
        const billing = m.billing === 'api' || m.billing === 'subscription' ? m.billing : undefined; // 省略時の既定は resolveBilling で解決する
        out.models.push({
          agentKind: m.agentKind,
          ...(billing ? { billing } : {}),
          ...(typeof m.plan === 'string' && validateBillingFields({ plan: m.plan }).ok ? { plan: m.plan } : {}),
          model: m.model,
          label: isStr(m.label) ? m.label : m.model,
          ...(isStr(m.effort) ? { effort: m.effort } : {}),
          ...(typeof m.description === 'string' ? { description: m.description } : {}),
          ...(price ? { price } : {}),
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
  if (j.stats !== undefined) {
    const st = j.stats as Record<string, unknown>;
    if (!st || typeof st !== 'object' || Array.isArray(st)) warn('stats', 'オブジェクトで指定する');
    else {
      if (st.minCount !== undefined) {
        if (typeof st.minCount === 'number' && Number.isInteger(st.minCount) && st.minCount >= 1) out.stats.minCount = st.minCount;
        else warn('stats.minCount', '1 以上の整数で指定する');
      }
      if (st.minCompletionRate !== undefined) {
        if (rate(st.minCompletionRate)) out.stats.minCompletionRate = st.minCompletionRate;
        else warn('stats.minCompletionRate', '0〜1 の数で指定する');
      }
      if (st.minPassRate !== undefined) {
        if (rate(st.minPassRate)) out.stats.minPassRate = st.minPassRate;
        else warn('stats.minPassRate', '0〜1 の数で指定する');
      }
    }
  }
  return out;
}
