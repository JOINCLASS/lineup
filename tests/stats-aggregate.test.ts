// T4: 成績の集計関数
import { describe, expect, test } from 'vitest';
import { aggregateOverall, aggregateStats, filterByPeriod } from '../src/server/statsAggregate';
import type { Task, TaskMetrics } from '../src/shared/task';

let n = 0;
function mk(m: Partial<TaskMetrics> | null, over: Partial<Task> = {}): Task {
  n++;
  const base: Task = {
    id: `t${n}`, title: 't', prompt: 'p', kind: '機能追加', agentKind: 'claude', model: 'opus', baseBranch: 'main',
    workspaceId: 'w', status: 'completed', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...over,
  };
  if (m) {
    base.metrics = {
      durationMs: 1000, extraPrompts: 0, verifyResult: 'notRun', verifyRuns: 0, outcome: 'done',
      filesChanged: null, linesAdded: null, linesDeleted: null, tokens: null, cost: null, ...m,
    };
  }
  return base;
}
const one = (tasks: Task[], min = 3) => {
  const rows = aggregateStats(tasks, min);
  expect(rows).toHaveLength(1);
  return rows[0];
};

describe('aggregateStats', () => {
  test('完了率は完了/（完了＋やめる）', () => {
    const r = one([mk({}), mk({}), mk({ outcome: 'abandoned' })]);
    expect(r.count).toBe(3);
    expect(r.completionRate).toBeCloseTo(2 / 3);
  });
  test('検証合格率は検証を実行したタスクだけが分母、0件なら null', () => {
    expect(one([mk({}), mk({})]).passRate).toBeNull();
    const r = one([mk({ verifyResult: 'passed' }), mk({ verifyResult: 'failed' }), mk({ verifyResult: 'notRun' })]);
    expect(r.passRate).toBe(0.5);
  });
  test('平均は取れた件だけで計算し、全て null なら null', () => {
    const r = one([mk({ durationMs: 1000 }), mk({ durationMs: null }), mk({ durationMs: 3000 })]);
    expect(r.avgDurationMs).toBe(2000);
    const z = one([mk({ durationMs: null, tokens: null }), mk({ durationMs: null })]);
    expect(z.avgDurationMs).toBeNull();
    expect(z.avgTokens).toBeNull();
    expect(z.avgCost).toBeNull();
    const t = one([mk({ tokens: { input: 100, output: 10 } }), mk({ tokens: null }), mk({ tokens: { input: 300, output: 30 } })]);
    expect(t.avgTokens).toEqual({ input: 200, output: 20, cacheRead: 0, cacheWrite: 0 });
  });
  test('件数が閾値未満で実績不足フラグが立つ', () => {
    expect(one([mk({}), mk({})]).insufficient).toBe(true);
    expect(one([mk({}), mk({}), mk({})]).insufficient).toBe(false);
  });
  test('metrics の無い Task は集計対象外', () => {
    expect(aggregateStats([mk(null), mk(null)], 3)).toEqual([]);
    expect(one([mk(null), mk({})]).count).toBe(1);
  });
  test('モデル未指定は「CLI の既定」の1組み合わせ', () => {
    const r = one([mk({}, { model: '' }), mk({}, { model: undefined as never })]);
    expect(r.model).toBe('');
    expect(r.count).toBe(2);
  });
  test('種類・種別・モデルごとに分かれる', () => {
    const rows = aggregateStats([mk({}), mk({}, { model: 'sonnet' }), mk({}, { kind: '調査' })], 3);
    expect(rows).toHaveLength(3);
  });
  test('キャッシュトークンを入力と分けて平均する', () => {
    const r = one([
      mk({ tokens: { input: 10, output: 1, cacheRead: 100, cacheWrite: 20 } }),
      mk({ tokens: { input: 30, output: 3, cacheRead: 300, cacheWrite: 40 } }),
    ]);
    expect(r.avgTokens).toEqual({ input: 20, output: 2, cacheRead: 200, cacheWrite: 30 });
  });
  test('通貨が混在する組み合わせは平均費用が null', () => {
    const r = one([mk({ cost: { amount: 1, currency: 'USD' } }), mk({ cost: { amount: 100, currency: 'JPY' } })]);
    expect(r.avgCost).toBeNull();
    const ok = one([mk({ cost: { amount: 1, currency: 'USD' } }), mk({ cost: { amount: 3, currency: 'USD' } }), mk({ cost: null })]);
    expect(ok.avgCost).toEqual({ amount: 2, currency: 'USD' });
  });
});

describe('T5: 作業時間・変更なし完了・全体費用', () => {
  const c = (amount: number) => ({ amount, currency: 'USD' });
  test('作業時間（workMs）があれば所要時間より優先して平均する', () => {
    const r = one([mk({ durationMs: 10000 }, { workMs: 1000 }), mk({ durationMs: 10000 }, { workMs: 3000 }), mk({ durationMs: 5000 })]);
    expect(r.avgDurationMs).toBe((1000 + 3000 + 5000) / 3);
  });
  test('変更なし完了は完了数に入り、合格率の分母・分子から除かれる（r10-#3）', () => {
    const r = one([
      mk({ verifyResult: 'passed' }),
      mk({ verifyResult: 'passed' }, { noChanges: true }),
      mk({ verifyResult: 'failed' }),
      mk({ verifyResult: 'passed' }, { noChanges: true }),
    ]);
    expect(r.count).toBe(4);
    expect(r.completionRate).toBe(4 / 4);
    expect(r.passRate).toBe(1 / 2);
  });
  test('全体費用の合計は各タスク費用の和、合格1件あたり費用・期間つき', () => {
    const o = aggregateOverall([
      mk({ cost: c(1), verifyResult: 'passed' }, { createdAt: '2026-01-01T00:00:00Z', finishedAt: '2026-01-02T00:00:00Z' }),
      mk({ cost: c(2.5), verifyResult: 'failed' }, { createdAt: '2026-01-03T00:00:00Z', finishedAt: '2026-01-04T00:00:00Z' }),
      mk({ cost: c(0.5), verifyResult: 'passed' }, { createdAt: '2026-01-05T00:00:00Z' }),
      mk(null),
    ]);
    expect(o.totalCost).toEqual(c(4));
    expect(o.costPerPass).toEqual(c(2));
    expect(o.period).toEqual({ from: '2026-01-01T00:00:00Z', to: '2026-01-05T00:00:00Z' });
  });
  test('合格0件でも破綻しない（合格1件あたり費用は null）', () => {
    const o = aggregateOverall([mk({ cost: c(1), verifyResult: 'failed' })]);
    expect(o.totalCost).toEqual(c(1));
    expect(o.costPerPass).toBeNull();
    expect(aggregateOverall([])).toEqual({ totalCost: null, costPerPass: null, avgCost: null, passRate: null, period: null, verifiedCount: 0, passCount: 0, costedPassCount: 0 });
  });
  test('未検証タスクは verifiedCount に含まれない', () => {
    const o = aggregateOverall([mk({ verifyResult: 'passed' }), mk({ verifyResult: 'failed' }), mk({ verifyResult: 'notRun' })]);
    expect(o.verifiedCount).toBe(2);
  });
  test('passCount と costedPassCount が手計算と一致する', () => {
    const o = aggregateOverall([
      mk({ verifyResult: 'passed', cost: c(1) }),
      mk({ verifyResult: 'passed', cost: c(0.5) }),
      mk({ verifyResult: 'passed', cost: null }),
      mk({ verifyResult: 'failed', cost: c(2) }),
      mk({ verifyResult: 'passed', cost: c(9) }, { noChanges: true }),
    ]);
    expect(o.verifiedCount).toBe(4); // 変更なし完了は合格率の分母から除く（r10-#3）
    expect(o.passCount).toBe(3);
    expect(o.costedPassCount).toBe(2);
    expect(o.totalCost).toEqual(c(12.5));
  });
  test('検証を実行した Discard 済みタスクは分母に入る（分子と同じ集合）', () => {
    const o = aggregateOverall([mk({ verifyResult: 'passed' }), mk({ verifyResult: 'failed', outcome: 'abandoned' })]);
    expect(o.verifiedCount).toBe(2);
    expect(o.passCount).toBe(1);
  });
  test('変更なし完了は合格件数に入れない', () => {
    expect(aggregateOverall([mk({ cost: c(1), verifyResult: 'passed' }, { noChanges: true })]).costPerPass).toBeNull();
  });
});

describe('T4: billing 別の指標', () => {
  const c = (amount: number) => ({ amount, currency: 'USD' });
  const sub = () => 'subscription' as const;
  const pass = { verifyResult: 'passed' as const };
  const rows = (tasks: Task[], billingOf: (t: Task) => 'subscription' | 'api' = sub) => {
    const r = aggregateStats(tasks, 1, billingOf);
    expect(r).toHaveLength(1);
    return r[0];
  };
  test('重み付きトークンは input+cache_creation+output+cache_read×0.1', () => {
    const r = rows([mk({ ...pass, tokens: { input: 100, output: 50, cacheRead: 1000, cacheWrite: 200 } })]);
    expect(r.weightedTokensPerPass).toBeCloseTo(100 + 200 + 50 + 100);
  });
  test('合格1件あたりの重み付きトークンと作業時間', () => {
    const r = rows([
      mk({ ...pass, tokens: { input: 100, output: 0 } }, { workMs: 2000 }),
      mk({ verifyResult: 'failed', tokens: { input: 300, output: 0 } }, { workMs: 4000 }),
    ]);
    expect(r.billing).toBe('subscription');
    expect(r.weightedTokensPerPass).toBe(400);
    expect(r.workMsPerPass).toBe(6000);
  });
  test('合格0件なら合格1件あたりは null', () => {
    const r = rows([mk({ verifyResult: 'failed', tokens: { input: 300, output: 0 } })]);
    expect(r.weightedTokensPerPass).toBeNull();
    expect(r.workMsPerPass).toBeNull();
  });
  test('上限停止回数は期間フィルタ後のタスクで集計される', () => {
    const old = mk({ limitHits: 5 }, { finishedAt: '2026-01-01T00:00:00Z' });
    const recent = mk({ limitHits: 2 }, { finishedAt: '2026-03-01T00:00:00Z' });
    const legacy = mk({}, { finishedAt: '2026-03-02T00:00:00Z' });
    const kept = filterByPeriod([old, recent, legacy], 30, Date.parse('2026-03-10T00:00:00Z'));
    expect(rows(kept).limitHits).toBe(2);
    expect(rows([old, recent, legacy]).limitHits).toBe(7);
  });
  test('単価が無い定額では API 換算が出ない／あれば合算される', () => {
    expect(rows([mk({ apiEquivalentCost: null })]).apiEquivalentCost).toBeNull();
    expect(rows([mk({})]).apiEquivalentCost).toBeNull();
    expect(rows([mk({ apiEquivalentCost: c(1) }), mk({ apiEquivalentCost: c(2) })]).apiEquivalentCost).toEqual(c(3));
  });
  test('API の費用集計は従来と同じ', () => {
    const r = rows([mk({ cost: c(1) }), mk({ cost: c(3) })], () => 'api');
    expect(r.billing).toBe('api');
    expect(r.avgCost).toEqual(c(2));
    expect(r.totalCost).toEqual(c(4));
    expect(r.apiEquivalentCost).toBeNull();
    expect(aggregateStats([mk({ cost: c(1) })], 1)[0].avgCost).toEqual(c(1));
  });
  test('合計の費用は API のみで API 換算を含まない', () => {
    const o = aggregateOverall([mk({ cost: c(1) }), mk({ cost: null, apiEquivalentCost: c(50) })]);
    expect(o.totalCost).toEqual(c(1));
  });
});
