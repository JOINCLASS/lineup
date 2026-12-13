// Agent 種別から頭文字バッジの文字と :root の色変数名を返す。
const LETTERS: Record<string, string> = { claude: 'C', gemini: 'G', aider: 'A', codex: 'X', ollama: 'O' };

export const KNOWN_AGENT_KINDS = Object.keys(LETTERS);

export function agentBadge(kind: string): { letter: string; colorVar: string } {
  const known = Object.prototype.hasOwnProperty.call(LETTERS, kind);
  return known ? { letter: LETTERS[kind], colorVar: `--agent-${kind}` } : { letter: '?', colorVar: '--agent-unknown' };
}
