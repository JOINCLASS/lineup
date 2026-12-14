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
