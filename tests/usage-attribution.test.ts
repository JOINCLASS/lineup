// T3: タスク使用量はそのタスクの Agent の記録だけを数える
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { claudeProjectDirName, computeTokenUsage } from '../src/server/tokenUsage';

const T0 = Date.parse('2026-01-01T00:10:00Z');
const T1 = Date.parse('2026-01-01T00:20:00Z');
const row = (model: string | undefined, i: number, o: number) =>
  JSON.stringify({ timestamp: '2026-01-01T00:12:00Z', message: { ...(model ? { model } : {}), usage: { input_tokens: i, output_tokens: o } } });

function setup(lines: string[]) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'wb-attr-')));
  const work = '/tmp/some/shared.workspace';
  const dir = join(home, '.claude', 'projects', claudeProjectDirName(work));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'a.jsonl'), lines.join('\n'));
  return { home, work };
}
const run = (s: ReturnType<typeof setup>, model: string) =>
  computeTokenUsage({ agentKind: 'claude', model, workdir: s.work, startMs: T0, endMs: T1, homeDir: s.home });

describe('使用量の Agent 帰属', () => {
  test('同一 Workspace で起動した別 Agent の使用量はタスクに入らない', async () => {
    const s = setup([row('claude-opus-4-1', 10, 5), row('claude-sonnet-4-5', 1000, 1000)]);
    const r = await run(s, 'opus');
    expect(r.tokens).toEqual({ input: 10, output: 5, cacheRead: 0, cacheWrite: 0 });
  });
  test('そのタスクの Agent の使用量は数えられる', async () => {
    const s = setup([row('claude-opus-4-1', 10, 5), row('claude-opus-4-1', 20, 5), row(undefined, 1, 1)]);
    const r = await run(s, 'opus');
    expect(r.tokens).toEqual({ input: 31, output: 11, cacheRead: 0, cacheWrite: 0 });
  });
});
