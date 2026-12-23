// T2: Codex・Gemini の使用量は、task store に保存した起動記録と合うセッションだけ数える
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { aggregateStats } from '../src/server/statsAggregate';
import { TaskStore } from '../src/server/taskStore';
import { computeTaskUsage } from '../src/server/tokenUsage';
import type { Task } from '../src/shared/task';

const price = { input: 1.25, output: 10, currency: 'USD' };
const LAUNCH = Date.parse('2026-01-01T00:10:00Z');
const END = Date.parse('2026-01-01T01:00:00Z');
const dir = () => realpathSync(mkdtempSync(join(tmpdir(), 'wb-lr-')));

/** Codex のセッション記録を 1 件書く（1 指示: 入力 10k + キャッシュ 2k・出力 2k） */
function codexSession(home: string, work: string, name: string, startMs: number, mult = 1) {
  const d = join(home, '.codex', 'sessions', '2026', '01', '01');
  mkdirSync(d, { recursive: true });
  const ts = new Date(startMs + 1000).toISOString();
  const rows = [
    { type: 'session_meta', timestamp: new Date(startMs).toISOString(), payload: { cwd: work } },
    { type: 'turn_context', timestamp: ts, payload: { cwd: work, model: 'gpt-5' } },
    { type: 'event_msg', timestamp: ts, payload: { type: 'token_count', info: { last_token_usage: { input_tokens: 12000 * mult, cached_input_tokens: 2000 * mult, output_tokens: 2000 * mult } } } },
  ];
  writeFileSync(join(d, name + '.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n'));
}

const mk = (o: Partial<Task> = {}): Task => ({
  id: 't1', title: 't', prompt: 'p', kind: '機能追加', agentKind: 'codex', model: 'gpt-5', baseBranch: 'main',
  workspaceId: 'w1', status: 'active', createdAt: '2026-01-01T00:10:00Z', updatedAt: '2026-01-01T00:10:00Z', ...o,
});
const record = (work: string) => ({ taskId: 't1', agentKind: 'codex', launchedAtMs: LAUNCH, workdir: work });
const usage = (t: Task, work: string, home: string) =>
  computeTaskUsage(t, { workdir: work, startMs: LAUNCH, endMs: END, price, homeDir: home });

describe('起動記録', () => {
  test('手起動 1 回と Lineup 再起動の再現で gpt-5 が $0.03275 になる', async () => {
    const home = dir();
    const work = join(dir(), 'ws');
    const storeDir = dir();
    codexSession(home, work, 'task', LAUNCH + 500);
    codexSession(home, work, 'manual', LAUNCH + 5 * 60_000, 3); // Terminal での手起動（記録なし）
    new TaskStore('/repo-a', storeDir).save(mk({ launchedAtMs: LAUNCH, launchRecord: record(work) }));
    // 再起動: メモリ上の起動一覧（launchesMs）は空。新しい TaskStore が記録を読む
    const t = new TaskStore('/repo-a', storeDir).get('t1')!;
    const u = await usage(t, work, home);
    expect(u.cost?.amount).toBeCloseTo(0.03275, 6);
  });

  test('起動記録は task store に保存され、再起動後も読める', () => {
    const storeDir = dir();
    const rec = record('/tmp/ws');
    new TaskStore('/repo-a', storeDir).save(mk({ launchRecord: rec }));
    expect(new TaskStore('/repo-a', storeDir).get('t1')?.launchRecord).toEqual(rec);
  });

  test('起動記録の無いセッションは使用量に数えない', async () => {
    const home = dir();
    const work = join(dir(), 'ws');
    codexSession(home, work, 'manual', LAUNCH + 5 * 60_000);
    const withRec = await usage(mk({ launchRecord: record(work) }), work, home);
    expect(withRec.tokens).toBeNull(); // 記録の起動時刻と合うセッションが無い
    const noRec = await usage(mk(), work, home);
    expect(noRec).toEqual({ tokens: null, cost: null });
  });

  test('起動記録の無いセッションは Stats の平均に入らない', async () => {
    const home = dir();
    const work = join(dir(), 'ws');
    codexSession(home, work, 'task', LAUNCH + 500);
    const metrics = (cost: number | null): NonNullable<Task['metrics']> => ({
      durationMs: 1, extraPrompts: 0, verifyResult: 'passed', verifyRuns: 1, outcome: 'done',
      filesChanged: 1, linesAdded: 1, linesDeleted: 0, tokens: null, cost: cost === null ? null : { amount: cost, currency: 'USD' },
    });
    const a = await usage(mk({ id: 'a', launchRecord: record(work) }), work, home);
    const b = await usage(mk({ id: 'b' }), work, home); // 記録なし
    const rows = aggregateStats([mk({ id: 'a', metrics: metrics(a.cost?.amount ?? null) }), mk({ id: 'b', metrics: metrics(b.cost?.amount ?? null) })], 1);
    expect(rows[0].avgCost?.amount).toBe(0.0328); // 平均は 4 桁に丸める（記録なしの 0 や別セッション分が混ざれば値が変わる）
  });

  test('起動記録の無い過去のタスクを読んでもエラーにならない', async () => {
    const storeDir = dir();
    new TaskStore('/repo-a', storeDir).save(mk({ launchedAtMs: LAUNCH }));
    const t = new TaskStore('/repo-a', storeDir).get('t1')!;
    expect(t.launchRecord).toBeUndefined();
    await expect(usage(t, '/tmp/none', dir())).resolves.toEqual({ tokens: null, cost: null });
  });
});
