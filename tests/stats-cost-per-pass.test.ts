// T3: overall.costPerPass の分母は API 課金の合格のみ
import { describe, expect, test } from 'vitest';
import { aggregateOverall } from '../src/server/statsAggregate';
import type { Task } from '../src/shared/task';

let n = 0;
function mk(verify: 'passed' | 'failed', cost: number | null, agentKind: string): Task {
  n++;
  return {
    id: `t${n}`, title: 't', prompt: 'p', kind: '機能追加', agentKind, model: 'm', baseBranch: 'main', workspaceId: 'w',
    status: 'completed', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    metrics: { durationMs: 1, extraPrompts: 0, verifyResult: verify, verifyRuns: 1, outcome: 'done', filesChanged: 1, linesAdded: 1, linesDeleted: 0, tokens: null, cost: cost == null ? null : { amount: cost, currency: 'USD' } },
  } as Task;
}
const billingOf = (t: Task) => (t.agentKind === 'api' ? 'api' : 'subscription') as 'api' | 'subscription';

describe('costPerPass', () => {
  test('分母は API 課金の合格のみ・subscription の合格は入らない', () => {
    const o = aggregateOverall([mk('passed', 4, 'api'), mk('passed', 0, 'sub'), mk('passed', 0, 'sub'), mk('passed', 0, 'sub')], billingOf);
    expect(o.costPerPass).toEqual({ amount: 4, currency: 'USD' });
  });
  test('API 合格が 0 件でも破綻しない', () => {
    const o = aggregateOverall([mk('passed', 0, 'sub'), mk('failed', 3, 'api')], billingOf);
    expect(o.costPerPass).toBeNull();
    expect(o.passCount).toBe(1);
  });
});
