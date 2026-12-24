import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { atConcurrencyLimit, concurrencyLabel, concurrencyTitle, countConcurrent, isTaskRunning, runningCount as sharedRunningCount } from '../src/shared/concurrency';
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadLineupDemo } from '../src/server/lineupDemo';
import { runningCount, concurrencyBreakdown } from '../src/web/sidebarState';

const act = (n: number) => Array.from({ length: n }, () => ({ status: 'active', running: true }));

describe('countConcurrent', () => {
  test('conflict（解消済み）で Agent が動いているタスクも数える', () => {
    expect(countConcurrent([...act(2), { status: 'conflict', running: true }])).toBe(3);
  });
  test('停止済みの conflict は数えない', () => {
    expect(countConcurrent([...act(1), { status: 'conflict', running: false }])).toBe(1);
  });
  test('上限 6 で 7 件目が拒否される', () => {
    const six = [...act(5), { status: 'conflict', running: true }];
    expect(atConcurrencyLimit(countConcurrent(six), 6)).toBe(true);
    expect(atConcurrencyLimit(countConcurrent(six.slice(1)), 6)).toBe(false);
  });
  test('画面側の runningCount も解消済み conflict を数え、停止済みは数えない', () => {
    const rows = [
      { status: 'conflict', state: 'working', conflictResolved: true },
      { status: 'conflict', state: 'stopped', conflictResolved: true },
      { status: 'active', state: 'waiting' },
    ] as never;
    expect(runningCount(rows)).toBe(2);
  });
  test('サイドバーの runningCount とサーバの数が同じ状態で一致する', () => {
    const rows = [
      { status: 'active', state: 'working' },
      { status: 'active', state: 'waiting' },
      { status: 'active', state: 'stopped' },
      { status: 'conflict', state: 'working' },
      { status: 'conflict', state: 'working', conflictResolved: true },
    ] as never;
    expect(runningCount(rows)).toBe(sharedRunningCount(rows));
    expect(runningCount(rows)).toBe(3);
  });
  test('sidebarState.ts が src/shared の関数を import している', () => {
    const src = readFileSync('src/web/sidebarState.ts', 'utf8');
    expect(src).toMatch(/runningCount[^;]*from '\.\.\/shared\/concurrency'/);
    expect(src).not.toMatch(/export const runningCount/);
  });
  test('画面側とサーバ側が同じ関数を使う', () => {
    expect(readFileSync('src/server/taskManager.ts', 'utf8')).toContain('countConcurrent');
  });
});

describe('表示の統一（T1）', () => {
  test('全表示が「同時実行 n / 上限」で、内訳は title に入る', () => {
    expect(concurrencyLabel(2, 4)).toBe('同時実行 2 / 4');
    expect(concurrencyTitle(2, 4, { working: 1, waiting: 1, attention: 0 })).toBe('同時実行 2 / 4（作業中 1・入力待ち 1・要対応 0）');
  });
  test('入力欄（Composer）とサイドバーが同じ関数を使う', () => {
    const src = readFileSync('src/web/components/Composer.tsx', 'utf8');
    expect(src).toContain('concurrencyLabel');
    expect(src).not.toContain('実行中</>');
    expect(readFileSync('src/web/components/Sidebar.tsx', 'utf8')).toContain('concurrencyTitle');
  });
  test('見本（LINEUP_DEMO）で競合中のタスクが数に入る', () => {
    const d = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: realpathSync(mkdtempSync(join(tmpdir(), 'wb-cc-'))) })!;
    const conflict = d.tasks.filter((t) => t.status === 'conflict');
    expect(conflict.length).toBeGreaterThan(0);
    expect(conflict.every((t) => isTaskRunning(undefined, t))).toBe(true);
    expect(isTaskRunning('exited', conflict[0])).toBe(false);
  });
  test('サーバの activeCount は isTaskRunning を使う', () => {
    expect(readFileSync('src/server/taskManager.ts', 'utf8')).toContain('isTaskRunning');
  });
});

describe('title の内訳に競合（E5）', () => {
  const rows = [
    { status: 'active', state: 'working' },
    { status: 'active', state: 'waiting' },
    { status: 'conflict', state: 'working', conflictResolved: true },
    { status: 'conflict', state: 'stopped', conflictResolved: true },
  ] as never;
  test('内訳の合計が表示数と一致し競合を含む', () => {
    const bd = concurrencyBreakdown(rows);
    expect(bd.conflict).toBe(1);
    expect(bd.working + bd.waiting + bd.attention + bd.conflict).toBe(runningCount(rows));
  });
  test('title に競合の件数が入る', () => {
    expect(concurrencyTitle(3, 4, { working: 1, waiting: 1, attention: 0, conflict: 1 })).toBe('同時実行 3 / 4（作業中 1・入力待ち 1・要対応 0・競合 1）');
  });
});
