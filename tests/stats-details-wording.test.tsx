// T8: Stats の細部・種類の推定・言葉と表示のずれ
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { StatsView } from '../src/web/components/StatsView';
import { TaskViewView } from '../src/web/components/TaskView';
import { aggregateStats, type StatsRow } from '../src/server/statsAggregate';
import { inferKind } from '../src/web/composeState';
import { lastLines } from '../src/web/format';
import type { Task } from '../src/shared/task';
import type { TaskRow } from '../src/web/taskListState';

const row = (o: Partial<StatsRow> = {}): StatsRow => ({
  kind: '不具合修正', agentKind: 'claude', model: 'opus', count: 5, completionRate: 0.8, passRate: 0.8,
  avgDurationMs: 120000, avgExtraPrompts: 1.5, avgTokens: null, avgCost: { amount: 0.25, currency: 'USD' }, insufficient: false, ...o,
});
const html = (rows: StatsRow[], kind: string) =>
  renderToStaticMarkup(createElement(StatsView, { rows, kinds: ['不具合修正', '機能追加'], kind, onKind: () => {}, recommends: [] }));

describe('T8 Stats の細部', () => {
  test('待たせて Discard した平均時間が実作業時間になる', () => {
    const t = {
      id: 't', title: 't', prompt: 'p', kind: '機能追加', agentKind: 'claude', model: 'opus', baseBranch: 'main', workspaceId: 'w',
      status: 'discarded', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T01:00:00Z', finishedAt: '2026-01-01T01:00:00Z',
      stateHistory: [{ state: 'working', at: '2026-01-01T00:00:00Z' }, { state: 'attention', at: '2026-01-01T00:01:00Z' }, { state: 'discarded', at: '2026-01-01T01:00:00Z' }],
      metrics: { durationMs: 3_600_000, extraPrompts: 0, verifyResult: 'notRun', verifyRuns: 0, outcome: 'abandoned', filesChanged: null, linesAdded: null, linesDeleted: null, tokens: null, cost: null },
    } as unknown as Task;
    expect(aggregateStats([t], 3)[0].avgDurationMs).toBe(60_000);
  });
  test('同じ合格率の点が重ならない', () => {
    const h = html([row({ model: 'a', avgCost: { amount: 0.25, currency: 'USD' } }), row({ model: 'b', avgCost: { amount: 0.26, currency: 'USD' } }), row({ model: 'c', avgCost: { amount: 1, currency: 'USD' } })], '不具合修正');
    const cs = [...h.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
    expect(cs.length).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) expect(Math.hypot(cs[i][0] - cs[j][0], cs[i][1] - cs[j][1])).toBeGreaterThanOrEqual(10);
  });
  test('未検証の除外理由が「費用が取れない」でない', () => {
    const h = html([row({ model: 'a' }), row({ model: 'b', passRate: null, avgCost: { amount: 0.5, currency: 'USD' } })], '不具合修正');
    expect(h).toContain('検証が未実行のため');
    expect(h).not.toContain('費用が取れない');
    expect(html([row(), row({ model: 'c', avgCost: null })], '不具合修正')).toContain('費用が取れないため');
  });
  test('「すべて」の表で同じモデルが1行になり local が統一される', () => {
    const rows = [row({ kind: '不具合修正', model: 'opus' }), row({ kind: '機能追加', model: 'opus' }), row({ kind: '不具合修正', agentKind: 'ollama', model: 'local' }), row({ kind: '機能追加', agentKind: 'ollama', model: 'Local' })];
    const tbody = html(rows, '').split('<tbody>').pop()!;
    expect(tbody.match(/<tr[ >]/g)).toHaveLength(2);
    expect(tbody).toContain('local');
    expect(tbody).not.toContain('Local');
  });
});

describe('T8 種類の推定', () => {
  test('「README のエラー表を更新して」がドキュメント系', () => expect(inferKind('README のエラー表を更新して')).toBe('ドキュメント'));
  test('「ユーザー一覧に検索を付けて」が機能追加で、直前の種類を引き継がない', () => {
    expect(inferKind('ユーザー一覧に検索を付けて')).toBe('機能追加');
    expect(inferKind('こんにちは')).toBeNull();
  });
});

describe('T8 言葉と表示', () => {
  const view = (o: Partial<TaskRow>) => renderToStaticMarkup(createElement(TaskViewView, {
    task: { id: 't1', title: 't', prompt: 'p', kind: '不具合修正', agentKind: 'claude', model: 'sonnet', baseBranch: 'main', workspaceId: 'w1', status: 'active', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', state: 'working', ...o } as TaskRow,
    changes: [], selected: null, message: '', busy: false, error: '', terminal: null, viewer: null, now: Date.parse('2026-01-01T00:18:00Z'),
    onSelect: () => {}, onMessage: () => {}, onSend: () => {}, onVerify: () => {}, onComplete: () => {}, onAbort: () => {},
    onRename: () => {}, onFixByAgent: () => {}, onFocusTerminal: () => {},
  }));
  test('使用量が無いとき「単価が未設定」が出ない', () => {
    expect(view({})).not.toContain('単価が未設定');
    expect(view({ metrics: { tokens: { input: 10, output: 5 } } } as never)).toContain('単価が未設定');
  });
  test('Workspaces の出力に \\r が含まれない', () => {
    expect(lastLines('a\r\nb\rc\r\n').join('\n')).not.toContain('\r');
  });
});
