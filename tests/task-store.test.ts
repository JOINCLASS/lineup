// T3: Task 型・状態対応・永続化ストア
import { existsSync, mkdtempSync, readdirSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { defaultUserConfigDir } from '../src/server/configTrust';
import { describe, expect, test } from 'vitest';
import { TASK_RECORD_STATUSES, compareTasks, deriveTaskState, type Task } from '../src/shared/task';
import { TaskStore } from '../src/server/taskStore';

describe('第6版 T2 の追加項目', () => {
  const mkdir = () => realpathSync(mkdtempSync(join(tmpdir(), 'wb-tsm-')));
  const base: Task = {
    id: 'x', title: 't', prompt: 'p', kind: 'k', agentKind: 'claude', model: 'm', baseBranch: 'main',
    workspaceId: 'w1', status: 'active', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
  };
  test('discarded・conflict と追加項目が保存・読込できる', () => {
    const s = new TaskStore(mkdir());
    const diff = { filesChanged: 1, linesAdded: 2, linesDeleted: 0, files: ['a.txt'] };
    s.save({ ...base, id: 'd', status: 'discarded', discardedAt: 'x', lastDiff: diff });
    s.save({ ...base, id: 'c', status: 'conflict', finalDiff: diff, noChanges: true, workMs: 5, leadTimeMs: 9 });
    expect(s.get('d')).toMatchObject({ status: 'discarded', discardedAt: 'x', lastDiff: diff });
    expect(s.get('c')).toMatchObject({ status: 'conflict', finalDiff: diff, noChanges: true, workMs: 5, leadTimeMs: 9 });
  });
  test('既存の状態名・キーは不変で、追加項目の無い旧データも読める', () => {
    expect(TASK_RECORD_STATUSES.slice(0, 3)).toEqual(['active', 'completed', 'aborted']);
    const s = new TaskStore(mkdir());
    s.save(base);
    const o = s.get('x')!;
    expect(o.stateHistory).toBeUndefined();
    expect(Object.keys(o).sort()).toEqual(Object.keys(base).sort());
  });
});

const mk = (o: Partial<Task> = {}): Task => ({
  id: 't1', title: 't', prompt: 'p', kind: '不具合修正', agentKind: 'claude', model: 'm', baseBranch: 'main',
  workspaceId: 'w1', status: 'active', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...o,
});

describe('deriveTaskState', () => {
  test('許可・確認待ちは要対応', () => {
    expect(deriveTaskState('needs-attention', mk())).toBe('attention');
  });
  test('プロセス終了かつ未完了は止まった', () => {
    expect(deriveTaskState('exited', mk())).toBe('stopped');
    expect(deriveTaskState(undefined, mk())).toBe('stopped');
  });
  test('完了の記録があれば常に完了', () => {
    for (const s of ['running', 'idle', 'needs-attention', 'exited', undefined] as const)
      expect(deriveTaskState(s, mk({ status: 'completed' }))).toBe('done');
  });
  test('running は作業中、idle は入力待ち', () => {
    expect(deriveTaskState('running', mk())).toBe('working');
    expect(deriveTaskState('idle', mk())).toBe('waiting');
  });
});

describe('TaskStore', () => {
  test('metrics の無い第5版A の Task も読める。metrics 付きも保存できる', () => {
    const s = new TaskStore(realpathSync(mkdtempSync(join(tmpdir(), 'wb-tsm-'))));
    s.save(mk({ id: 'old' }));
    const m = { durationMs: 1, extraPrompts: 0, verifyResult: 'notRun' as const, verifyRuns: 0, outcome: 'done' as const, filesChanged: null, linesAdded: null, linesDeleted: null, tokens: null, cost: null };
    s.save(mk({ id: 'new', metrics: m }));
    expect(s.list().find((t) => t.id === 'old')!.metrics).toBeUndefined();
    expect(s.list().find((t) => t.id === 'new')!.metrics).toEqual(m);
  });
  const dir = () => realpathSync(mkdtempSync(join(tmpdir(), 'wb-ts-')));
  test('保存した Task が再読込後も残る', () => {
    const cfg = dir();
    const repo = dir();
    new TaskStore(repo, cfg).save(mk());
    const again = new TaskStore(repo, cfg);
    expect(again.list().map((t) => t.id)).toEqual(['t1']);
    expect(again.get('t1')?.title).toBe('t');
    expect(new TaskStore(dir(), cfg).list()).toEqual([]);
  });
});

describe('保存先', () => {
  const dir = () => realpathSync(mkdtempSync(join(tmpdir(), 'wb-ts-')));
  test('既定の保存先は承認記録と同じユーザー設定フォルダで、リポジトリ内・.git 内ではない', () => {
    const cfg = dir();
    const repo = dir();
    const prev = process.env.WORKBENCH_CONFIG_DIR;
    process.env.WORKBENCH_CONFIG_DIR = cfg;
    try {
      expect(defaultUserConfigDir()).toBe(cfg);
      new TaskStore(repo).save(mk());
    } finally {
      if (prev === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
      else process.env.WORKBENCH_CONFIG_DIR = prev;
    }
    const file = join(cfg, 'tasks.json');
    expect(existsSync(file)).toBe(true);
    expect(file.startsWith(repo + sep)).toBe(false);
    expect(file.includes(`${sep}.git${sep}`)).toBe(false);
    expect(readdirSync(repo)).toEqual([]);
  });
});

describe('compareTasks', () => {
  test('要対応→入力待ち→作業中→止まった→完了、同順位は更新が新しい順', () => {
    const items = [
      { id: 'done', s: 'done', u: '2026-01-05' },
      { id: 'work-old', s: 'working', u: '2026-01-01' },
      { id: 'stop', s: 'stopped', u: '2026-01-02' },
      { id: 'attn', s: 'attention', u: '2026-01-01' },
      { id: 'work-new', s: 'working', u: '2026-01-03' },
      { id: 'wait', s: 'waiting', u: '2026-01-01' },
    ] as const;
    const sorted = [...items].sort((a, b) => compareTasks({ state: a.s, updatedAt: a.u }, { state: b.s, updatedAt: b.u }));
    expect(sorted.map((x) => x.id)).toEqual(['attn', 'wait', 'work-new', 'work-old', 'stop', 'done']);
  });
});
