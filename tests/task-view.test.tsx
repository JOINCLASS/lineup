import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { TaskViewView } from '../src/web/components/TaskView';
import { abortTask, completeTask, runVerify, sendInstruction } from '../src/web/taskViewState';
import type { TaskRow } from '../src/web/taskListState';
import { createApi } from '../src/web/api';

const task = (o: Partial<TaskRow> = {}): TaskRow => ({
  id: 't1', title: 'ログイン修正', prompt: 'p', kind: '不具合修正', agentKind: 'claude', model: 'sonnet', baseBranch: 'main',
  workspaceId: 'w1', status: 'active', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', state: 'working', ...o,
});

const view = (t: TaskRow, extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(TaskViewView, {
    task: t, changes: [{ path: 'a.ts', status: 'M', staged: false } as never], selected: null, message: '', busy: false, error: '',
    terminal: createElement('div', { className: 'stub-term' }), viewer: createElement('div', { className: 'stub-viewer' }),
    onSelect: () => {}, onMessage: () => {}, onSend: () => {}, onVerify: () => {}, onComplete: () => {}, onAbort: () => {}, ...extra,
  }));

const fakeApi = (res: (url: string, init?: RequestInit) => Response) => {
  const calls: string[] = [];
  const api = createApi((async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${url} ${init?.body ?? ''}`);
    return res(url, init);
  }) as never);
  return { api, calls };
};

describe('タスク画面', () => {
  test('ヘッダーに題名・種類・LLM／モデル・状態が表示される', () => {
    const h = view(task());
    expect(h).toContain('ログイン修正');
    expect(h).toContain('不具合修正');
    expect(h).toContain('claude / sonnet');
    expect(h).toContain('作業中');
    expect(h).toContain('a.ts'); // 変更一覧
    expect(h).toContain('stub-term');
    expect(h).toContain('stub-viewer');
    for (const b of ['送信', '検証を実行', 'Merge', 'Discard']) expect(h).toContain(b);
  });
  test('Merge ボタンは「Merge」表示で Merge アイコンを使う', () => {
    const h = view(task());
    expect(h).not.toContain('完了にする');
    expect(h).toMatch(/<button[^>]*class="[^"]*primary[^"]*"[^>]*><svg[^>]*lucide-git-merge[^>]*>.*?<\/svg>Merge<\/button>/);
  });
  test('attentionReason の帯が出る', () => {
    const h = view(task({ state: 'attention', attentionReason: '権限の確認を待っています' }));
    expect(h).toContain('task-reason');
    expect(h).toContain('権限の確認を待っています');
    expect(view(task())).not.toContain('task-reason');
  });
  test('Workspace リンクが /workspaces を指す', () => {
    expect(view(task())).toMatch(/<a[^>]*href="\/workspaces"[^>]*>[^<]*Workspace/);
  });
  test('Discard は未コミットの変更が失われる旨を確認し、了承フラグを送る', async () => {
    const { api, calls } = fakeApi(() => new Response(JSON.stringify({ id: 't1' })));
    const msgs: string[] = [];
    expect(await abortTask(api, 't1', (m) => (msgs.push(m), false), { dirty: true })).toEqual({ ok: false, cancelled: true });
    expect(msgs[0]).toContain('未コミットの変更が失われ');
    expect(calls).toHaveLength(0);
    await abortTask(api, 't1', () => true, { dirty: true });
    expect(calls[0]).toContain('"confirmDiscardDirty":true');
    await abortTask(api, 't1', () => true);
    expect(calls[1]).not.toContain('confirmDiscardDirty');
  });
  test('検証不合格・未実行の Merge は理由つきで確認し、了承なしでは呼ばれない', async () => {
    const failed = task({ verifyCommand: 'npm test', verifyResult: { ok: false, output: 'x', at: 'a', workspaceId: 'w1', taskId: 't1' } });
    const { api, calls } = fakeApi(() => new Response(JSON.stringify({ id: 't1' })));
    const msgs: string[] = [];
    let n = 0;
    const confirm = (m: string) => (msgs.push(m), ++n === 1); // 1 回目（Merge 確認）は了承、2 回目（検証）は拒否
    expect(await completeTask(api, 't1', confirm, failed)).toEqual({ ok: false, cancelled: true });
    expect(msgs[1]).toContain('不合格');
    expect(calls).toHaveLength(0);
    const m2: string[] = [];
    await completeTask(api, 't1', (m) => (m2.push(m), true), task({ verifyCommand: 'npm test' }));
    expect(m2[1]).toContain('未実行');
    expect(calls[0]).toContain('"acknowledgeUnverified":true');
    await completeTask(api, 't1', () => true, task());
    expect(calls[1]).not.toContain('acknowledgeUnverified');
  });
  test('検証結果が表示される', () => {
    const h = view(task({ verifyResult: { ok: false, output: 'FAIL x', at: '2026-01-01T00:00:00Z' } }));
    expect(h).toContain('検証');
    expect(h).toContain('失敗');
    expect(h).toContain('FAIL x');
  });
  test('追加の指示を送信できる', async () => {
    const { api, calls } = fakeApi(() => new Response(JSON.stringify({ ok: true })));
    expect(await sendInstruction(api, 't/1', ' もう一度 ')).toEqual({ ok: true });
    expect(calls[0]).toBe('POST /api/tasks/t%2F1/message {"message":"もう一度"}');
    expect((await sendInstruction(api, 't1', '  ')).ok).toBe(false);
    expect(calls).toHaveLength(1);
  });
  test('検証を実行すると結果が返る', async () => {
    const { api, calls } = fakeApi(() => new Response(JSON.stringify({ ok: true, output: 'passed', at: 'x' })));
    const r = await runVerify(api, 't1');
    expect(r).toMatchObject({ ok: true, result: { ok: true, output: 'passed' } });
    expect(calls[0]).toContain('POST /api/tasks/t1/verify');
  });
  test('完了にするは確認の後に実行され、失敗時は原因が表示される', async () => {
    const { api, calls } = fakeApi(() => new Response(JSON.stringify({ error: '取り込みに失敗しました（競合）' }), { status: 500 }));
    expect(await completeTask(api, 't1', () => false)).toEqual({ ok: false, cancelled: true });
    expect(calls).toHaveLength(0);
    const msgs: string[] = [];
    const r = await completeTask(api, 't1', (m) => (msgs.push(m), true));
    expect(msgs[0]).toContain('完了');
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining('競合') });
    expect(view(task(), { error: (r as { error: string }).error })).toContain('競合');
    const ok = fakeApi(() => new Response(JSON.stringify({ id: 't1' })));
    expect(await completeTask(ok.api, 't1', () => true)).toEqual({ ok: true, href: '/' });
  });
  test('やめるは確認の後に実行され / へ遷移する', async () => {
    const { api, calls } = fakeApi(() => new Response(JSON.stringify({ id: 't1' })));
    expect(await abortTask(api, 't1', () => false)).toEqual({ ok: false, cancelled: true });
    expect(calls).toHaveLength(0);
    expect(await abortTask(api, 't1', () => true)).toEqual({ ok: true, href: '/' });
    expect(calls[0]).toContain('POST /api/tasks/t1/abort');
  });
});
