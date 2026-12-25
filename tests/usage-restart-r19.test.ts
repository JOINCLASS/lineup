// r19 E1: 「起動し直す」をまたぐ使用量。Claude は前の分を消さず、Codex・Gemini は起動し直した後も数える
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { aggregateStats } from '../src/server/statsAggregate';
import { bindUsageSession, claudeProjectDirName, computeTaskUsage } from '../src/server/tokenUsage';
import type { Task } from '../src/shared/task';

const LAUNCH = Date.parse('2026-01-01T00:10:00Z');
const RESTART = Date.parse('2026-01-01T00:30:00Z');
const END = Date.parse('2026-01-01T01:00:00Z');
const dir = () => realpathSync(mkdtempSync(join(tmpdir(), 'wb-r19-')));
const iso = (ms: number) => new Date(ms).toISOString();

const mk = (o: Partial<Task>): Task => ({
  id: 't1', title: 't', prompt: 'p', kind: '機能追加', agentKind: 'claude', model: 'haiku', baseBranch: 'main',
  workspaceId: 'w1', status: 'active', createdAt: iso(LAUNCH), updatedAt: iso(LAUNCH), ...o,
});
const usage = (t: Task, work: string, home: string, price: { input: number; output: number; currency: string }) =>
  computeTaskUsage(t, { workdir: work, startMs: LAUNCH, endMs: END, price, homeDir: home });

function claudeFile(home: string, work: string, id: string, turns: number[]): void {
  const d = join(home, '.claude', 'projects', claudeProjectDirName(work));
  mkdirSync(d, { recursive: true });
  const rows = turns.map((t) => ({ timestamp: iso(t), message: { model: 'haiku', usage: { input_tokens: 10000, output_tokens: 2000 } } }));
  writeFileSync(join(d, `${id}.jsonl`), rows.map((r) => JSON.stringify(r)).join('\n'));
}

function codexFile(home: string, work: string, name: string, start: number): string {
  const d = join(home, '.codex', 'sessions', '2026', '01', '01');
  mkdirSync(d, { recursive: true });
  const ts = iso(start + 1000);
  const rows = [
    { type: 'session_meta', timestamp: iso(start), payload: { cwd: work } },
    { type: 'turn_context', timestamp: ts, payload: { cwd: work, model: 'gpt-5' } },
    { type: 'event_msg', timestamp: ts, payload: { type: 'token_count', info: { last_token_usage: { input_tokens: 12000, cached_input_tokens: 2000, output_tokens: 2000 } } } },
    { type: 'turn_context', timestamp: iso(start + 2000), payload: { cwd: work, model: 'gpt-5' } },
  ];
  const f = join(d, name + '.jsonl');
  writeFileSync(f, rows.map((r) => JSON.stringify(r)).join('\n'));
  return f;
}

function geminiFile(home: string, work: string, name: string, start: number, msgs: number): string {
  const chats = join(home, '.gemini', 'tmp', createHash('sha256').update(work).digest('hex'), 'chats');
  mkdirSync(chats, { recursive: true });
  const messages = Array.from({ length: msgs }, (_, i) => ({ timestamp: iso(start + 1000 * (i + 1)), model: 'gemini-2.5-pro', tokens: { input: 12000, cached: 2000, output: 2000 } }));
  const f = join(chats, name + '.json');
  writeFileSync(f, JSON.stringify({ startTime: iso(start), messages }));
  return join(realpathSync(chats), name + '.json');
}

const statsCost = (t: Task, amount: number | undefined) =>
  aggregateStats([{ ...t, status: 'completed', metrics: { durationMs: 1, extraPrompts: 0, verifyResult: 'passed', verifyRuns: 1, outcome: 'done', filesChanged: 1, linesAdded: 1, linesDeleted: 0, tokens: null, cost: amount === undefined ? null : { amount, currency: 'USD' } } } as Task], 1)[0].avgCost?.amount;

describe('起動し直しをまたぐ使用量（r19 E1）', () => {
  test('Claude: 起動前の分が消えず合計が $0.06', async () => {
    const home = dir();
    const work = join(dir(), 'ws');
    // haiku: 1 指示 $0.02（入力 10k・出力 2k）。起動前 1 指示、起動し直し後 2 指示
    const price = { input: 1, output: 5, currency: 'USD' };
    claudeFile(home, work, 'old', [LAUNCH + 1000]);
    claudeFile(home, work, 'new', [RESTART + 1000, RESTART + 2000]);
    const t = mk({ sessionIds: ['old'], sessionId: 'new' } as Partial<Task>);
    const u = await usage(t, work, home, price);
    expect(u.cost?.amount).toBeCloseTo(0.06, 6);
    const one = await usage(mk({ sessionId: 'old' }), work, home, price);
    expect(one.cost?.amount).toBeCloseTo(0.02, 6);
    expect(statsCost(t, u.cost?.amount)).toBe(0.06);
  });

  test('Codex: 起動し直した後の使用量も加算され $0.09825', async () => {
    const home = dir();
    const work = join(dir(), 'ws');
    const first = codexFile(home, work, 'a', LAUNCH + 500);
    codexFile(home, work, 'a2', LAUNCH + 600); // 同じ時刻帯の手起動は混ざらない
    const second = codexFile(home, work, 'b', RESTART + 500);
    const price = { input: 1.25, output: 10, currency: 'USD' };
    // 起動し直し前: 1 指示、後: 2 指示 → 3 指示分
    const second2 = second; // 起動し直し後のファイルは 2 指示分にする
    const lines = (await import('node:fs')).readFileSync(second2, 'utf8').split('\n');
    const tc = JSON.parse(lines[2]);
    writeFileSync(second2, [...lines, JSON.stringify({ ...tc, timestamp: iso(RESTART + 3000) })].join('\n'));
    const base = mk({ agentKind: 'codex', model: 'gpt-5', usageSession: first, launchRecord: { taskId: 't1', agentKind: 'codex', launchedAtMs: LAUNCH, workdir: work } });
    // 起動し直し直後（ファイル未結び付け）: 前の分は残る
    const restarted = { ...base, usageSessions: [first], usageSession: undefined, launchRecord: { ...base.launchRecord!, launchedAtMs: RESTART } } as Task;
    expect((await usage(restarted, work, home, price)).cost?.amount).toBeCloseTo(0.03275, 6);
    const ref = await bindUsageSession(restarted, { workdir: work, homeDir: home });
    expect(ref).toBe(second);
    const t = { ...restarted, usageSession: ref } as Task;
    const u = await usage(t, work, home, price);
    expect(u.cost?.amount).toBeCloseTo(0.09825, 6);
    expect(statsCost(t, u.cost?.amount)).toBe(0.0983);
  });

  test('Gemini: 起動し直した後の使用量も加算され $0.09825', async () => {
    const home = dir();
    const work = join(dir(), 'ws');
    const first = geminiFile(home, work, 'a', LAUNCH + 500, 1);
    const second = geminiFile(home, work, 'b', RESTART + 500, 2);
    const price = { input: 1.25, output: 10, currency: 'USD' };
    const base = mk({ agentKind: 'gemini', model: 'gemini-2.5-pro', launchRecord: { taskId: 't1', agentKind: 'gemini', launchedAtMs: RESTART, workdir: work }, usageSessions: [first] } as Partial<Task>);
    const ref = await bindUsageSession(base, { workdir: work, homeDir: home });
    expect(ref).toBe(second);
    const t = { ...base, usageSession: ref } as Task;
    const u = await usage(t, work, home, price);
    expect(u.cost?.amount).toBeCloseTo(0.09825, 6);
    expect(statsCost(t, u.cost?.amount)).toBe(0.0983);
  });
});
