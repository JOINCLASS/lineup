import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { atConcurrencyLimit, countConcurrent, runningCount as sharedRunningCount } from '../src/shared/concurrency';
import { runningCount } from '../src/web/sidebarState';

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
