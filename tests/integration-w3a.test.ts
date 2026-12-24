// T6: 第5版W3a の主要な流れ（失敗タスク・競合・git 出力）を、実際の配線（見本データ → 集計 → 画面の部品）で通す
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { loadLineupDemo } from '../src/server/lineupDemo';
import { aggregateStats } from '../src/server/statsAggregate';
import { isFailedTask } from '../src/shared/task';
import { concurrencyTitle } from '../src/shared/concurrency';
import { concurrencyBreakdown, runningCount } from '../src/web/sidebarState';
import { TaskViewView } from '../src/web/components/TaskView';
import { GitPanel } from '../src/web/components/GitPanel';
import { summarizeGuide } from '../src/web/conflictGuide';
import { humanizeGitOutput } from '../src/web/gitOutput';
import type { TaskRow } from '../src/web/taskListState';

const demo = () => loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: realpathSync(mkdtempSync(join(tmpdir(), 'wb-w3a-'))) })!;
const noop = () => {};
const primaries = (html: string) => [...html.matchAll(/<button[^>]*class="btn primary"[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
const taskView = (t: TaskRow) => renderToStaticMarkup(createElement(TaskViewView, {
  task: t, changes: [], selected: null, message: '', busy: false, error: '', terminal: null, viewer: null, now: Date.now(),
  onSelect: noop, onMessage: noop, onSend: noop, onVerify: noop, onComplete: noop, onAbort: noop, onRename: noop,
  onFixByAgent: noop, onFocusTerminal: noop, onRestart: noop,
} as never));

describe('失敗タスク（見本の停止タスク）', () => {
  test('終了コード ≠ 0 のタスクは primary が「完了にする」にならず、完了率にも入らない', () => {
    const d = demo();
    const failed = d.tasks.filter((t) => isFailedTask(t));
    expect(failed.length).toBeGreaterThan(0);
    for (const t of failed) {
      const row = { ...t, state: 'stopped', changes: { files: 0, added: 0, deleted: 0 } } as unknown as TaskRow;
      const p = primaries(taskView(row));
      expect(p).not.toContain('完了にする');
      expect(p).toContain('起動し直す');
    }
    const done = d.tasks.filter((t) => t.status === 'completed' && !isFailedTask(t));
    const withFailed = aggregateStats([...d.tasks.filter((t) => t.status === 'completed'), ...failed.map((t) => ({ ...t, status: 'completed' as const }))], 1);
    const without = aggregateStats(done, 1);
    expect(withFailed.map((r) => r.count)).toEqual(without.map((r) => r.count));
  });
});

describe('同時実行の title（競合を含む）', () => {
  test('内訳の合計が表示数と一致し、競合の件数が title に入る', () => {
    const rows = [
      { status: 'active', state: 'working' },
      { status: 'active', state: 'waiting' },
      { status: 'active', state: 'attention' },
      { status: 'conflict', state: 'working', conflictResolved: true },
      { status: 'conflict', state: 'working' }, // 未解消の競合は数えない
      { status: 'active', state: 'stopped' },
    ] as unknown as TaskRow[];
    const n = runningCount(rows);
    const bd = concurrencyBreakdown(rows);
    expect(bd.working + bd.waiting + bd.attention + bd.conflict).toBe(n);
    expect(n).toBe(4);
    expect(concurrencyTitle(n, 6, bd)).toBe('同時実行 4 / 6（作業中 1・入力待ち 1・要対応 1・競合 1）');
  });
});

describe('競合 → 保存 → Stage・確定', () => {
  const base = {
    message: '', mergeMode: 'ff' as const, caps: { remote: false, gh: false },
    onToggle: noop, onMessage: noop, onCommit: noop, onMergeMode: noop, onMerge: noop, onPush: noop, onPr: noop, onSelect: noop, onStageConflict: noop,
  };
  const panel = (o: Record<string, unknown>) => renderToStaticMarkup(createElement(GitPanel, { ...base, ...o } as never));
  const g = (path: string, marks: number) => ({ path, marks, blocks: [] });
  const unmergedLine = '* Unmerged path src/app.ts';

  test('保存後に二重表示せず、git の素の行も数の不自然な言い方も出ない', () => {
    const files = ['src/app.ts', 'src/router.ts'];
    // 1 つ目を保存した直後
    const html1 = panel({ merging: true, conflictFiles: files, conflictGuide: [g(files[0], 0), g(files[1], 1)], conflicts: [], changes: files.map((path) => ({ path, status: 'U' })) });
    // 全部直した後
    const html2 = panel({ merging: true, conflictFiles: files, conflictGuide: files.map((f) => g(f, 0)), conflicts: [], changes: files.map((path) => ({ path, status: 'U' })) });
    expect(html1.split('U 競合').length - 1).toBe(1);
    expect(html2).not.toContain('U 競合');
    expect(html2).toContain('解決済み');
    for (const html of [html1, html2]) expect(html).not.toContain('Unmerged path');
    expect(summarizeGuide(files.map((f) => g(f, 0)), true).step).toContain('2 ファイルとも直しました');
    expect(summarizeGuide([g('a', 0)], true).step).not.toMatch(/1 ファイルとも/);
    expect(summarizeGuide([], true).step).not.toMatch(/0 ファイルとも/);
  });
  test('git の出力に素の行が混ざっても、画面に出す文言には残らない', () => {
    const text = humanizeGitOutput(`error: you need to resolve your current index first\n${unmergedLine}\n* Unmerged path src/router.ts`);
    expect(text).not.toContain('Unmerged path');
    expect(text).toContain('src/app.ts は競合したままです');
    expect(text).toContain('src/router.ts は競合したままです');
  });
});
