// T3: 単価不明の課金状態（unknown）と、費用・Stats での扱い
import { mkdtempSync, realpathSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { resolveBilling } from '../src/shared/task';
import { loadTaskConfig } from '../src/server/taskConfig';
import { loadLineupDemo } from '../src/server/lineupDemo';
import { aggregateOverall, aggregateStats } from '../src/server/statsAggregate';
import { TaskViewView } from '../src/web/components/TaskView';
import { StatsView } from '../src/web/components/StatsView';
import type { StatsRow } from '../src/server/statsAggregate';
import type { TaskRow } from '../src/web/taskListState';
import type { Task } from '../src/shared/task';

const price = { input: 3, output: 15, currency: 'USD' };

describe('resolveBilling の「不明」', () => {
  test('設定に行が無いモデルが不明になる', () => {
    expect(resolveBilling(undefined)).toBe('unknown');
  });
  test('単価も billing も無いモデルが不明になる', () => {
    expect(resolveBilling({})).toBe('unknown');
  });
  test('billing: subscription のときだけ定額になる', () => {
    expect(resolveBilling({ billing: 'subscription' })).toBe('subscription');
    expect(resolveBilling({ price })).toBe('api');
    expect(resolveBilling({ billing: 'api' })).toBe('api');
  });
});

const task = (o: Partial<TaskRow> = {}): TaskRow => ({
  id: 't1', title: 'x', prompt: 'p', kind: '不具合修正', agentKind: 'claude', model: 'mystery', baseBranch: 'main',
  workspaceId: 'w1', status: 'completed', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', state: 'done', ...o,
});
const taskView = (t: TaskRow) => renderToStaticMarkup(createElement(TaskViewView, {
  task: t, changes: [], selected: null, busy: false, error: '',
  terminal: null, viewer: null, now: Date.parse('2026-01-01T00:18:00Z'),
  onSelect: () => {}, onVerify: () => {}, onComplete: () => {}, onAbort: () => {},
  onRename: () => {}, onFixByAgent: () => {}, onFocusTerminal: () => {},
}));

describe('費用の表示', () => {
  test('不明モデルの費用が「—」と小さい注記「単価が未設定」で表示される（T2: CostDisplay）', () => {
    const h = taskView(task({ billing: 'unknown', cost: null, metrics: { tokens: { input: 10, output: 5 } } } as never));
    expect(h).toContain('<span class="cost-amount muted">—</span><small class="cost-note">単価が未設定');
  });
});

describe('Stats の不明モデル', () => {
  const row = (o: Partial<StatsRow>): StatsRow => ({
    kind: '不具合修正', agentKind: 'claude', model: 'opus', count: 5, completionRate: 1, passRate: 1, passCount: 5, verifiedCount: 5,
    avgDurationMs: 1000, avgExtraPrompts: 0, avgTokens: null, avgCost: { amount: 1, currency: 'USD' }, totalCost: { amount: 5, currency: 'USD' },
    insufficient: false, billing: 'api', ...o,
  });
  const view = (rows: StatsRow[]) => renderToStaticMarkup(createElement(StatsView, { rows, kinds: ['不具合修正'], kind: '不具合修正', onKind: () => {}, recommends: [] }));
  test('不明モデルを「単価が無いため費用に入れない」と示し合計から除く', () => {
    const h = view([row({}), row({ model: 'mystery', billing: 'unknown', avgCost: { amount: 100, currency: 'USD' }, totalCost: { amount: 500, currency: 'USD' } })]);
    expect(h).toContain('単価が無いため費用に入れない');
    expect(h).toContain('$5.00');
    expect(h).not.toContain('$505');
    expect(h).not.toContain('$100');
  });
  test('サーバーの集計も不明モデルの費用を合計に入れない', () => {
    const t = (model: string, amount: number): Task => ({
      id: model, title: 't', prompt: 'p', kind: '不具合修正', agentKind: 'claude', model, baseBranch: 'main', workspaceId: 'w', status: 'completed',
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', finishedAt: '2026-01-01T00:10:00Z',
      metrics: { durationMs: 1, extraPrompts: 0, verifyResult: 'passed', verifyRuns: 1, outcome: 'done', filesChanged: 1, linesAdded: 1, linesDeleted: 0, cost: { amount, currency: 'USD' } },
    } as never);
    const tasks = [t('opus', 1), t('mystery', 100)];
    const billingOf = (x: Task) => (x.model === 'mystery' ? ('unknown' as const) : ('api' as const));
    expect(aggregateOverall(tasks, billingOf).totalCost?.amount).toBe(1);
    const rows = aggregateStats(tasks, 1, billingOf);
    expect(rows.find((r) => r.model === 'mystery')).toMatchObject({ billing: 'unknown', totalCost: null, avgCost: null });
  });
});

describe('LINEUP_DEMO の単価', () => {
  test('見本のモデルが見本の単価を持ち、費用の図が出る', () => {
    const demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: realpathSync(mkdtempSync(join(tmpdir(), 'wb-bu-'))) })!;
    const cfg = loadTaskConfig(demo.repo, true);
    const billingOf = (t: Task) => resolveBilling(cfg.models.find((m) => m.agentKind === t.agentKind && m.model === t.model));
    const stored = demo.tasks.filter((t) => t.metrics);
    expect(stored.length).toBeGreaterThan(0);
    for (const t of stored) expect(billingOf(t), `${t.agentKind}/${t.model}`).not.toBe('unknown');
    const rows = aggregateStats(demo.tasks, 3, billingOf);
    const html = renderToStaticMarkup(createElement(StatsView, { rows, kinds: [...new Set(rows.map((r) => r.kind))], kind: rows[0].kind, onKind: () => {}, recommends: [] }));
    expect(html).toContain('class="scatter');
    expect(readFileSync(join(demo.repo, 'workbench.config.json'), 'utf8')).toContain('price');
  });
});
