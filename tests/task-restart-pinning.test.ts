// T3: 再起動後に taskSession が無いとき、別 Agent に戻らず「止まっている」を返し、起動し直せる
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { taskSession } from '../src/server/taskManager';
import { TaskViewView } from '../src/web/components/TaskView';
import type { TaskRow } from '../src/web/taskListState';

const sessions = [{ id: 'manual-1', kindId: 'claude' }, { id: 'manual-2', kindId: 'codex' }];

describe('再起動後の Agent 固定', () => {
  test('taskSession が無いとき同じ Workspace の別 Agent を選ばない', () => {
    expect(taskSession(sessions, { agentKind: 'claude', agentSessionId: 'gone', launchedAtMs: 1 })).toBeUndefined();
  });
  test('起動記録の無い旧データは従来どおり種別で探す', () => {
    expect(taskSession(sessions, { agentKind: 'claude' })?.id).toBe('manual-1');
  });
});

const task = (o: Partial<TaskRow> = {}): TaskRow => ({
  id: 't1', title: 'T', prompt: 'p', kind: '調査', agentKind: 'claude', model: 'haiku', baseBranch: 'main',
  workspaceId: 'w1', status: 'active', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', state: 'stopped', ...o,
});
const view = (t: TaskRow, extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(TaskViewView, {
    task: t, changes: [{ path: 'a.ts', status: 'M', staged: false } as never], selected: null, message: '', busy: false, error: '',
    terminal: createElement('div'), viewer: createElement('div'), now: Date.parse('2026-01-01T00:18:00Z'),
    onSelect: () => {}, onMessage: () => {}, onSend: () => {}, onVerify: () => {}, onComplete: () => {}, onAbort: () => {},
    onRename: () => {}, onFixByAgent: () => {}, onFocusTerminal: () => {}, onRestart: () => {}, ...extra,
  }));

describe('止まっている帯', () => {
  const html = view(task({ agentLost: true } as never));
  test('帯に「Agent が止まっています（Lineup の再起動）」が出る', () => {
    expect(html).toContain('Agent が止まっています（Lineup の再起動）');
  });
  test('primary が「起動し直す」になる', () => {
    expect(html).toMatch(/class="btn primary"[^>]*>(?:<[^>]+>)*起動し直す/);
    expect(html).not.toMatch(/class="btn primary"[^>]*>完了にする/);
  });
});
