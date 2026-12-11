// workbench.config.json からエージェント種別を読む。不正なら既定値と警告。
import { accessSync, constants, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';

export interface AgentKindDef {
  id: string;
  label: string;
  command: string;
  args: string[];
}
export interface AgentKind extends AgentKindDef {
  installed: boolean;
}

const DEFAULTS: AgentKindDef[] = [
  { id: 'claude', label: 'Claude Code', command: 'claude', args: [] },
  { id: 'gemini', label: 'Gemini CLI', command: 'gemini', args: [] },
  { id: 'aider', label: 'Aider', command: 'aider', args: [] },
  { id: 'codex', label: 'Codex CLI', command: 'codex', args: [] },
  { id: 'ollama', label: 'Ollama', command: 'ollama', args: ['run', 'llama3'] },
];

export function onPath(command: string): boolean {
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    try {
      accessSync(join(dir, command), constants.X_OK);
      return true;
    } catch {
      /* 次へ */
    }
  }
  return false;
}

export function loadConfig(repo: string): { kinds: AgentKind[]; idleSeconds: number; warnings: string[] } {
  const warnings: string[] = [];
  let defs = DEFAULTS;
  let idleSeconds = 5;
  let raw: string | undefined;
  try {
    raw = readFileSync(join(repo, 'workbench.config.json'), 'utf8');
  } catch {
    /* 無ければ既定値 */
  }
  if (raw !== undefined) {
    try {
      const j = JSON.parse(raw);
      const extra = (j.agents ?? []) as AgentKindDef[];
      if (!Array.isArray(extra) || extra.some((a) => !a || typeof a.id !== 'string' || typeof a.command !== 'string')) {
        throw new Error('agents の形式が不正');
      }
      const map = new Map(DEFAULTS.map((d) => [d.id, d]));
      for (const a of extra) map.set(a.id, { id: a.id, label: a.label ?? a.id, command: a.command, args: a.args ?? [] });
      defs = [...map.values()];
      if (typeof j.idleSeconds === 'number') idleSeconds = j.idleSeconds;
    } catch (e) {
      warnings.push(`workbench.config.json が不正のため既定値を使う: ${(e as Error).message}`);
    }
  }
  return { kinds: defs.map((d) => ({ ...d, installed: onPath(d.command) })), idleSeconds, warnings };
}
