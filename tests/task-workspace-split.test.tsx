// T4: タスク画面は読むだけ。直す操作は Workspace に集約する
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { TaskViewView } from '../src/web/components/TaskView';
import { MODES } from '../src/web/components/GitPanel';
import { mergeModeChoices } from '../src/web/taskViewState';
import type { TaskRow } from '../src/web/taskListState';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const task = (o: Record<string, unknown> = {}): TaskRow => ({
  id: 't1', title: 'T', prompt: 'p', kind: 'feature', agentKind: 'claude', model: '', baseBranch: 'main', workspaceId: 'w1',
  status: 'active', state: 'working', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...o,
} as never);
const view = (t: TaskRow) => renderToStaticMarkup(createElement(TaskViewView, {
  task: t, changes: [{ path: 'a.ts', status: 'M', additions: 1, deletions: 0 }] as never, selected: null, busy: false, error: '', terminal: null, viewer: null,
  now: Date.parse('2026-01-01T09:00:00Z'), onSelect() {}, onVerify() {}, onComplete() {}, onAbort() {}, onRename() {}, onFixByAgent() {}, onFixInWorkspace() {}, onFocusTerminal() {},
}));
const conflict = () => task({ status: 'conflict', conflictFiles: ['a.ts'] });

describe('T4: タスク画面は読むだけ', () => {
  test('タスク画面に塊の Stage・取り消しと競合解消の操作が無い', () => {
    const src = read('src/web/components/TaskView.tsx');
    for (const w of ['HunkPanel', 'ConflictDialog', 'toggleStage', 'stageHunk', 'revertHunk', 'conflictBlocks']) expect(src).not.toContain(w);
    for (const h of [view(task()), view(conflict())]) {
      expect(h).not.toMatch(/Stage する|Stage から外す|すべて Stage|取り消す|自分の側を採用|main 側を採用/);
    }
  });
  test('「Workspace で直す」から Workspace に遷移する', () => {
    expect(view(conflict())).toContain('Workspace で直す');
    const s = read('src/web/taskViewState.ts');
    expect(s).toMatch(/fixInWorkspace[\s\S]{0,400}(location|navigate|href)/);
  });
  test('Workspace に塊の Stage・取り消し・Commit・競合解消が揃う', () => {
    const ws = read('src/web/components/WorkspaceView.tsx');
    for (const w of ['HunkPanel', 'ConflictDialog', 'runCommit', 'toggleStage']) expect(ws).toContain(w);
  });
  test('両画面の Merge 方式選択と知らせが同じ部品から出る', () => {
    expect(mergeModeChoices().map((c) => c.value)).toEqual(MODES.map(([v]) => v));
    const ws = read('src/web/components/WorkspaceView.tsx');
    const tv = read('src/web/taskViewState.ts');
    expect(ws).toContain('mergeModeChoices');
    expect(tv).toContain('mergeModeChoices');
    expect(ws).toMatch(/completeTask\(/);
    expect(tv).toMatch(/export (async )?function completeTask|export const completeTask/);
  });
});
