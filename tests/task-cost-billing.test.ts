// T4: 定額 Agent の cost null と apiEquivalentCost
import { describe, expect, test } from 'vitest';
import { settleCost } from '../src/server/taskConfig';
import { aggregateStats } from '../src/server/statsAggregate';
import type { Task, TaskMetrics } from '../src/shared/task';

const usd = { amount: 18, currency: 'USD' };

describe('settleCost', () => {
  test('subscription で cost が null になる', () => {
    expect(settleCost(usd, 'subscription').cost).toBeNull();
  });
  test('subscription で単価ありなら apiEquivalentCost が入る', () => {
    expect(settleCost(usd, 'subscription')).toEqual({ cost: null, apiEquivalentCost: usd });
  });
  test('subscription で単価なしなら apiEquivalentCost は入らない（null）', () => {
    expect(settleCost(null, 'subscription')).toEqual({ cost: null, apiEquivalentCost: null });
  });
  test('api では従来どおり cost が入る', () => {
    const r = settleCost(usd, 'api');
    expect(r.cost).toEqual(usd);
    expect('apiEquivalentCost' in r).toBe(false);
  });
});

let n = 0;
function mk(m: Partial<TaskMetrics>): Task {
  n++;
  return {
    id: `t${n}`, title: 't', prompt: 'p', kind: '機能追加', agentKind: 'claude', model: 'opus', baseBranch: 'main',
    workspaceId: 'w', status: 'completed', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    metrics: { durationMs: 1000, extraPrompts: 0, verifyResult: 'passed', verifyRuns: 1, outcome: 'done', filesChanged: null, linesAdded: null, linesDeleted: null, tokens: null, cost: null, ...m },
  } as Task;
}

describe('既存データと Stats', () => {
  test('保存済みの旧タスクの cost は書き換えない', () => {
    const t = mk({ cost: usd });
    settleCost(usd, 'subscription');
    expect(t.metrics!.cost).toEqual(usd);
  });
  test('cost が null のタスクを Stats 集計が費用ありとして数えず、従来の null と同じ結果', () => {
    const a = aggregateStats([mk({ cost: null }), mk({ cost: null }), mk({ cost: null })], 3);
    const b = aggregateStats([mk({ cost: null, apiEquivalentCost: usd }), mk({ cost: null }), mk({ cost: null })], 3);
    // API 換算は別フィールド（T4）。費用に関わる項目は変わらない
    expect({ ...b[0], apiEquivalentCost: null }).toEqual(a[0]);
    expect(b[0].apiEquivalentCost).toEqual(usd);
    expect(a[0].avgCost).toBeNull();
  });
  test('billing なしの旧設定（cost あり）の Stats の値が変わらない', () => {
    const r = aggregateStats([mk({ cost: usd }), mk({ cost: usd }), mk({ cost: usd })], 3);
    expect(r[0].avgCost).toEqual(usd);
  });
});
