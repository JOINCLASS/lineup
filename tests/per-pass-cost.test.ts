// T6: 「合格 1 件あたり」の分子と分母のタスク集合
import { describe, expect, test } from 'vitest';
import { summarizeStats, costPerPassNote } from '../src/shared/stats';
import type { Task, TaskMetrics } from '../src/shared/task';

let n = 0;
function mk(verifyResult: TaskMetrics['verifyResult'], cost: number | null): Task {
  n++;
  return {
    id: `t${n}`, title: 't', prompt: 'p', kind: '機能追加', agentKind: 'claude', model: 'opus', baseBranch: 'main',
    workspaceId: 'w', status: 'completed', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    metrics: { durationMs: 1, extraPrompts: 0, verifyResult, verifyRuns: 1, outcome: 'done', filesChanged: 1, linesAdded: 1, linesDeleted: 0, tokens: null, cost: cost == null ? null : { amount: cost, currency: 'USD' } },
  } as Task;
}

describe('合格 1 件あたりの分子', () => {
  test('合格タスクの費用だけを passedCost に集め、分母と同じタスク集合になる', () => {
    const s = summarizeStats([mk('passed', 2), mk('passed', 4)]);
    expect(s.passedCost).toEqual({ amount: 6, currency: 'USD' });
    expect(s.passCount).toBe(2);
    expect(costPerPassNote(s)).toBe('合格タスクの費用 ÷ 合格件数');
    expect(summarizeStats([mk('passed', 2), mk('failed', 6)]).passedCost).toEqual({ amount: 2, currency: 'USD' });
  });
  test('失敗タスクの費用が混ざるとき、補足文が含む範囲を書く', () => {
    const s = summarizeStats([mk('passed', 2), mk('failed', 6)]);
    expect(s.costPerPass).toEqual({ amount: 8, currency: 'USD' });
    expect(costPerPassNote(s)).toBe('費用合計（不合格・Discard・調査の費用を含む）÷ 合格件数');
  });
  test('合格 0 件のときは割らず null、補足は空', () => {
    const s = summarizeStats([mk('failed', 3)]);
    expect(s.costPerPass).toBeNull();
    expect(s.passedCost ?? null).toBeNull();
    expect(costPerPassNote(s)).toBe('');
  });
});
