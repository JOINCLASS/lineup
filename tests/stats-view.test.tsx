import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { StatsView } from '../src/web/components/StatsView';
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
const html = (r: StatsRow[], kind = '不具合修正', recs = [rec(), rec('機能追加')]) =>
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
