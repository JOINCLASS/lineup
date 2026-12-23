// T3: 使用量はタスクの Agent のセッションだけから数える
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { claudeProjectDirName, computeTokenUsage } from '../src/server/tokenUsage';
import { modelMatches } from '../src/server/tokenUsageAdapters';
import { buildLaunch } from '../src/server/agents';
import { AGENT_KIND_DEFAULTS } from '../src/server/agentKinds';

const T0 = Date.parse('2026-01-01T00:10:00Z');
const T1 = Date.parse('2026-01-01T00:20:00Z');
const ts = '2026-01-01T00:12:00Z';
const work = '/tmp/some/shared.workspace';
const home = () => realpathSync(mkdtempSync(join(tmpdir(), 'wb-sess-')));
const zero = { cacheRead: 0, cacheWrite: 0 };

describe('Claude: --session-id の jsonl だけ', () => {
  const row = (i: number, o: number) => JSON.stringify({ timestamp: ts, message: { model: 'claude-opus-4-1', usage: { input_tokens: i, output_tokens: o } } });
  test('同じ Workspace の別セッション（同モデル）は混ざらない', async () => {
    const h = home();
    const dir = join(h, '.claude', 'projects', claudeProjectDirName(work));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'aaaa-1.jsonl'), row(10, 5));
    writeFileSync(join(dir, 'bbbb-2.jsonl'), row(1000, 1000));
    const r = await computeTokenUsage({ agentKind: 'claude', model: 'opus', workdir: work, startMs: T0, endMs: T1, homeDir: h, sessionId: 'aaaa-1' });
    expect(r.tokens).toEqual({ input: 10, output: 5, ...zero });
  });
  test('起動引数に --session-id <uuid> が付く', () => {
    const kind = AGENT_KIND_DEFAULTS.find((k) => k.id === 'claude')!;
    const l = buildLaunch(kind, 'hello', undefined, 'uuid-123');
    const i = l.args.indexOf('--session-id');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(l.args[i + 1]).toBe('uuid-123');
    expect(l.args.at(-1)).toBe('hello');
  });
});

describe('Codex: 起動時刻・PID', () => {
  test('起動前・別 PID のセッションは数えない', async () => {
    const h = home();
    const dir = join(h, '.codex', 'sessions', '2026', '01', '01');
    mkdirSync(dir, { recursive: true });
    const file = (name: string, pid: number, i: number, startMs: number) => {
      const p = join(dir, name);
      const meta = JSON.stringify({ type: 'session_meta', timestamp: new Date(startMs).toISOString(), payload: { cwd: work, pid } });
      const ctx = JSON.stringify({ type: 'turn_context', timestamp: ts, payload: { cwd: work, model: 'gpt-5' } });
      const tc = JSON.stringify({ type: 'event_msg', timestamp: ts, payload: { type: 'token_count', info: { last_token_usage: { input_tokens: i, output_tokens: 1 } } } });
      writeFileSync(p, [meta, ctx, tc].join('\n'));
    };
    file('mine.jsonl', 42, 10, T0 + 1000);
    file('before.jsonl', 42, 500, T0 - 600_000);
    file('otherpid.jsonl', 99, 700, T0 + 2000);
    const r = await computeTokenUsage({ agentKind: 'codex', model: 'gpt-5', workdir: work, startMs: T0, endMs: T1, homeDir: h, pid: 42, launchedAtMs: T0 });
    expect(r.tokens).toEqual({ input: 10, output: 1, ...zero });
  });
});

describe('Gemini: 別セッション（別モデル）', () => {
  test('同じ Workspace の別セッションは数えない', async () => {
    const h = home();
    const dir = join(h, '.gemini', 'tmp', createHash('sha256').update(work).digest('hex'), 'chats');
    mkdirSync(dir, { recursive: true });
    const m = (model: string, i: number) => ({ timestamp: ts, model, tokens: { input: i, output: 1, cached: 0 } });
    writeFileSync(join(dir, 'mine.json'), JSON.stringify({ messages: [m('gemini-2.5-pro', 10)] }));
    writeFileSync(join(dir, 'other.json'), JSON.stringify({ messages: [m('gemini-2.5-flash', 1000)] }));
    const r = await computeTokenUsage({ agentKind: 'gemini', model: 'gemini-2.5-pro', workdir: work, startMs: T0, endMs: T1, homeDir: h, launchedAtMs: Date.now() - 1000 }); // 記録に開始時刻が無いときはファイル作成時刻（いま）で起動記録と突き合わせる
    expect(r.tokens).toEqual({ input: 10, output: 1, ...zero });
  });
});

describe('モデル名の照合', () => {
  test('gpt-5-mini は gpt-5 に数えられない', () => {
    expect(modelMatches('gpt-5-mini', 'gpt-5')).toBe(false);
    expect(modelMatches('gpt-5', 'gpt-5')).toBe(true);
  });
  test('claude-haiku-4-5 は対応表で haiku', () => {
    expect(modelMatches('claude-haiku-4-5', 'haiku')).toBe(true);
    expect(modelMatches('claude-haiku-4-5', 'sonnet')).toBe(false);
  });
});
