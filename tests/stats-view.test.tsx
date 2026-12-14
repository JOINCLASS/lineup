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
  test('minCount: 2 で凡例が「2 件以上」になる', () => {
    const h = renderToStaticMarkup(createElement(StatsView, { rows, kinds: ['不具合修正', '機能追加'], kind: '不具合修正', onKind: () => {}, recommends: [], minCount: 2, minPassRate: 0.9 }));
    expect(h).toContain('2 件以上');
    expect(h).toContain('2 件未満（実績不足）');
    expect(h).not.toContain('3 件以上');
    expect(h).toContain('基準の合格率 90%');
  });
  test('横軸目盛りが 4〜6 本になる', () => {
    for (const costs of [[0.05], [0.25, 0.5], [3, 1.2], [12, 0.3], [0.001]]) {
      const rs = costs.map((c, i) => row({ model: `m${i}`, avgCost: { amount: c, currency: 'USD' } }));
      const c = chart(html(rs));
      const ticks = c.match(/<text class="axis" x="[\d.]+" y="\d+" text-anchor="middle">\$/g) ?? [];
      expect(ticks.length, JSON.stringify(costs)).toBeGreaterThanOrEqual(4);
      expect(ticks.length, JSON.stringify(costs)).toBeLessThanOrEqual(6);
    }
  });
  test('点の名前が軸文字・他の名前と重ならない', () => {
    const rs = [
      row({ model: 'top', passRate: 1, avgCost: { amount: 0.1, currency: 'USD' } }),
      row({ model: 'bottom', passRate: 0.5, avgCost: { amount: 0.1, currency: 'USD' } }),
      row({ model: 'right', passRate: 0.7, avgCost: { amount: 1, currency: 'USD' } }),
      row({ model: 'near', passRate: 0.72, avgCost: { amount: 0.95, currency: 'USD' } }),
    ];
    const c = chart(html(rs));
    const W = 560, H = 276, L = 52, T = 28, B = 44;
    const boxes = [...c.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)" text-anchor="(\w+)"[^>]*>(.*?)<\/text>/g)].map((m) => {
      const w = m[4].replace(/<[^>]+>/g, '').length * 7;
      const x0 = m[3] === 'start' ? +m[1] : +m[1] - w;
      return { x0, x1: x0 + w, y0: +m[2] - 11, y1: +m[2] + 3 };
    });
    expect(boxes).toHaveLength(4);
    for (const b of boxes) {
      expect(b.x0).toBeGreaterThanOrEqual(L);
      expect(b.x1).toBeLessThanOrEqual(W);
      expect(b.y0).toBeGreaterThanOrEqual(T);
      expect(b.y1).toBeLessThanOrEqual(H - B);
    }
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1).toBe(false)));
  });
  test('Stats 画面は API の件数から割り算だけで 89%・$1.575 を出す', () => {
    const overall = { verifiedCount: 9, passCount: 8, costedPassCount: 4, totalCost: { amount: 6.3, currency: 'USD' }, costPerPass: null, period: null };
    const h = renderToStaticMarkup(createElement(StatsView, { rows, kinds: ['不具合修正'], kind: '', onKind: () => {}, recommends: [], overall }));
    expect(h).toContain('89%');
    expect(h).toContain('$1.575');
    // 未検証だけなら合格率は出さない
    const none = renderToStaticMarkup(createElement(StatsView, { rows, kinds: ['不具合修正'], kind: '', onKind: () => {}, recommends: [], overall: { ...overall, verifiedCount: 0, passCount: 0, costedPassCount: 0 } }));
    expect(none).not.toContain('89%');
  });
});
