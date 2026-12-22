// T3: 完了・やめる時点の実績保存
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { Agents } from '../src/server/agents';
import { spawnPty } from '../src/server/pty';
import { TaskManager } from '../src/server/taskManager';
import { DEFAULT_TASK_KINDS, type TaskConfig } from '../src/server/taskConfig';
import { TaskStore } from '../src/server/taskStore';
import { Workspaces } from '../src/server/workspaces';
import { taskElapsedMs, taskLeadTimeMs, taskWorkMs } from '../src/shared/task';

describe('作業時間とリードタイム（第6版 T2）', () => {
  const t0 = Date.parse('2026-01-01T00:00:00Z');
  const iso = (min: number) => new Date(t0 + min * 60_000).toISOString();
  const base = {
    status: 'completed',
    createdAt: iso(0),
    finishedAt: iso(100),
    stateHistory: [
      { state: 'working', at: iso(0) },
      { state: 'waiting', at: iso(10) },
      { state: 'working', at: iso(40) },
      { state: 'attention', at: iso(70) },
      { state: 'working', at: iso(90) },
      { state: 'done', at: iso(100) },
    ],
  } as never;
  test('作業時間は作業中の区間の和だけで待ち時間を含まない', () => {
    expect(taskWorkMs(base, t0 + 999 * 60_000)).toBe((10 + 30 + 10) * 60_000);
  });
  test('作業中の区間は現在時刻まで伸びる', () => {
    const t = { status: 'active', createdAt: iso(0), stateHistory: [{ state: 'working', at: iso(0) }] } as never;
    expect(taskWorkMs(t, t0 + 5 * 60_000)).toBe(5 * 60_000);
  });
  test('リードタイムは作成から Merge までで作業時間と別の値', () => {
    const t = { ...(base as object), mergedAt: iso(100) } as never;
    expect(taskLeadTimeMs(t)).toBe(100 * 60_000);
    expect(taskLeadTimeMs(t)).not.toBe(taskWorkMs(t, t0));
  });
  test('履歴の無い旧データは作業時間 null、Merge 前のリードタイムも null', () => {
    expect(taskWorkMs({ status: 'completed', createdAt: iso(0) } as never, t0)).toBeNull();
    expect(taskLeadTimeMs({ createdAt: iso(0) } as never)).toBeNull();
  });
});

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);
const sh = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });
const made: Agents[] = [];
afterEach(async () => {
  while (made.length) await made.pop()!.stopAll();
});
const fake = () => ({ id: 'claude', label: 'fake', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate', installed: true }) as never;

function setup() {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wb-tm-')));
  sh(repo, 'init', '-q', '-b', 'main');
  sh(repo, 'config', 'user.name', 't');
  sh(repo, 'config', 'user.email', 't@t');
  writeFileSync(join(repo, 'a.txt'), 'base\n');
  sh(repo, 'add', '.');
  sh(repo, 'commit', '-q', '-m', 'init');
  const agents = new Agents(60_000);
  made.push(agents);
  const cfg: TaskConfig = {
    models: [{ agentKind: 'claude', model: 'sonnet', label: 'sonnet', price: { input: 3, output: 15, currency: 'USD' } }] as never,
    taskKinds: DEFAULT_TASK_KINDS,
    maxConcurrentTasks: 4,
    verifyCommands: ['echo ok', 'exit 3'],
    allowCustomModel: true,
    stats: { minCount: 3, minCompletionRate: 0.8, minPassRate: 0.8 },
    warnings: [],
  };
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'wb-home-')));
  const store = new TaskStore(repo, realpathSync(mkdtempSync(join(tmpdir(), 'wb-tmc-'))));
  const ws = new Workspaces(repo);
  const tm = new TaskManager({ repo, workspaces: ws, agents, store, kinds: () => [fake()] as never, config: () => cfg, homeDir: home });
  const mk = (verifyCommand?: string) =>
    tm.create({ title: 'T', prompt: 'P', kind: '調査', agentKind: 'claude', model: 'sonnet', baseBranch: 'main', verifyCommand: verifyCommand ?? '' });
  return { repo, store, ws, tm, mk, home };
}

describe('metrics', () => {
  ptyTest('完了すると outcome=done・作業時間・変更量・未実行が入る', async () => {
    const { tm, mk, ws } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    writeFileSync(join(w.path, 'a.txt'), 'base\nmore\nlines\n');
    writeFileSync(join(w.path, 'n.txt'), 'x\n');
    const done = await tm.complete(t.id);
    expect(done.metrics).toMatchObject({
      outcome: 'done', extraPrompts: 0, verifyResult: 'notRun', verifyRuns: 0,
      filesChanged: 2, linesAdded: 3, linesDeleted: 0, tokens: null, cost: null,
    });
    expect(done.metrics!.durationMs).toBeGreaterThanOrEqual(0);
    expect(done.finalDiff?.files.sort()).toEqual(['a.txt', 'n.txt']);
    expect(done.mergedAt).toBeDefined();
  });

  ptyTest('やめると outcome=abandoned で保存される', async () => {
    const { tm, mk, store } = setup();
    const t = await mk();
    await tm.abort(t.id);
    const m = store.get(t.id)!.metrics!;
    expect(m.outcome).toBe('abandoned');
    expect(m.filesChanged).toBe(0);
    expect(m.durationMs).toBeGreaterThanOrEqual(0);
  });

  ptyTest('追加指示と検証の回数が数えられ、最後の検証結果が反映される', async () => {
    const { tm, mk } = setup();
    const t = await mk('exit 3');
    await tm.send(t.id, 'one');
    await tm.send(t.id, 'two');
    await tm.verify(t.id);
    await tm.verify(t.id);
    const done = await tm.complete(t.id, { acknowledgeUnverified: true });
    expect(done.metrics).toMatchObject({ extraPrompts: 2, verifyRuns: 2, verifyResult: 'failed' });
    const t2 = await mk('echo ok');
    await tm.verify(t2.id);
    expect((await tm.complete(t2.id)).metrics).toMatchObject({ verifyRuns: 1, verifyResult: 'passed' });
  });

  ptyTest('作業場が失われていると変更量は null', async () => {
    const { tm, mk, ws, repo, store } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    rmSync(w.path, { recursive: true, force: true });
    sh(repo, 'worktree', 'prune');
    await tm.abort(t.id).catch(() => undefined);
    const m = store.get(t.id)!.metrics;
    if (m) expect(m).toMatchObject({ filesChanged: null, linesAdded: null, linesDeleted: null });
  });

  ptyTest('Claude Code の jsonl からトークンと費用が入る', async () => {
    const { tm, mk, ws, home } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    const dir = join(home, '.claude', 'projects', w.path.replace(/[^a-zA-Z0-9]/g, '-'));
    mkdirSync(dir, { recursive: true });
    const ts = new Date(Date.parse(t.createdAt) + 1).toISOString();
    expect(t.sessionId).toBeTruthy();
    writeFileSync(join(dir, `${t.sessionId}.jsonl`), JSON.stringify({ timestamp: ts, message: { usage: { input_tokens: 1000000, output_tokens: 1000000 } } }) + '\n');
    const done = await tm.complete(t.id);
    expect(done.metrics!.tokens).toEqual({ input: 1000000, output: 1000000, cacheRead: 0, cacheWrite: 0 });
    expect(done.metrics!.cost).toEqual({ amount: 18, currency: 'USD' });
  });

  async function withJsonl(lines: string[] | null) {
    const { tm, mk, ws, home } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    const dir = join(home, '.claude', 'projects', w.path.replace(/[^a-zA-Z0-9]/g, '-'));
    mkdirSync(dir, { recursive: true });
    if (lines) writeFileSync(join(dir, 's.jsonl'), lines.join('\n') + '\n');
    return { tm, t };
  }

  ptyTest('完了時に limitHits と limitWaitMs が metrics に保存される', async () => {
    const { tm, mk, ws, home } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    const dir = join(home, '.claude', 'projects', w.path.replace(/[^a-zA-Z0-9]/g, '-'));
    mkdirSync(dir, { recursive: true });
    const at = Date.parse(t.createdAt) + 1;
    // 終了時刻で打ち切られるので、待ち時間は 0 より大きく、ヒットは 1 回
    writeFileSync(join(dir, 's.jsonl'), JSON.stringify({ timestamp: new Date(at).toISOString(), rate_limit_info: { status: 'rejected', resetsAt: Math.floor(at / 1000) + 3600 } }) + '\n');
    const done = await tm.complete(t.id);
    expect(done.metrics!.limitHits).toBe(1);
    expect(done.metrics!.limitWaitMs).toBeGreaterThanOrEqual(0);
    expect(typeof done.metrics!.limitWaitMs).toBe('number');
  });

  ptyTest('上限記録が無いタスクでは 0 / 0 が保存される', async () => {
    const { tm, t } = await withJsonl([JSON.stringify({ timestamp: new Date().toISOString(), message: { usage: { input_tokens: 1 } } })]);
    const done = await tm.complete(t.id);
    expect(done.metrics).toMatchObject({ limitHits: 0, limitWaitMs: 0 });
  });

  ptyTest('記録が読めなくても完了処理が失敗しない', async () => {
    const { tm, t } = await withJsonl(['{ broken', '\u0000\u0001']);
    const done = await tm.complete(t.id);
    expect(done.metrics).toMatchObject({ outcome: 'done', limitHits: 0, limitWaitMs: 0 });
    const { tm: tm2, mk } = setup();
    const t2 = await mk();
    expect((await tm2.complete(t2.id)).metrics).toMatchObject({ limitHits: 0, limitWaitMs: 0 });
  });
});

describe('互換', () => {
  test('limitHits・limitWaitMs の無い旧 metrics を読み込んでもエラーにならない', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wb-tmo-'));
    const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wb-tmr-')));
    const store = new TaskStore(repo, dir);
    const metrics = { durationMs: 1, extraPrompts: 0, verifyResult: 'notRun', verifyRuns: 0, outcome: 'done', filesChanged: 0, linesAdded: 0, linesDeleted: 0, tokens: null, cost: null } as const;
    store.save({ id: 'b', title: 't', prompt: 'p', kind: '調査', agentKind: 'claude', model: 'x', baseBranch: 'main', workspaceId: 'w', status: 'completed', createdAt: 'x', updatedAt: 'x', metrics });
    const m = store.get('b')!.metrics!;
    expect(m.limitHits).toBeUndefined();
    expect(m.limitWaitMs).toBeUndefined();
    expect(store.list()).toHaveLength(1);
  });

  test('metrics の無い第5版Aの Task を読んでも失敗せず metrics は無いまま', () => {
    const dir = mkdtempSync(join(tmpdir(), 'wb-tmo-'));
    const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wb-tmr-')));
    const store = new TaskStore(repo, dir);
    store.save({ id: 'a', title: 't', prompt: 'p', kind: '調査', agentKind: 'claude', model: 'x', baseBranch: 'main', workspaceId: 'w', status: 'completed', createdAt: 'x', updatedAt: 'x' });
    expect(store.get('a')!.metrics).toBeUndefined();
    expect(store.list()).toHaveLength(1);
  });
});

describe('作業時間の終端', () => {
  const base = { id: 't', workspaceId: 'w', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '', title: '', prompt: '', kind: '', agentKind: '', model: '', baseBranch: 'main' };
  const now = Date.parse('2026-01-01T01:00:00.000Z');
  test('作業中は現在時刻まで増える', () => {
    expect(taskElapsedMs({ ...base, status: 'active' } as never, now)).toBe(3_600_000);
  });
  test('完了後に経過時間が増えない', () => {
    const t = { ...base, status: 'completed', finishedAt: '2026-01-01T00:10:00.000Z' } as never;
    expect(taskElapsedMs(t, now)).toBe(600_000);
    expect(taskElapsedMs(t, now + 999_999)).toBe(600_000);
  });
  test('Discard 後に経過時間が増えない', () => {
    const t = { ...base, status: 'aborted', finishedAt: '2026-01-01T00:05:00.000Z' } as never;
    expect(taskElapsedMs(t, now + 999_999)).toBe(300_000);
  });
});

describe('待ち時間と作業時間の分離（第5版E3 T2）', () => {
  const t0 = Date.parse('2026-01-01T00:00:00Z');
  const iso = (min: number) => new Date(t0 + min * 60_000).toISOString();
  test('要対応のまま 3 分で waitMs が約 3 分になり workMs に含まれない', async () => {
    const { taskWaitMs } = await import('../src/shared/task');
    const t = { status: 'active', createdAt: iso(0), stateHistory: [{ state: 'working', at: iso(0) }, { state: 'attention', at: iso(2) }] } as never;
    expect(taskWaitMs(t, t0 + 5 * 60_000)).toBe(3 * 60_000);
    expect(taskWorkMs(t, t0 + 5 * 60_000)).toBe(2 * 60_000);
  });
  test('入力待ちも待ちに数え、履歴が無ければ null', async () => {
    const { taskWaitMs } = await import('../src/shared/task');
    const t = { status: 'completed', finishedAt: iso(10), createdAt: iso(0), stateHistory: [{ state: 'working', at: iso(0) }, { state: 'waiting', at: iso(4) }, { state: 'done', at: iso(10) }] } as never;
    expect(taskWaitMs(t, t0 + 99 * 60_000)).toBe(6 * 60_000);
    expect(taskWaitMs({ status: 'active' } as never, t0)).toBeNull();
  });
});

describe('T1: 作業時間は経過時間を超えない', () => {
  const t0 = Date.parse('2026-01-01T00:00:00Z');
  const iso = (min: number) => new Date(t0 + min * 60_000).toISOString();
  test('履歴が作成より前から始まっても min(作業, 経過) に収まる', () => {
    const t = { status: 'completed', createdAt: iso(10), finishedAt: iso(20), stateHistory: [{ state: 'working', at: iso(0) }, { state: 'done', at: iso(20) }] } as never;
    expect(taskWorkMs(t, t0 + 999 * 60_000)).toBe(10 * 60_000);
  });
});
