import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { ApprovalBanner, TaskList } from '../src/web/components/TaskList';
import { sortTasks, shouldReloadTasks, taskHref, stateLabel, type TaskRow } from '../src/web/taskListState';
import { parseRoute } from '../src/web/route';
import { connectEvents } from '../src/web/useEvents';

const row = (o: Partial<TaskRow> = {}): TaskRow => ({
  id: 't1', title: '不具合を直す', prompt: 'p', kind: '不具合修正', agentKind: 'claude', model: 'sonnet', baseBranch: 'main', workspaceId: 'w1',
  status: 'active', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', state: 'working', ...o,
});
const two = [
  row({ id: 'a', title: '作業中のタスク', state: 'working', updatedAt: '2026-01-02T00:00:00Z' }),
  row({ id: 'b', title: '要対応のタスク', state: 'attention', agentKind: 'codex', model: 'gpt-5', updatedAt: '2026-01-01T00:00:00Z' }),
];
const html = (tasks: TaskRow[], pending = false) => renderToStaticMarkup(createElement(TaskList, { tasks, now: Date.parse('2026-01-01T00:10:00Z'), pendingApproval: pending }));

describe('ホーム（タスク一覧）', () => {
  test('2 タスクが状態つき（点＋文字）で並ぶ', () => {
    const h = html(two);
    expect(h).toContain('作業中のタスク');
    expect(h).toContain('要対応のタスク');
    expect(h).toMatch(/class="mark working"/);
    expect(h).toMatch(/class="mark attention"/);
    expect(h).toContain('作業中');
    expect(h).toContain('要対応');
    expect(h).toContain('claude / sonnet');
    expect(h).toContain('New task');
    expect(h).toContain('href="/tasks/new"');
  });
  test('各行に Agent バッジが表示され、未知の Agent でもエラーにならない', () => {
    const h = html([...two, row({ id: 'u', agentKind: 'mystery' })]);
    expect((h.match(/class="agent-badge"/g) ?? []).length).toBe(3);
    expect(h).toContain('var(--agent-claude)');
    expect(h).toContain('var(--agent-unknown)');
    expect(h).toMatch(/class="mark working"/);
    expect(h).toContain('作業中');
  });
  test('Agent 列の見出しが（タスクが無くても）表示される', () => {
    expect(html(two)).toContain('Agent / モデル');
    expect(html([])).toContain('Agent / モデル');
  });
  test('要対応のタスクが最上位に表示される', () => {
    const h = html(two);
    expect(h.indexOf('要対応のタスク')).toBeLessThan(h.indexOf('作業中のタスク'));
    const order = sortTasks([row({ id: 'd', state: 'done' }), row({ id: 's', state: 'stopped' }), row({ id: 'w', state: 'waiting' }), row({ id: 'x', state: 'attention' })]);
    expect(order.map((t) => t.id)).toEqual(['x', 'w', 's', 'd']);
  });
  test('行を押すと /tasks/:id へ遷移する', () => {
    expect(html(two)).toContain('href="/tasks/b"');
    expect(taskHref('a/b')).toBe('/tasks/a%2Fb');
    expect(parseRoute('/tasks/b', '')).toEqual({ page: 'task', id: 'b' });
    expect(parseRoute('/tasks/new', '')).toEqual({ page: 'task-new' });
  });
  test('変更ファイル数・行数・検証結果が表示される', () => {
    const h = html([row({ changes: { files: 3, added: 10, deleted: 4 }, verifyResult: { ok: false, output: 'x', at: '2026-01-01T00:05:00Z' } })]);
    expect(h).toContain('変更 3 ファイル');
    expect(h).toContain('+10');
    expect(h).toContain('-4');
    expect(h).toContain('検証 失敗');
    expect(html([row({ verifyResult: { ok: true, output: '', at: '' } })])).toContain('検証 成功');
    expect(html([row()])).not.toContain('検証');
  });
  test('ホームから /stats へのリンクがある', () => {
    expect(html(two)).toContain('href="/stats"');
    expect(html([])).toContain('href="/stats"');
  });
  test('タスクが無いとき空状態の案内が出る', () => {
    const h = html([]);
    expect(h).toContain('タスクがありません');
    expect(h).toContain('New task');
  });
  test('ホームが状態ごとのグループで行を表示する', () => {
    const h = html(two);
    expect(h).toMatch(/<section[^>]*class="task-group attention"/);
    expect(h).toMatch(/<section[^>]*class="task-group working"/);
    expect(h).not.toMatch(/class="task-group done"/);
  });
  test('要対応と入力待ちでアイコンと文言が異なる', () => {
    const a = html([row({ state: 'attention' })]);
    const w = html([row({ state: 'waiting' })]);
    expect(a).toContain('data-icon="attention"');
    expect(w).toContain('data-icon="waiting"');
    expect(a).toContain('要対応');
    expect(w).toContain('入力待ち');
    expect(a).not.toContain('入力待ち');
  });
  test('行に attentionReason が出る', () => {
    expect(html([row({ state: 'attention', attentionReason: '検証が失敗しました' })])).toContain('検証が失敗しました');
  });
  test('作業中で費用が取れないタスクは「—」を表示する', () => {
    expect(html([row({ state: 'working' })])).toMatch(/class="cost">—</);
    const done = html([row({ state: 'done', metrics: { durationMs: 1, extraPrompts: 0, verifyResult: 'passed', verifyRuns: 1, outcome: 'done', filesChanged: 1, linesAdded: 1, linesDeleted: 0, tokens: null, cost: { amount: 0.5, currency: 'USD' } } })]);
    expect(done).toContain('0.5');
  });
  test('承認待ちの間ホームに帯が出る', () => {
    expect(html(two, true)).toContain('class="banner approval"');
    expect(html(two, false)).not.toContain('class="banner approval"');
  });
  test('ホームの承認帯のボタンでダイアログが開く', () => {
    expect(renderToStaticMarkup(createElement(TaskList, { tasks: two, now: 0, pendingApproval: true, onReviewApproval: () => {} }))).toContain('内容を見て承認');
    const onReview = vi.fn();
    const tree = TaskList({ tasks: two, now: 0, pendingApproval: true, onReviewApproval: onReview });
    type P = { onReview?: () => void; children?: ReactNode };
    const find = (n: ReactNode): ReactElement<P> | null => {
      if (!isValidElement(n)) return null;
      const e = n as ReactElement<P>;
      if (e.type === ApprovalBanner) return e;
      for (const k of ([] as ReactNode[]).concat(e.props.children ?? [])) {
        const r = find(k);
        if (r) return r;
      }
      return null;
    };
    const banner = find(tree)!;
    expect(banner.props.onReview).toBe(onReview);
    banner.props.onReview!();
    expect(onReview).toHaveBeenCalledTimes(1);
  });
  test('状態更新は WebSocket 等のイベントで反映される', () => {
    expect(shouldReloadTasks({ type: 'agent-state', data: { id: 'a', state: 'idle' } })).toBe(true);
    expect(shouldReloadTasks({ type: 'files-changed', data: { workspaceId: 'w' } })).toBe(true);
    const ls: Record<string, (m: { data: string }) => void> = {};
    class ES {
      addEventListener(t: string, f: (m: { data: string }) => void) {
        ls[t] = f;
      }
      close() {}
    }
    const seen: string[] = [];
    connectEvents((e) => shouldReloadTasks(e) && seen.push(e.type), undefined, ES as never);
    ls['agent-state']({ data: '{"id":"a","state":"needs-attention"}' });
    expect(seen).toEqual(['agent-state']);
    expect(stateLabel('attention')).toBe('要対応');
  });
  test('Merge 後も確定した変更量がタスク画面と同じ文言で表示される', () => {
    const done = row({ state: 'done', status: 'completed', changes: { files: 4, added: 7, deleted: 1 } });
    const h = html([done]);
    expect(h).toContain('変更 4 ファイル');
    expect(h).toContain('+7');
    expect(h).toContain('-1');
  });
  test('discarded は止まったと別の表示になる', () => {
    const d = row({ id: 'd', status: 'discarded', state: 'stopped', title: '破棄' });
    const h = html([d, row({ id: 's', state: 'stopped', title: '停止' })]);
    expect(h).toContain('Discard 済み');
    expect(h).toContain('止まった');
    expect(stateLabel('stopped', 'discarded')).toBe('Discard 済み');
  });
});
