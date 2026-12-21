// T3: タスク使用量はそのタスクの Agent の記録だけを数える
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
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

// Codex・Gemini でも Claude と同じ規則（Agent のモデルの記録だけ数える）
describe('Codex・Gemini の帰属も同じ', () => {
  const ts = '2026-01-01T00:12:00Z';
  const work = '/tmp/some/shared.workspace';
  test('Codex: 別モデルの token_count は数えない', async () => {
    const home = realpathSync(mkdtempSync(join(tmpdir(), 'wb-attr-cx-')));
    const dir = join(home, '.codex', 'sessions', '2026', '01', '01');
    mkdirSync(dir, { recursive: true });
    const tc = (i: number, o: number) => JSON.stringify({ type: 'event_msg', timestamp: ts, payload: { type: 'token_count', info: { last_token_usage: { input_tokens: i, output_tokens: o } } } });
    const ctx = (model: string) => JSON.stringify({ type: 'turn_context', timestamp: ts, payload: { cwd: work, model } });
    writeFileSync(join(dir, 'a.jsonl'), [ctx('gpt-5'), tc(10, 5), ctx('gpt-4o'), tc(1000, 1000)].join('\n'));
    const r = await computeTokenUsage({ agentKind: 'codex', model: 'gpt-5', workdir: work, startMs: T0, endMs: T1, homeDir: home });
    expect(r.tokens).toEqual({ input: 10, output: 5, cacheRead: 0, cacheWrite: 0 });
  });
  test('Gemini: 別モデルのメッセージは数えない', async () => {
    const home = realpathSync(mkdtempSync(join(tmpdir(), 'wb-attr-gm-')));
    const dir = join(home, '.gemini', 'tmp', createHash('sha256').update(work).digest('hex'), 'chats');
    mkdirSync(dir, { recursive: true });
    const m = (model: string, i: number, o: number) => ({ timestamp: ts, model, tokens: { input: i, output: o, cached: 0 } });
    writeFileSync(join(dir, 'a.json'), JSON.stringify({ messages: [m('gemini-2.5-pro', 10, 5), m('gemini-2.5-flash', 1000, 1000)] }));
    const r = await computeTokenUsage({ agentKind: 'gemini', model: 'gemini-2.5-pro', workdir: work, startMs: T0, endMs: T1, homeDir: home });
    expect(r.tokens).toEqual({ input: 10, output: 5, cacheRead: 0, cacheWrite: 0 });
  });
});
