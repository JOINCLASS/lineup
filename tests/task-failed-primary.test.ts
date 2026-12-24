import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { TaskViewView } from '../src/web/components/TaskView';
import { aggregateStats } from '../src/server/statsAggregate';
import { isFailedTask } from '../src/shared/task';
import type { Task } from '../src/shared/task';
import type { TaskRow } from '../src/web/taskListState';

const row = (o: Record<string, unknown>): TaskRow => ({
  id: 't1', title: 't', prompt: 'p', kind: '機能追加', agentKind: 'claude', model: 'opus', baseBranch: 'main',
  workspaceId: 'w', status: 'active', state: 'stopped', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
  changes: { files: 0, added: 0, deleted: 0 }, ...o,
}) as never;
const view = (t: TaskRow, withRestart = true) => renderToStaticMarkup(createElement(TaskViewView, {
  task: t, changes: [], selected: null, message: '', busy: false, error: '', terminal: null, viewer: null, now: Date.parse('2026-01-01T00:18:00Z'),
  onSelect: () => {}, onMessage: () => {}, onSend: () => {}, onVerify: () => {}, onComplete: () => {}, onAbort: () => {},
  onRename: () => {}, onFixByAgent: () => {}, onFocusTerminal: () => {}, ...(withRestart ? { onRestart: () => {} } : {}),
}));
const primaries = (html: string) => [...html.matchAll(/<button[^>]*class="btn primary"[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));

describe('失敗タスクの primary（E4）', () => {
  test('終了コード 1 で落ちたタスクの primary は「起動し直す」で「完了にする」ではない', () => {
    for (const withRestart of [true, false]) {
      const p = primaries(view(row({ exitCode: 1 }), withRestart));
      expect(p).not.toContain('完了にする');
      if (withRestart) expect(p).toContain('起動し直す');
    }
  });
  test('正常終了（終了コード 0）で変更なしなら従来どおり primary は「完了にする」', () => {
    expect(primaries(view(row({ exitCode: 0 }), false))).toContain('完了にする');
  });
  test('isFailedTask は終了コード ≠ 0 だけ真', () => {
    expect(isFailedTask({ exitCode: 1 })).toBe(true);
    expect(isFailedTask({ demoExitCode: 2 })).toBe(true);
    expect(isFailedTask({ exitCode: 0 })).toBe(false);
    expect(isFailedTask({})).toBe(false);
  });
  test('失敗タスクは完了率の分子にも分母にも入らない', () => {
    const mk = (id: string, over: Partial<Task>): Task => ({
      id, title: 't', prompt: 'p', kind: 'k', agentKind: 'claude', model: 'm', baseBranch: 'main', workspaceId: 'w', status: 'completed',
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
      metrics: { durationMs: 1, extraPrompts: 0, verifyResult: 'notRun', verifyRuns: 0, outcome: 'done', filesChanged: null, linesAdded: null, linesDeleted: null, tokens: null, cost: null },
      ...over,
    }) as Task;
    const rows = aggregateStats([mk('a', {}), mk('b', { exitCode: 1 }), mk('c', { exitCode: 1 })], 1);
    expect(rows[0].count).toBe(1);
    expect(rows[0].completionRate).toBe(1);
  });
});
