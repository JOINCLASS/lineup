/** モデル選択の既定一覧と「CLI の既定モデル」（server・web で共有） */
export const CLI_DEFAULT_MODEL_LABEL = 'CLI の既定モデル';
/** モデル必須でこの選択肢を置かない種別 */
export const MODEL_REQUIRED_KINDS = ['ollama'];

export interface ModelChoice { agentKind: string; model: string; label: string; effort?: string; description?: string }

export const DEFAULT_MODELS: ModelChoice[] = [
  { agentKind: 'claude', model: 'opus', label: 'opus' },
  { agentKind: 'claude', model: 'sonnet', label: 'sonnet' },
  { agentKind: 'claude', model: 'haiku', label: 'haiku' },
  { agentKind: 'gemini', model: 'gemini-2.5-pro', label: 'gemini-2.5-pro' },
  { agentKind: 'gemini', model: 'gemini-2.5-flash', label: 'gemini-2.5-flash' },
  { agentKind: 'codex', model: 'gpt-5', label: 'gpt-5' },
  { agentKind: 'codex', model: 'gpt-5-codex', label: 'gpt-5-codex' },
];

/** 設定の models が空のときだけ既定一覧を使う */
export function effectiveModels<T extends ModelChoice>(configured: T[]): Array<T | ModelChoice> {
  return configured.length > 0 ? configured : DEFAULT_MODELS;
}

export const allowsCliDefault = (agentKind: string) => !MODEL_REQUIRED_KINDS.includes(agentKind);

/** モデル名に許す文字（server の isValidModelName と同じ規則） */
const MODEL_NAME_RULE = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,127}$/;

/** タスク作成のモデル規則。API と画面で共通に使う（空 = CLI の既定モデル） */
export function checkTaskModel(agentKind: string, model: string | undefined): { ok: true } | { ok: false; reason: string } {
  if (model === undefined || model === '') {
    return allowsCliDefault(agentKind) ? { ok: true } : { ok: false, reason: 'この種別はモデルの指定が必要' };
  }
  if (!MODEL_NAME_RULE.test(model) || model.includes('..'))
    return { ok: false, reason: `モデル名が不正: ${JSON.stringify(model)}（英数字と . _ : / @ + - のみ）` };
  return { ok: true };
}
