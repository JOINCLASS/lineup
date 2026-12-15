// T4: Stats 集計を shared の1関数に統一
import { describe, expect, test } from 'vitest';
import { summarizeStats } from '../src/shared/stats';
import { aggregateOverall, aggregateStats } from '../src/server/statsAggregate';
import type { Task, TaskMetrics } from '../src/shared/task';

let n = 0;
function mk(m: Partial<TaskMetrics>, over: Partial<Task> = {}): Task {
  n++;
  return {
    id: `t${n}`, title: 't', prompt: 'p', kind: '機能追加', agentKind: 'claude', model: 'opus', baseBranch: 'main',
    workspaceId: 'w', status: 'completed', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    metrics: {
      durationMs: 1000, extraPrompts: 0, verifyResult: 'notRun', verifyRuns: 0, outcome: 'done',
      filesChanged: null, linesAdded: null, linesDeleted: null, tokens: null, cost: null, ...m,
    },
    ...over,
  };
}
const usd = (amount: number) => ({ amount, currency: 'USD' });

describe('summarizeStats', () => {
  test('不合格を含む種類で合格率が手計算と一致する', () => {
    const s = summarizeStats([mk({ verifyResult: 'passed' }), mk({ verifyResult: 'failed' }), mk({ verifyResult: 'failed' }), mk({ verifyResult: 'notRun' })]);
    expect(s.verifiedCount).toBe(3);
    expect(s.passCount).toBe(1);
    expect(s.passRate).toBeCloseTo(1 / 3);
  });
  test('Discard 済みでも検証を実行していれば分母・分子の両方に入り、100% を超えない', () => {
    const s = summarizeStats([
      mk({ verifyResult: 'passed', outcome: 'abandoned' }),
      mk({ verifyResult: 'passed' }),
      mk({ verifyResult: 'failed', outcome: 'abandoned' }),
    ]);
    expect(s.verifiedCount).toBe(3);
    expect(s.passCount).toBe(2);
    expect(s.passRate!).toBeLessThanOrEqual(1);
  });
  test('費用合計 $9.00 ÷ 合格 2 件 = $4.50（Discard の費用を含む）', () => {
    const s = summarizeStats([
      mk({ verifyResult: 'passed', cost: usd(3) }),
      mk({ verifyResult: 'passed', cost: usd(2) }),
      mk({ verifyResult: 'failed', outcome: 'abandoned', cost: usd(4) }),
    ]);
    expect(s.totalCost!.amount).toBe(9);
    expect(s.costPerPass!.amount).toBe(4.5);
  });
  test('古い合格（notRun に落ちたもの）は合格に数えない', () => {
    const s = summarizeStats([mk({ verifyResult: 'notRun', cost: usd(1) }), mk({ verifyResult: 'passed', cost: usd(1) })]);
    expect(s.passCount).toBe(1);
    expect(s.verifiedCount).toBe(1);
  });
  test('合格 0 件では合格1件あたりが null（画面は「—」）', () => {
    const s = summarizeStats([mk({ verifyResult: 'failed', cost: usd(1) })]);
    expect(s.costPerPass).toBeNull();
    expect(s.passRate).toBe(0);
  });
  test('API の集計・行が同じ関数の値と丸めで一致する', () => {
    const tasks = [mk({ verifyResult: 'passed', cost: usd(3) }), mk({ verifyResult: 'failed', cost: usd(1.23456789) }), mk({ verifyResult: 'passed', outcome: 'abandoned', cost: usd(2) })];
    const s = summarizeStats(tasks);
    expect(aggregateOverall(tasks)).toEqual(expect.objectContaining({ passRate: s.passRate, costPerPass: s.costPerPass, totalCost: s.totalCost }));
    const row = aggregateStats(tasks, 1)[0];
    expect(row.passRate).toBe(s.passRate);
    expect(row.avgCost).toEqual(s.avgCost);
  });
});
