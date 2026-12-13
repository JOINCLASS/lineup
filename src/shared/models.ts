/** モデル選択の既定一覧と「CLI の既定モデル」（server・web で共有） */
export const CLI_DEFAULT_MODEL_LABEL = 'CLI の既定モデル';
/** モデル必須でこの選択肢を置かない種別 */
export const MODEL_REQUIRED_KINDS = ['ollama'];

export interface ModelChoice { agentKind: string; model: string; label: string; effort?: string; description?: string }

export const DEFAULT_MODELS: ModelChoice[] = [
  { agentKind: 'claude', model: 'opus', label: 'opus' },
  { agentKind: 'claude', model: 'sonnet', label: 'sonnet' },
  { agentKind: 'claude', model: 'haiku', label: 'haiku' },
];

/** 設定の models が空のときだけ既定一覧を使う */
export function effectiveModels<T extends ModelChoice>(configured: T[]): Array<T | ModelChoice> {
  return configured.length > 0 ? configured : DEFAULT_MODELS;
}

export const allowsCliDefault = (agentKind: string) => !MODEL_REQUIRED_KINDS.includes(agentKind);
