import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { StatsView } from '../src/web/components/StatsView';
import { filterRows } from '../src/web/statsViewState';
import { parseRoute } from '../src/web/route';
import type { StatsRow } from '../src/server/statsAggregate';
import type { RecommendResult } from '../src/server/statsRecommend';

const row = (o: Partial<StatsRow> = {}): StatsRow => ({
  kind: '不具合修正', agentKind: 'claude', model: 'opus', count: 5, completionRate: 0.8, passRate: 0.75,
  avgDurationMs: 120000, avgExtraPrompts: 1.5, avgTokens: { input: 1000, output: 500 }, avgCost: { amount: 0.25, currency: 'USD' },
  insufficient: false, ...o,
});
const rows = [row(), row({ agentKind: 'claude', model: '', count: 2, insufficient: true, avgCost: null, avgTokens: null, passRate: null }), row({ kind: '機能追加', model: 'sonnet' })];
const html = (r: StatsRow[], kind = '', recs: { kind: string; result: RecommendResult }[] = []) =>
  renderToStaticMarkup(createElement(StatsView, { rows: r, kinds: ['不具合修正', '機能追加'], kind, onKind: () => {}, recommends: recs }));
const rec = (basis: 'cost' | 'tokens' | 'duration', excluded: { agentKind: string; model: string; reason: string }[] = []): RecommendResult => ({
  recommendation: { agentKind: 'claude', model: 'opus', count: 5, completionRate: 0.8, passRate: 0.75, avgCost: { amount: 0.25, currency: 'USD' }, avgTokens: null, avgDurationMs: 1000 },
  reason: null, basis, excluded,
});
describe('/stats 推奨・散布図（T9）', () => {
  test('推奨の根拠行に比べた指標が出る', () => {
    for (const [b, label] of [['cost', '費用'], ['tokens', 'トークン'], ['duration', '作業時間']] as const) {
      expect(html(rows, '', [{ kind: '不具合修正', result: rec(b) }])).toContain(`比べた指標: ${label}`);
    }
  });
  test('費用不明の候補が除外理由つきで出る', () => {
    const h = html(rows, '', [{ kind: '不具合修正', result: rec('cost', [{ agentKind: 'codex', model: 'x', reason: '費用不明（価格未設定）' }]) }]);
    expect(h).toContain('除外');
    expect(h).toContain('codex');
    expect(h).toContain('費用不明');
  });
  test('トークンが入力・出力・キャッシュ読み取り・書き込みに分かれる', () => {
    const h = html([row({ avgTokens: { input: 1000, output: 500, cacheRead: 200, cacheWrite: 30 } })]);
    for (const t of ['入力 1000', '出力 500', 'キャッシュ読み取り 200', 'キャッシュ書き込み 30']) expect(h).toContain(t);
  });
  test('散布図と全体の数字が描画される', () => {
    const h = html(rows);
    expect(h).toContain('<svg');
    expect(h).toContain('class="scatter"');
    expect(h).toContain('<circle');
    expect(h).toContain('全体');
  });
});

describe('/stats', () => {
  test('種類×種別・モデルの行と指標が表示される', () => {
    const h = html(rows);
    expect(h).toContain('組み合わせ');
    for (const t of ['件数', '完了率', '検証合格率', '平均作業時間', '平均追加指示', '平均トークン／費用']) expect(h).toContain(t);
    expect(h).toContain('claude');
    expect(h).toContain('opus');
    expect(h).toContain('80%');
    expect(h).toContain('75%');
    expect(h).toContain('CLI の既定');
    expect(h).toContain('USD');
  });
  test('件数が閾値未満の行に「実績不足」が出る', () => {
    expect(html(rows).match(/実績不足/g)?.length).toBe(1);
  });
  test('種類で絞り込める', () => {
    expect(filterRows(rows, '機能追加')).toHaveLength(1);
    expect(filterRows(rows, '')).toHaveLength(3);
    const h = html(filterRows(rows, '機能追加'), '機能追加');
    expect(h).toContain('sonnet');
    expect(h).not.toContain('opus');
    expect(html(rows)).toContain('name="kind"');
  });
  test('実績が無いとき空状態が出る', () => {
    expect(html([])).toContain('実績がありません');
  });
  test('ホームへ戻れて、/stats に遷移できる', () => {
    expect(html([])).toContain('href="/"');
    expect(parseRoute('/stats', '')).toEqual({ page: 'stats' });
  });
});
