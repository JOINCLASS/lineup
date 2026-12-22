/** Agent 種別 id → 表示名の対応表（web・server で共有。検出結果が来る前の表示にも使う） */
export const AGENT_NAMES: Record<string, string> = {
  claude: 'Claude Code',
  codex: 'Codex CLI',
  gemini: 'Gemini CLI',
  aider: 'Aider',
  ollama: 'Ollama',
};

export function agentDisplayName(kind: string): string {
  return Object.prototype.hasOwnProperty.call(AGENT_NAMES, kind) ? AGENT_NAMES[kind] : kind;
}

/** 設定の label も無い未知の種別を、ID のままでなく表示名にする（区切り - _ を空白にして語頭を大文字） */
export function prettyAgentName(kind: string): string {
  if (Object.prototype.hasOwnProperty.call(AGENT_NAMES, kind)) return AGENT_NAMES[kind];
  return kind.split(/[-_\s]+/).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') || kind;
}
