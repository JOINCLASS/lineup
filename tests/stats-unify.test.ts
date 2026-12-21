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

// ---- T3: 画面側の計算統一と上の帯 ----
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StatsView } from '../src/web/components/StatsView';
import { parseRoute, statsHref } from '../src/web/route';

const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const metric = (h: string, k: string) => {
  const m = h.match(new RegExp(`<div class="k">${k}</div><div class="v">(.*?)</div><div class="sub">(.*?)</div>`));
  return { v: text(m?.[1] ?? '').trim(), sub: text(m?.[2] ?? '').trim() };
};
const view = (tasks: Task[], kind: string, kinds: string[], extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(StatsView, {
    rows: aggregateStats(tasks, 1), kinds, kind, onKind: () => {}, overall: summarizeStats(tasks.filter((t) => !kind || t.kind === kind)), allOverall: summarizeStats(tasks), ...extra,
  } as never));

describe('T3: 画面の数字は shared の関数と手計算に一致する', () => {
  const A = (m: Partial<TaskMetrics>, o: Partial<Task> = {}) => mk(m, { kind: '機能追加', ...o });
  const B = (m: Partial<TaskMetrics>) => mk(m, { kind: '調査' });
  const tasks = [
    A({ verifyResult: 'passed', cost: usd(3) }), A({ verifyResult: 'passed', cost: usd(2) }), A({ verifyResult: 'failed', outcome: 'abandoned', cost: usd(4) }),
    B({ verifyResult: 'passed', cost: usd(1) }), B({ verifyResult: 'notRun', cost: usd(1) }), B({ verifyResult: 'notRun', cost: usd(1) }), B({ verifyResult: 'notRun', cost: usd(1) }),
  ];
  const kinds = ['機能追加', '調査'];
  test('「すべて」: 合格率 3/4・費用合計 $13.00・合格1件あたり 13÷3 = $4.333（表の合併行も同じ）', () => {
    const h = view(tasks, '', kinds);
    expect(metric(h, '検証合格率').v).toBe('75%');
    expect(metric(h, '費用の合計').v).toBe('$13.00');
    expect(metric(h, '合格1件あたりの費用').v).toBe('$4.333');
    const body = h.split('<tbody>').pop()!;
    expect(text(body)).toContain('75%');
    expect(text(body)).toContain('$4.33');
    expect(text(body)).toContain('86%'); // 完了率 6/7（合格率の列は 75%。率の平均 86% にならない）
  });
  test('種類を選ぶと 9÷2 = $4.50・合格率 2/3', () => {
    const h = view(tasks, '機能追加', kinds);
    expect(metric(h, '検証合格率').v).toBe('67%');
    expect(metric(h, '費用の合計').v).toBe('$9.00');
    expect(metric(h, '合格1件あたりの費用').v).toBe('$4.50');
    expect(text(h.split('<tbody>').pop()!)).toContain('$4.50');
  });
  test('変更なしの完了は失敗・Discard に数えない（完了 2・Discard 1）', () => {
    const ts = [A({ verifyResult: 'passed' }), A({ verifyResult: 'passed' }, { noChanges: true }), A({ verifyResult: 'failed', outcome: 'abandoned' })];
    const h = view(ts, '機能追加', ['機能追加']);
    expect(metric(h, '完了率').sub).toBe('完了 2 · Discard 1');
    expect(metric(h, '完了率').v).toBe('67%');
  });
});

describe('T3: 上の帯', () => {
  const tasks = [mk({ verifyResult: 'passed', cost: usd(1) }, { kind: '機能追加' })];
  test('期間は選択の箱（combobox）で、チップではない', () => {
    const h = view(tasks, '機能追加', ['機能追加'], { period: 30, onPeriod: () => {} });
    expect(h).toMatch(/role="combobox"[^>]*aria-label="期間"|aria-label="期間"[^>]*role="combobox"/);
    expect(text(h)).toContain('30日');
    expect(h).not.toContain('radiogroup" aria-label="期間"');
  });
  test('0 件の種類はチップに出ない', () => {
    const h = view(tasks, '機能追加', ['機能追加', '調査', 'ドキュメント']);
    const chips = h.split('aria-label="種類"')[1].split('</header>')[0];
    expect(chips).toContain('機能追加');
    expect(chips).not.toContain('調査');
    expect(chips).not.toContain('ドキュメント');
  });
  test('実績 0（全期間）は設計 7.11 の見出しと1文だけで、チップ・期間・数字を出さない', () => {
    const h = renderToStaticMarkup(createElement(StatsView, { rows: [], kinds: ['機能追加'], kind: '', onKind: () => {}, period: null, onPeriod: () => {} } as never));
    expect(text(h)).toContain('まだ実績がありません');
    expect(text(h)).toContain('タスクを完了か Discard すると、ここで Agent · モデルを比べられます。');
    expect(h).not.toContain('aria-label="種類"');
    expect(h).not.toContain('aria-label="期間"');
    expect(h).not.toContain('class="metric"');
  });
  test('種類と期間がアドレスに残り、再読込（parseRoute）で復元される', () => {
    const href = statsHref({ kind: '機能追加', days: 7 });
    const [path, search] = href.split('?');
    expect(path).toBe('/stats');
    expect(parseRoute(path, `?${search}`)).toEqual({ page: 'stats', kind: '機能追加', days: 7 });
    // 期間の初期値は過去 30 日。「すべて」は range=all で残す
    expect(statsHref({ days: null })).toBe('/stats?range=all');
    expect(statsHref({ kind: '' })).toBe('/stats?kind=all');
    expect(parseRoute('/stats', '?kind=all')).toEqual({ page: 'stats', kind: '' });
    expect(parseRoute('/stats', '')).toEqual({ page: 'stats' });
    expect(parseRoute('/stats', '?range=all&kind=%E8%AA%BF%E6%9F%BB')).toEqual({ page: 'stats', kind: '調査', days: null });
  });
});

// ---- 第5版K T2: 「変更なしの完了」の数え方を共通関数 1 か所に ----
import { isNoChangeDone } from '../src/shared/stats';

describe('r10-#3: 変更なしの完了の数え方', () => {
  const ts = () => [
    mk({ verifyResult: 'passed' }, { kind: '機能追加' }),
    mk({ verifyResult: 'passed' }, { kind: '機能追加', noChanges: true }),
    mk({ verifyResult: 'failed' }, { kind: '機能追加' }),
    mk({ verifyResult: 'failed', outcome: 'abandoned' }, { kind: '機能追加' }),
  ];
  test('共通関数: 変更なしで完了したものだけが true（Discard は false）', () => {
    const [a, b, , d] = ts();
    expect(isNoChangeDone(a)).toBe(false);
    expect(isNoChangeDone(b)).toBe(true);
    expect(isNoChangeDone({ ...d, noChanges: true })).toBe(false);
  });
  test('変更なしの完了は完了数に含まれ、合格率の分母から除かれる', () => {
    const t = ts();
    const row = aggregateStats(t, 1)[0];
    expect(row.completionRate).toBe(3 / 4);
    expect(row.verifiedCount).toBe(3);
    expect(row.passRate).toBe(1 / 3);
    const o = summarizeStats(t);
    expect(o.verifiedCount).toBe(3);
    expect(o.passRate).toBe(1 / 3);
  });
  test('上の数字・行の完了率・合格率が同じ定義で一致する', () => {
    const h = view(ts(), '機能追加', ['機能追加']);
    expect(metric(h, '完了率').v).toBe('75%');
    expect(metric(h, '完了率').sub).toBe('完了 3 · Discard 1');
    expect(metric(h, '検証合格率').v).toBe('33%');
    const body = text(h.split('<tbody>').pop()!);
    expect(body).toContain('75%');
    expect(body).toContain('33%');
  });
});
