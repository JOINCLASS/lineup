// T5: 推奨関数
import { describe, expect, test } from 'vitest';
import { recommend, recommendSubscription, recommendByBilling } from '../src/server/statsRecommend';
import { aggregateStats, type StatsRow } from '../src/server/statsAggregate';

describe('T5: 推奨は作業時間を使う', () => {
  test('所要時間が長くても作業時間（workMs）が短い方が推奨される', () => {
    let n = 0;
    const mk = (model: string, workMs: number, durationMs: number) =>
      ({
        id: 'r' + ++n, title: 't', prompt: 'p', kind: '機能追加', agentKind: 'claude', model, baseBranch: 'main', workspaceId: 'w',
        status: 'completed', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', workMs,
        metrics: { durationMs, extraPrompts: 0, verifyResult: 'passed', verifyRuns: 1, outcome: 'done', filesChanged: 1, linesAdded: 1, linesDeleted: 0, tokens: null, cost: null },
      }) as never;
    const tasks = [0, 1, 2].flatMap(() => [mk('a', 100, 9000), mk('b', 500, 600)]);
    const r = recommend(aggregateStats(tasks, 3), '機能追加');
    expect(r.basis).toBe('duration');
    expect(r.recommendation?.model).toBe('a');
  });
});

const row = (o: Partial<StatsRow> = {}): StatsRow => ({
  kind: '機能追加', agentKind: 'claude', model: 'opus', count: 5, completionRate: 1, passRate: 1,
  avgDurationMs: 1000, avgExtraPrompts: 0, avgTokens: null, avgCost: null, insufficient: false, ...o,
});
const cost = (amount: number) => ({ amount, currency: 'USD' });

describe('recommend', () => {
  test('件数不足の組み合わせが候補から除かれる', () => {
    const r = recommend([row({ model: 'a', count: 2, avgCost: cost(0.1) }), row({ model: 'b', avgCost: cost(1) })], '機能追加');
    expect(r.recommendation?.model).toBe('b');
  });
  test('完了率または検証合格率が基準未満のものが除かれる', () => {
    const r = recommend([
      row({ model: 'a', completionRate: 0.5, avgCost: cost(0.1) }),
      row({ model: 'c', passRate: 0.7, avgCost: cost(0.1) }),
      row({ model: 'b', avgCost: cost(1) }),
    ], '機能追加');
    expect(r.recommendation?.model).toBe('b');
  });
  test('候補のうち平均費用が最小のものが選ばれる', () => {
    const r = recommend([row({ model: 'a', avgCost: cost(2) }), row({ model: 'b', avgCost: cost(1) })], '機能追加');
    expect(r.recommendation).toMatchObject({ agentKind: 'claude', model: 'b', count: 5, passRate: 1, avgCost: cost(1) });
  });
  test('費用が無ければ平均トークン、それも無ければ平均作業時間', () => {
    const t = recommend([
      row({ model: 'a', avgTokens: { input: 100, output: 100 } }),
      row({ model: 'b', avgTokens: { input: 10, output: 10 } }),
    ], '機能追加');
    expect(t.recommendation?.model).toBe('b');
    const d = recommend([row({ model: 'a', avgDurationMs: 500 }), row({ model: 'b', avgDurationMs: 100 })], '機能追加');
    expect(d.recommendation?.model).toBe('b');
  });
  test('通貨が混在するときは金額で比べずトークンで比べる', () => {
    const r = recommend([
      row({ model: 'a', avgCost: { amount: 0.5, currency: 'USD' }, avgTokens: { input: 100, output: 100 } }),
      row({ model: 'b', avgCost: { amount: 80, currency: 'JPY' }, avgTokens: { input: 10, output: 10 } }),
    ], '機能追加');
    expect(r.recommendation?.model).toBe('b');
  });
  test('候補が無ければ理由つきで推奨なし', () => {
    expect(recommend([], '機能追加')).toMatchObject({ recommendation: null, reason: expect.stringContaining('実績') });
    expect(recommend([row({ count: 1 })], '機能追加').reason).toContain('件数不足');
    expect(recommend([row({ completionRate: 0.1 })], '機能追加').reason).toContain('基準未満');
  });
  test('設定で基準と最小件数を変えられる', () => {
    const rows = [row({ count: 2, completionRate: 0.6, passRate: 0.6 })];
    expect(recommend(rows, '機能追加').recommendation).toBeNull();
    expect(recommend(rows, '機能追加', { minCount: 2, minCompletionRate: 0.5, minPassRate: 0.5 }).recommendation).not.toBeNull();
  });
  test('検証合格率が null の組み合わせは候補にならない', () => {
    const r = recommend([row({ passRate: null })], '機能追加');
    expect(r.recommendation).toBeNull();
    expect(r.reason).toContain('基準未満');
  });
  test('費用不明の候補は推奨から除外され理由が付く', () => {
    const r = recommend([row({ model: 'a', avgCost: null }), row({ model: 'b', avgCost: cost(5) })], '機能追加');
    expect(r.recommendation?.model).toBe('b');
    expect(r.basis).toBe('cost');
    expect(r.excluded).toEqual([expect.objectContaining({ agentKind: 'claude', model: 'a', reason: expect.stringContaining('費用不明') })]);
  });
  test('費用が皆無ならトークンで比べ basis が tokens になる', () => {
    const r = recommend([
      row({ model: 'a', avgTokens: { input: 100, output: 100 } }),
      row({ model: 'b', avgTokens: { input: 10, output: 10, cacheRead: 5, cacheWrite: 0 } }),
    ], '機能追加');
    expect(r.recommendation?.model).toBe('b');
    expect(r.basis).toBe('tokens');
  });
  test('トークンも無ければ作業時間で比べ basis が duration になる', () => {
    const r = recommend([row({ model: 'a', avgDurationMs: 500 }), row({ model: 'b', avgDurationMs: 100 })], '機能追加');
    expect(r.basis).toBe('duration');
    expect(r.recommendation?.model).toBe('b');
  });
  test('他の種類の行は無視される', () => {
    expect(recommend([row({ kind: '調査' })], '機能追加').recommendation).toBeNull();
  });
});

describe('T5: 定額（subscription）の推薦', () => {
  const sub = (o: Partial<StatsRow> = {}) => row({ billing: 'subscription', weightedTokensPerPass: 1000, passCount: 5, ...o });
  test('定額の Agent 同士が重み付きトークンと合格率で比較される', () => {
    const r = recommendSubscription([sub({ model: 'a', weightedTokensPerPass: 2000 }), sub({ model: 'b', weightedTokensPerPass: 500 })], '機能追加');
    expect(r.recommendation?.model).toBe('b');
    expect(r.basis).toBe('weightedTokens');
    const tie = recommendSubscription([sub({ model: 'a', passRate: 0.8 }), sub({ model: 'b', passRate: 1 })], '機能追加');
    expect(tie.recommendation?.model).toBe('b');
  });
  test('API の Agent の推薦結果が従来と変わらない', () => {
    const rows = [row({ model: 'a', avgCost: cost(2) }), row({ model: 'b', avgCost: cost(1) })];
    const r = recommendByBilling(rows, '機能追加');
    expect(r.api).toEqual(recommend(rows, '機能追加'));
    expect(r.api.recommendation?.model).toBe('b');
  });
  test('定額と API が同じ順位表で費用比較されず billing ごとに別の推薦になる', () => {
    const rows = [row({ model: 'api', billing: 'api', avgCost: cost(5) }), sub({ model: 'sub', avgCost: cost(0.01) })];
    const r = recommendByBilling(rows, '機能追加');
    expect(r.api.recommendation?.model).toBe('api');
    expect(r.subscription.recommendation?.model).toBe('sub');
    expect(recommend(rows, '機能追加').recommendation?.model).toBe('api');
  });
  test('合格データが不足する定額では推薦を出さない', () => {
    const r = recommendSubscription([sub({ passCount: 0, weightedTokensPerPass: null, passRate: 0 })], '機能追加');
    expect(r.recommendation).toBeNull();
    const r2 = recommendSubscription([sub({ passRate: null, noChangeCount: 0 })], '機能追加');
    expect(r2.recommendation).toBeNull();
  });
});

describe('T2: 調査タスク（全件が変更なし完了）の検証は対象外', () => {
  const research = (o: Partial<StatsRow> = {}) =>
    row({ kind: '調査', model: 'r', count: 3, passRate: null, verifiedCount: 0, passCount: 0, noChangeCount: 3, avgCost: cost(0.5), ...o });
  test('検証合格率が null でも全件変更なしなら推奨の候補になる', () => {
    expect(recommend([research()], '調査').recommendation?.model).toBe('r');
  });
  test('調査の行は検証失敗・未実行扱いで除外されず、費用が最小のものが選ばれる', () => {
    const r = recommend([research({ model: 'a', avgCost: cost(1) }), research({ model: 'b', avgCost: cost(0.2) })], '調査');
    expect(r.recommendation?.model).toBe('b');
    expect(r.reason).toBeNull();
  });
  test('変更ありで検証が未実行の行は従来どおり候補にならない', () => {
    expect(recommend([row({ passRate: null, noChangeCount: 0, avgCost: cost(0.1) })], '機能追加').recommendation).toBeNull();
  });
  test('一部だけ変更なしの行は対象外にならない', () => {
    expect(recommend([research({ noChangeCount: 1 })], '調査').recommendation).toBeNull();
  });
});
