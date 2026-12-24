// T1: Codex・Gemini のセッションファイルを起動後に一度だけ特定してタスクへ保存し、再起動後はその ID だけで数える
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { aggregateStats } from '../src/server/statsAggregate';
import { TaskStore } from '../src/server/taskStore';
import { bindUsageSession, computeTaskUsage } from '../src/server/tokenUsage';
import type { Task } from '../src/shared/task';

const price = { input: 1.25, output: 10, currency: 'USD' };
const LAUNCH = Date.parse('2026-01-01T00:10:00Z');
const END = Date.parse('2026-01-01T01:00:00Z');
const dir = () => realpathSync(mkdtempSync(join(tmpdir(), 'wb-sid-')));

function codexSession(home: string, work: string, name: string, startMs: number, mult = 1): string {
  const d = join(home, '.codex', 'sessions', '2026', '01', '01');
  mkdirSync(d, { recursive: true });
  const ts = new Date(startMs + 1000).toISOString();
  const rows = [
    { type: 'session_meta', timestamp: new Date(startMs).toISOString(), payload: { cwd: work } },
    { type: 'turn_context', timestamp: ts, payload: { cwd: work, model: 'gpt-5' } },
    { type: 'event_msg', timestamp: ts, payload: { type: 'token_count', info: { last_token_usage: { input_tokens: 12000 * mult, cached_input_tokens: 2000 * mult, output_tokens: 2000 * mult } } } },
  ];
  const f = join(d, name + '.jsonl');
  writeFileSync(f, rows.map((r) => JSON.stringify(r)).join('\n'));
  return f;
}

const mk = (o: Partial<Task> = {}): Task => ({
  id: 't1', title: 't', prompt: 'p', kind: '機能追加', agentKind: 'codex', model: 'gpt-5', baseBranch: 'main',
  workspaceId: 'w1', status: 'active', createdAt: '2026-01-01T00:10:00Z', updatedAt: '2026-01-01T00:10:00Z', ...o,
});
const record = (work: string, id = 't1') => ({ taskId: id, agentKind: 'codex', launchedAtMs: LAUNCH, workdir: work });
const usage = (t: Task, work: string, home: string) => computeTaskUsage(t, { workdir: work, startMs: LAUNCH, endMs: END, price, homeDir: home });

describe('セッション ID の保存と集計', () => {
  test('起動後に作られたセッションを特定し、タスクの永続データへ保存する', async () => {
    const home = dir();
    const work = join(dir(), 'ws');
    const f = codexSession(home, work, 'task', LAUNCH + 500);
    const t = mk({ launchRecord: record(work) });
    const ref = await bindUsageSession(t, { workdir: work, homeDir: home });
    expect(ref).toBe(f);
    const storeDir = dir();
    new TaskStore('/repo-a', storeDir).save({ ...t, usageSession: ref });
    expect(new TaskStore('/repo-a', storeDir).get('t1')?.usageSession).toBe(f);
  });

  test('再起動後（起動一覧が空）も、保存した ID のセッションだけを数える。30 秒以内の手起動は混ざらない', async () => {
    const home = dir();
    const work = join(dir(), 'ws');
    const mine = codexSession(home, work, 'task', LAUNCH + 500);
    codexSession(home, work, 'manual', LAUNCH + 10_000, 3); // 30 秒以内の手起動
    const storeDir = dir();
    new TaskStore('/repo-a', storeDir).save(mk({ launchRecord: record(work), usageSession: mine }));
    const t = new TaskStore('/repo-a', storeDir).get('t1')!;
    const u = await usage(t, work, home);
    expect(u.cost?.amount).toBeCloseTo(0.03275, 6);
  });

  test('手起動が自分の起動より前の場合も、保存した ID だけを数える（起動時刻の窓に頼らない）', async () => {
    const home = dir();
    const work = join(dir(), 'ws');
    const mine = codexSession(home, work, 'task', LAUNCH + 500);
    codexSession(home, work, 'manual', LAUNCH + 20_000, 2);
    const t = mk({ usageSession: mine }); // 起動記録なしでも ID があれば数える
    expect((await usage(t, work, home)).cost?.amount).toBeCloseTo(0.03275, 6);
  });

  test('ID も起動記録も持たない旧データは読め、推測せず不明になる', async () => {
    const home = dir();
    const work = join(dir(), 'ws');
    codexSession(home, work, 'task', LAUNCH + 500);
    const storeDir = dir();
    new TaskStore('/repo-a', storeDir).save(mk({ launchedAtMs: LAUNCH }));
    const t = new TaskStore('/repo-a', storeDir).get('t1')!;
    expect(t.usageSession).toBeUndefined();
    expect(await usage(t, work, home)).toEqual({ tokens: null, cost: null });
    expect(await bindUsageSession(t, { workdir: work, homeDir: home })).toBeUndefined();
  });

  test('起動より前・30 秒より後のセッションは特定の対象にしない', async () => {
    const home = dir();
    const work = join(dir(), 'ws');
    codexSession(home, work, 'early', LAUNCH - 60_000);
    codexSession(home, work, 'late', LAUNCH + 45_000);
    expect(await bindUsageSession(mk({ launchRecord: record(work) }), { workdir: work, homeDir: home })).toBeUndefined();
  });

  test('Gemini も保存したセッションファイルだけを数える', async () => {
    const home = dir();
    const work = join(dir(), 'ws');
    const { createHash } = await import('node:crypto');
    const chats = join(home, '.gemini', 'tmp', createHash('sha256').update(work).digest('hex'), 'chats');
    mkdirSync(chats, { recursive: true });
    const doc = (start: number, n: number) => JSON.stringify({ startTime: new Date(start).toISOString(), messages: [{ timestamp: new Date(start + 1000).toISOString(), model: 'gemini-2.5-pro', tokens: { input: 1000 * n, output: 100 * n } }] });
    writeFileSync(join(chats, 'a.json'), doc(LAUNCH + 500, 1));
    writeFileSync(join(chats, 'b.json'), doc(LAUNCH + 8_000, 5));
    const t = mk({ agentKind: 'gemini', model: 'gemini-2.5-pro', launchRecord: { ...record(work), agentKind: 'gemini' } });
    const ref = await bindUsageSession(t, { workdir: work, homeDir: home });
    expect(ref).toBe(join(realpathSync(chats), 'a.json'));
    const u = await computeTaskUsage({ ...t, usageSession: ref }, { workdir: work, startMs: LAUNCH, endMs: END, homeDir: home });
    expect(u.tokens).toMatchObject({ input: 1000, output: 100 });
  });
});

describe('r17・r18 の再現と同じ集計', () => {
  test('手順 (a)(b)・手起動の再現で gpt-5 が $0.03275、テスト追加の平均が $0.0393', async () => {
    const home = dir();
    const work = join(dir(), 'ws');
    const a = codexSession(home, work, 'a', LAUNCH + 500);
    const b = codexSession(home, work, 'b', LAUNCH + 1_500, 1.4); // テスト追加
    codexSession(home, work, 'manual', LAUNCH + 12_000, 3);
    const ua = await usage(mk({ id: 'a', usageSession: a }), work, home);
    const ub = await usage(mk({ id: 'b', usageSession: b }), work, home);
    expect(ua.cost?.amount).toBeCloseTo(0.03275, 6);
    expect(ub.cost?.amount).toBeCloseTo(0.04585, 6);
    const metrics = (cost: number | null): NonNullable<Task['metrics']> => ({
      durationMs: 1, extraPrompts: 0, verifyResult: 'passed', verifyRuns: 1, outcome: 'done',
      filesChanged: 1, linesAdded: 1, linesDeleted: 0, tokens: null, cost: cost === null ? null : { amount: cost, currency: 'USD' },
    });
    const rows = aggregateStats([mk({ id: 'a', metrics: metrics(ua.cost?.amount ?? null) }), mk({ id: 'b', metrics: metrics(ub.cost?.amount ?? null) })], 1);
    expect(rows[0].avgCost?.amount).toBe(0.0393);
  });
});
