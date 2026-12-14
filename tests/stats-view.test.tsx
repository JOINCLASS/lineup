import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { StatsView, type KindRecommend } from '../src/web/components/StatsView';
import { filterRows } from '../src/web/statsViewState';
import { parseRoute } from '../src/web/route';
import type { StatsRow } from '../src/server/statsAggregate';
import type { RecommendResult } from '../src/server/statsRecommend';

const row = (o: Partial<StatsRow> = {}): StatsRow => ({
  kind: '不具合修正', agentKind: 'claude', model: 'opus', count: 5, completionRate: 0.8, passRate: 0.8,
  avgDurationMs: 120000, avgExtraPrompts: 1.5, avgTokens: { input: 1000, output: 500 }, avgCost: { amount: 0.25, currency: 'USD' },
  insufficient: false, ...o,
});
const rows = [
  row(),
  row({ agentKind: 'codex', model: 'gpt-5-codex', count: 2, insufficient: true, avgCost: null, passRate: null }),
  row({ kind: '機能追加', model: 'sonnet', count: 7, avgCost: { amount: 0.5, currency: 'USD' } }),
];
const rec = (kind = '不具合修正'): { kind: string; result: RecommendResult } => ({
  kind,
  result: {
    recommendation: { agentKind: 'claude', model: kind === '機能追加' ? 'sonnet' : 'opus', count: 5, completionRate: 0.8, passRate: 0.8, avgCost: { amount: 0.25, currency: 'USD' }, avgTokens: null, avgDurationMs: 1000 },
    reason: null, basis: 'cost', excluded: [],
  },
});
const html = (r: StatsRow[], kind = '不具合修正', recs: KindRecommend[] = [rec(), rec('機能追加')]) =>
  renderToStaticMarkup(createElement(StatsView, { rows: r, kinds: ['不具合修正', '機能追加'], kind, onKind: () => {}, recommends: recs }));
const chart = (h: string) => h.split('<svg class="scatter')[1]?.split('</svg>')[0] ?? '';

describe('/stats（T6）', () => {
  test('全体の数字5つが表示される', () => {
    const h = html(rows);
    expect(h.match(/class="metric"/g)).toHaveLength(5);
    for (const t of ['タスク', '完了率', '検証合格率', '費用の合計', '合格1件あたりの費用']) expect(h).toContain(t);
  });
  test('種類を選ぶと散布図がその種類だけになる', () => {
    expect(chart(html(rows, '機能追加'))).toContain('sonnet');
    expect(chart(html(rows, '機能追加'))).not.toContain('opus');
    expect(chart(html(rows, '不具合修正'))).toContain('opus');
    expect(chart(html(rows, '不具合修正'))).not.toContain('sonnet');
    expect(html(rows, '機能追加')).toContain('aria-pressed="true"');
    expect(filterRows(rows, '機能追加')).toHaveLength(1);
  });
  test('点のラベルが『Agent · モデル n件』になる', () => {
    expect(html(rows)).toMatch(/Claude Code · opus <tspan[^>]*>5件/);
  });
  test('軸の目盛りと単位が出る', () => {
    const h = html(rows);
    expect(h).toContain('100%');
    expect(h).toContain('$0.20');
    expect(h).toContain('1件あたりの平均費用（USD）');
    expect(h).toContain('合格率');
  });
  test('推奨の表は API の推奨そのもの（取得中・取得失敗を「実績がありません」と混ぜない）', () => {
    const table = (h: string) => h.split('種類ごとの推奨')[1].split('</table>')[0];
    // API が claude · sonnet を推奨 → 表にも散布図の推奨の点にも同じ組み合わせが出る
    const api: RecommendResult = { ...rec().result, recommendation: { ...rec().result.recommendation!, model: 'sonnet' } } as RecommendResult;
    const rs = [{ kind: '不具合修正', result: api }];
    const sonnetRows = [row({ model: 'sonnet' }), row({ model: 'opus', avgCost: { amount: 0.9, currency: 'USD' } })];
    const h = html(sonnetRows, '不具合修正', rs);
    const t = table(h);
    expect(t).toContain('Claude Code');
    expect(t).toContain('sonnet');
    expect(t).not.toContain('推奨なし');
    expect(chart(h)).toMatch(/sonnet <tspan[^>]*>5件 · 推奨/);
    // 取得中（entry なし）
    const loading = table(html(sonnetRows, '不具合修正', []));
    expect(loading).toContain('読み込み中');
    expect(loading).not.toContain('実績がありません');
    // 取得失敗
    expect(table(html(sonnetRows, '不具合修正', [{ kind: '不具合修正', result: null }]))).toContain('取得できませんでした');
    // API が推奨なしと返したときは理由をそのまま出す
    const none: RecommendResult = { recommendation: null, reason: '件数不足', basis: null, excluded: [] };
    expect(table(html(sonnetRows, '不具合修正', [{ kind: '不具合修正', result: none }]))).toContain('推奨なし · 件数不足');
  });
  test('種類の名前は欠けても title で全文が見える', () => {
    expect(html(rows)).toContain('class="kind-cell" title="不具合修正"');
  });
  test('推奨の点が区別される', () => {
    const h = html(rows);
    expect(h).toContain('lbl-rec');
    expect(h).toContain('推奨');
    expect(h).toContain('class="chart-legend"');
  });
  test('種類ごとの推奨の表と組み合わせの表がある', () => {
    const h = html(rows);
    expect(h).toContain('種類ごとの推奨');
    expect(h).toContain('の組み合わせ');
    expect(html(rows, '不具合修正')).toContain('実績不足');
    expect(html(rows, '不具合修正')).toContain('費用不明');
  });
  test('実績が無いとき空状態が出て、/stats に遷移できる', () => {
    expect(html([], '')).toContain('実績がありません');
    expect(parseRoute('/stats', '')).toEqual({ page: 'stats' });
  });
});
