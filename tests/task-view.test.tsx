import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { TaskViewView } from '../src/web/components/TaskView';
import { readFileSync } from 'node:fs';
import { mergeGate, moreMenuItems, MORE_MENU_TABLE } from '../src/web/taskViewState';
import { abortTask, completeTask, firstFile, relativeTime, localTime, renameTask, runVerify, sendInstruction, CONFLICT_FIX_PROMPT, fixByAgent, fixInWorkspace } from '../src/web/taskViewState';
import { appKey } from '../src/web/appKeys';
import { meaningfulLine } from '../src/shared/task';
import { TASK_RULES, violations, parseHtml, select } from './support/structure';
import type { TaskRow } from '../src/web/taskListState';
import { createApi } from '../src/web/api';
import { demoChanges, demoDiffText, demoOutputText } from '../src/web/taskViewState';
import { DemoTerminal } from '../src/web/components/DemoTerminal';
import { DiffViewer, lineStats } from '../src/web/components/DiffViewer';
import { DIFF_VIEW_OPTIONS } from '../src/web/components/diffOptions';
import { buildMonacoTheme } from '../src/web/themes';

describe('T4: タスク画面の見本の中身', () => {
  const demoTask = (state: 'attention' | 'waiting' | 'working', o: Record<string, unknown> = {}): TaskRow => task({
    state, demoState: state,
    demoDiff: { 'src/a.ts': '@@ -1,2 +1,3 @@\n a\n+b' }, demoOutput: ['> x', '編集します。よろしいですか？ (y/n)'], ...o,
  } as never);
  const viewT = (t: TaskRow) => renderToStaticMarkup(createElement(TaskViewView, {
    task: t, changes: [], selected: null, message: '', busy: false, error: '',
    terminal: null, viewer: null, now: Date.parse('2026-01-01T00:18:00Z'),
    onSelect: () => {}, onMessage: () => {}, onSend: () => {}, onVerify: () => {}, onComplete: () => {}, onAbort: () => {},
    onRename: () => {}, onFixByAgent: () => {}, onFocusTerminal: () => {},
  }));

  test('要対応・作業中・入力待ちで Diff のファイルが開き差分が出る', () => {
    for (const s of ['attention', 'working', 'waiting'] as const) {
      const t = demoTask(s);
      const cs = demoChanges(t);
      expect(cs.length).toBeGreaterThanOrEqual(1);
      expect(demoDiffText(t, cs[0].path)).toMatch(/^@@/m);
    }
  });
  test('通常モード（見本の項目なし）では擬似出力・擬似差分が出ない', () => {
    const t = task();
    expect(demoChanges(t)).toEqual([]);
    expect(demoOutputText(t)).toBeNull();
    expect(demoDiffText(t, 'a.ts')).toBeNull();
  });
  test('Terminal に擬似出力が出て、要対応は確認画面の文が出る', () => {
    const t = demoTask('attention');
    expect(demoOutputText(t)).toContain('よろしいですか');
    expect(renderToStaticMarkup(createElement(DemoTerminal, { task: t }))).toContain('よろしいですか');
    expect(demoOutputText(demoTask('attention', { demoOutput: undefined }))).toBeNull();
  });
  test('Terminal のタブ名が Claude Code になる', () => {
    expect(viewT(task({ agentKind: 'claude' }))).toMatch(/class="tabbtn on"[^>]*>.*Claude Code/);
  });
  test('情報欄が「N ファイル」表記で「端末」が出ない', () => {
    const h = viewT(task({ state: 'attention', attentionReason: 'Terminal で答えてください', changes: { files: 2, added: 3, deleted: 1 } }));
    expect(h).toMatch(/2 ?<small>ファイル<\/small>|2 ファイル/);
    expect(h).not.toContain('端末');
    expect(readFileSync('src/server/routes/index.ts', 'utf8')).not.toContain('端末で判断');
  });
  test('副情報が切れず、単価ありなら「単価が未設定」が出ない', () => {
    expect(viewT(task({ cost: { amount: 0.5, currency: 'USD' } }))).not.toContain('単価が未設定');
    const css = readFileSync('src/web/styles.css', 'utf8');
    const rule = [...css.matchAll(/\.figure \.s\s*\{([^}]*)\}/g)].map((m) => m[1]).join(';');
    expect(rule).not.toMatch(/text-overflow:\s*ellipsis/);
    expect(rule).not.toMatch(/white-space:\s*nowrap/);
  });
});

const task = (o: Partial<TaskRow> = {}): TaskRow => ({
  id: 't1', title: 'ログイン修正', prompt: 'p', kind: '不具合修正', agentKind: 'claude', model: 'sonnet', baseBranch: 'main',
  workspaceId: 'w1', status: 'active', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', state: 'working', ...o,
});

const view = (t: TaskRow, extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(TaskViewView, {
    task: t, changes: [{ path: 'a.ts', status: 'M', staged: false } as never], selected: null, message: '', busy: false, error: '',
    terminal: createElement('div', { className: 'stub-term' }), viewer: createElement('div', { className: 'stub-viewer' }),
    now: Date.parse('2026-01-01T00:18:00Z'), onSelect: () => {}, onMessage: () => {}, onSend: () => {}, onVerify: () => {}, onComplete: () => {}, onAbort: () => {},
    onRename: () => {}, onFixByAgent: () => {}, onFocusTerminal: () => {}, ...extra,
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
    expect(h).toContain('claude · sonnet');
    expect(h).toContain('作業中');
    expect(h).toContain('a.ts'); // 変更一覧
    expect(h).toContain('stub-term');
    expect(h).toContain('stub-viewer');
    for (const b of ['送信', '検証を実行', 'Merge', 'Discard']) expect(h).toContain(b);
  });
  test('Merge ボタンは「Merge」表示で Merge アイコンを使う', () => {
    const h = view(task({ state: 'waiting', verifyCommand: 'x', verifyResult: { ok: true, output: '', at: '2026-01-01T00:00:00Z', workspaceId: 'w1', taskId: 't1' } as never }));
    expect(h).not.toContain('完了にする');
    expect(h).toMatch(/<button[^>]*class="btn primary"[^>]*><svg[^>]*lucide-git-merge[^>]*>.*?<\/svg>Merge<\/button>/);
  });
  test('情報欄が320pxで数字4区画を表示する', () => {
    const h = view(task({ changes: { files: 3, added: 42, deleted: 11 }, extraPrompts: 1 }));
    expect(select(parseHtml(h), '.task-grid > .info .figures > .figure')).toHaveLength(4);
    for (const k of ['経過', '費用', '変更', '追加の指示']) expect(h).toContain(`<div class="k">${k}</div>`);
    expect(h).not.toContain('うち待ち');
    const css = readFileSync('src/web/styles.css', 'utf8');
    expect(css).toMatch(/\.task-grid\s*\{[^}]*grid-template-columns:\s*320px/);
  });
  test('作業中の費用は「途中」と分かる', () => {
    expect(view(task({ metrics: { cost: { amount: 0.62, currency: 'USD' } } as never }))).toContain('途中');
    expect(view(task({ status: 'completed', state: 'done', metrics: { cost: { amount: 0.62, currency: 'USD' } } as never }))).not.toContain('途中');
  });
  test('要対応で理由の帯が出て ⌘J で Terminal に移る', () => {
    const h = view(task({ state: 'attention', attentionReason: '権限の確認を待っています' }));
    expect(h).toContain('band attention');
    expect(h).toContain('権限の確認を待っています');
    expect(h).toContain('Terminal で答える');
    expect(h).toMatch(/class="kbd">J</);
    expect(view(task())).not.toContain('class="band');
    expect(appKey({ key: 'j', metaKey: true, ctrlKey: false, shiftKey: false }, true)).toBe('terminal');
    const calls: string[] = [];
    // 帯のボタンは onFocusTerminal を受け取る（描画側の結線）
    const el = view(task({ state: 'attention', attentionReason: 'x' }), { onFocusTerminal: () => calls.push('t') });
    expect(el).toMatch(/<button[^>]*class="btn"[^>]*>Terminal で答える/);
  });
  test('競合で帯の3操作が動く', async () => {
    const h = view(task({ status: 'conflict' }));
    expect(h).toContain('band conflict');
    expect(h).toContain('Agent に直させる');
    expect(h).toMatch(/<(a|button)[^>]*>[^<]*(<svg[^>]*>.*?<\/svg>)?Workspace で直す/);
    expect(h).toContain('もう一度 Merge');
    expect(h).not.toMatch(/>Merge<\/button>/);
    // Agent に直させる = 固定の指示を追加の指示として送る
    const { api, calls } = fakeApi(() => new Response(JSON.stringify({ ok: true })));
    expect(await sendInstruction(api, 't1', CONFLICT_FIX_PROMPT)).toEqual({ ok: true });
    expect(calls[0]).toContain('POST /api/tasks/t1/message');
    expect(CONFLICT_FIX_PROMPT).toContain('競合');
  });
  test('最初のファイルの Diff が開いている', () => {
    expect(firstFile([{ path: 'a.ts' }, { path: 'b.ts' }] as never, null)).toBe('a.ts');
    expect(firstFile([{ path: 'a.ts' }, { path: 'b.ts' }] as never, 'b.ts')).toBe('b.ts');
    expect(firstFile([{ path: 'a.ts' }] as never, 'gone.ts')).toBe('a.ts');
    expect(firstFile([], null)).toBeNull();
    const h = view(task(), { selected: 'a.ts' });
    expect(h).toContain('class="ttl mono"');
    expect(h).toContain('diff-pane');
  });
  test('パンくずで題名を編集して確定すると再読込後も保持される', async () => {
    const h = view(task());
    expect(h).toContain('class="here title-edit"');
    expect(h).toContain('ログイン修正');
    const { api, calls } = fakeApi((_u, init) => new Response(JSON.stringify({ id: 't1', title: JSON.parse(String(init?.body)).title })));
    expect(await renameTask(api, 't1', '  新しい題名 ', 'ログイン修正')).toEqual({ ok: true, title: '新しい題名' });
    expect(calls[0]).toBe('PATCH /api/tasks/t1 {"title":"新しい題名"}');
    expect((await renameTask(api, 't1', '   ', 'x')).ok).toBe(false);
    expect(await renameTask(api, 't1', 'same', 'same')).toEqual({ ok: true, title: 'same', unchanged: true });
    expect(calls).toHaveLength(1);
    const bad = fakeApi(() => new Response(JSON.stringify({ error: '題名が長すぎます' }), { status: 400 }));
    expect(await renameTask(bad.api, 't1', 'a', 'b')).toMatchObject({ ok: false, error: expect.stringContaining('長すぎ') });
  });
  test('検証の相対時刻にホバーで現地時刻が出る', () => {
    const now = Date.parse('2026-01-01T00:18:00Z');
    expect(relativeTime('2026-01-01T00:15:00Z', now)).toBe('3分前');
    expect(relativeTime('2025-12-31T22:18:00Z', now)).toBe('2時間前');
    expect(relativeTime('2026-01-01T00:17:50Z', now)).toBe('たった今');
    expect(localTime('2026-01-01T00:15:00Z')).toMatch(/^\d{4}年\d{1,2}月\d{1,2}日 \d{2}:\d{2}$/);
    const h = view(task({ verifyCommand: 'npm test', verifyResult: { ok: false, output: 'x', at: '2026-01-01T00:15:00Z' } as never }));
    expect(h).toMatch(/<span class="rel-time" title="\d{4}年\d{1,2}月\d{1,2}日 \d{2}:\d{2}">3分前<\/span>/);
  });
  test('Workspace のファイルへのリンクが動く', () => {
    const h = view(task());
    expect(h).toMatch(/<a[^>]*href="\/workspaces\/w1"[^>]*>.*?Workspace/);
    expect(h).toMatch(/<li[^>]*>.*?<a[^>]*class="open"[^>]*href="\/workspaces\/w1\?file=a\.ts"/);
  });
  test('構造の約束: 4状態の実画面と見本 HTML が同じ項目を満たす', () => {
    const states: Array<[string, TaskRow]> = [
      ['working', task()],
      ['attention', task({ state: 'attention', attentionReason: 'x' })],
      ['conflict', task({ status: 'conflict' })],
      ['discarded', task({ status: 'discarded', state: 'stopped', discardedAt: '2026-01-01T00:00:00Z' })],
    ];
    for (const [name, t] of states) {
      const mock = readFileSync(`docs/design/mockups/task-${name}.html`, 'utf8');
      const rules = TASK_RULES(name);
      expect(violations(mock, rules), `見本 ${name}`).toEqual([]);
      expect(violations(`<main class="main">${view(t, { selected: 'a.ts' })}</main>`, rules), `実画面 ${name}`).toEqual([]);
    }
  });
  test('Discard は未コミットの変更が失われる旨を確認し、了承フラグを送る', async () => {
    const { api, calls } = fakeApi(() => new Response(JSON.stringify({ id: 't1' })));
    const msgs: string[] = [];
    expect(await abortTask(api, 't1', (m) => (msgs.push(m), false), { dirty: true })).toEqual({ ok: false, cancelled: true });
    expect(msgs[0]).toContain('まだ Merge していない変更');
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
    const confirm = (m: string) => (msgs.push(m), ++n !== 1); // 確認は1回だけ（7.15）。1回目は拒否
    expect(await completeTask(api, 't1', confirm, failed)).toEqual({ ok: false, cancelled: true });
    expect(msgs).toHaveLength(1);
    expect(msgs[0]).toContain('失敗しました');
    expect(calls).toHaveLength(0);
    const m2: string[] = [];
    await completeTask(api, 't1', (m) => (m2.push(m), true), task({ verifyCommand: 'npm test' }));
    expect(m2[0]).toContain('実行していません');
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
    expect(msgs[0]).toContain('Merge');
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
  test('競合の帯にファイル名が表示される', () => {
    const h = view(task({ status: 'conflict', conflictFiles: ['src/router.ts', 'a.txt'] }));
    expect(h).toContain('src/router.ts');
    expect(h).toContain('a.txt');
  });
  test('「Workspace で直す」は準備後に競合ファイルを開く', async () => {
    const { api, calls } = fakeApi(() => new Response(JSON.stringify({ files: ['src/router.ts'], instruction: 'x' })));
    const r = await fixInWorkspace(api, 't1', 'w1');
    expect(calls[0]).toContain('POST /api/tasks/t1/conflict/prepare');
    expect(r).toEqual({ ok: true, href: '/workspaces/w1?file=src%2Frouter.ts' });
  });
  test('Base 取り込み失敗時はエラー帯用のエラーを返し指示を送らない', async () => {
    const { api, calls } = fakeApi(() => new Response(JSON.stringify({ error: 'Base の取り込みに失敗' }), { status: 409 }));
    const r = await fixByAgent(api, 't1');
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining('Base') });
    expect(calls.every((c) => !c.includes('/message'))).toBe(true);
    const r2 = await fixInWorkspace(api, 't1', 'w1');
    expect(r2.ok).toBe(false);
  });
  test('競合状態のタスク画面に解消手順の文が出る', () => {
    const h = view(task({ status: 'conflict' }));
    expect(h).toContain('もう一度 Merge');
    expect(h).toContain('Discard');
    expect(view(task())).not.toContain('band conflict');
  });
  test('競合が解消済み（conflictFiles が空）なら競合の帯は消え、もう一度 Merge は残る', () => {
    const h = view(task({ status: 'conflict', conflictFiles: [] }));
    expect(h).not.toContain('band conflict');
    expect(h).toContain('もう一度 Merge');
    expect(view(task({ status: 'conflict', conflictFiles: ['a.ts'] }))).toContain('band conflict');
  });
  test('discarded のタスク画面は Discard 済みの帯と最後の変更量が出て、停止とは別の表示になる', () => {
    const t = task({
      status: 'discarded', state: 'stopped', discardedAt: '2026-01-01T00:08:00Z',
      lastDiff: { filesChanged: 3, linesAdded: 10, linesDeleted: 2, files: ['a.ts'] }, changes: { files: 3, added: 10, deleted: 2 },
    });
    const h = view(t);
    expect(h).toContain('Discard 済み');
    expect(h).toContain('band discarded');
    expect(h).toContain('10分前');
    expect(h).toContain('指示を複製して書き直す');
    expect(h).toContain('+10');
    expect(h).not.toContain('class="diff-pane"');
    expect(h).not.toContain('検証を実行');
    expect(view(task({ state: 'stopped' }))).toContain('停止');
  });
  test('変更0件の Merge 確認に「変更がありません」が出る', async () => {
    const { api } = fakeApi(() => new Response(JSON.stringify({ id: 't1' })));
    const msgs: string[] = [];
    await completeTask(api, 't1', (m) => (msgs.push(m), true), task({ changes: { files: 0, added: 0, deleted: 0 } }));
    expect(msgs[0]).toContain('変更がありません');
    const m2: string[] = [];
    await completeTask(api, 't1', (m) => (m2.push(m), true), task({ changes: { files: 2, added: 1, deleted: 0 } }));
    expect(m2[0]).not.toContain('変更がありません');
  });
  test('Merge 後（確定値）のタスク画面がホームと同じ変更量を出す', () => {
    const t = task({ status: 'completed', state: 'done', changes: { files: 4, added: 7, deleted: 1 } });
    expect(view(t)).toContain('<div class="v">4<small>ファイル</small></div>');
  });
});

describe('T7: 状態別表示と費用・時間', () => {
  const live = { cost: { amount: 2.25, currency: 'USD' } };
  test('入力待ちの途中 cost（API の cost）がタスク画面に出る', () => {
    const h = view(task({ state: 'waiting', ...live } as never));
    expect(h).toContain('$2.25');
    expect(h).toContain('途中');
    expect(h).not.toContain('単価が未設定');
  });
  test('「単価が未設定」は使用量があって費用が無いときだけ（T8: 使用量が無ければ出さない）', () => {
    expect(view(task({ metrics: { tokens: { input: 10, output: 5 } } } as never))).toContain('単価が未設定');
    expect(view(task())).not.toContain('単価が未設定');
  });
  test('上限停止: limitHits=1・待ち 42 分で表示、0・未定義では出さない', () => {
    expect(view(task({ metrics: { limitHits: 1, limitWaitMs: 42 * 60000 } } as never))).toContain('上限で停止 1 回・待ち 42 分');
    // 狭い列で省略（text-overflow）されても title に全文が残る。配色は既存の .figure .s のトークンを継承
    expect(view(task({ metrics: { limitHits: 1, limitWaitMs: 42 * 60000 } } as never))).toContain('title="上限で停止 1 回・待ち 42 分"');
    expect(view(task({ metrics: { limitHits: 0, limitWaitMs: 0 } } as never))).not.toContain('上限で停止');
    expect(view(task({ metrics: { tokens: { input: 1, output: 1 } } } as never))).not.toContain('上限で停止');
  });
  test('Merge 済みタスクは Workspace のリンク・送信欄・見つからない文言を出さず保存差分を出す', () => {
    const t = task({ status: 'completed', state: 'done', finalDiff: { filesChanged: 1, linesAdded: 3, linesDeleted: 1, files: ['src/a.ts'] } as never, changes: { files: 1, added: 3, deleted: 1 }, changedFiles: ['src/a.ts'] } as never);
    const h = view(t, { changes: [] });
    expect(h).not.toContain('Workspaceが見つからない');
    expect(h).not.toContain('Workspace を開く');
    expect(h).not.toContain('Workspace で開く');
    expect(h).not.toContain('追加の指示を送る');
    expect(h).toContain('<b>a.ts</b>');
  });
  test('古い完了タスクは「差分なし」を表示する', () => {
    const h = view(task({ status: 'completed', state: 'done' }), { changes: [] });
    expect(h).toContain('差分なし');
    expect(h).not.toContain('追加の指示を送る');
  });
  test('Discard 済みも Workspace 前提の要素を出さない', () => {
    const h = view(task({ status: 'discarded', state: 'stopped' }), { changes: [] });
    expect(h).not.toContain('Workspace を開く');
    expect(h).not.toContain('追加の指示を送る');
  });
  test('「うち待ち」と作業時間が分けて表示される', () => {
    const h = view(task({ state: 'attention', workMs: 15 * 60000, waitMs: 3 * 60000 } as never));
    expect(h).toContain('うち待ち 3分');
    expect(h).toContain('作業 15分');
  });
  test('タスク画面の「…」がメニューを持つ', () => {
    const h = view(task({ status: 'active' }));
    expect(h).toMatch(/aria-label="その他"[^>]*aria-haspopup="menu"|aria-haspopup="menu"[^>]*aria-label="その他"/);
    expect(h).toContain('role="menu"');
    expect(h).toContain('指示を複製して書き直す');
  });
  test('未追跡ファイルの印は「?」ではなく「A 新規」（Workspace と同じ表記）', () => {
    const h = view(task(), { changes: [{ path: 'new.ts', status: '??', staged: false } as never] });
    expect(h).toContain('data-file-state="A 新規"');
    expect(h).not.toMatch(/<span class="fs \?">/);
  });
  test('作業中は Merge が無効になる', () => {
    expect(view(task({ state: 'working' }))).toMatch(/<button[^>]*disabled=""[^>]*>(<svg[^>]*>.*?<\/svg>)?Merge<\/button>/);
    expect(view(task({ state: 'waiting' }))).not.toMatch(/<button[^>]*disabled=""[^>]*>(<svg[^>]*>.*?<\/svg>)?Merge<\/button>/);
  });

  describe('Merge 可否と「…」メニュー（T4）', () => {
    test('作業中・検証中は Merge 不可で理由が返る', () => {
      for (const s of ['working', 'verifying'] as const) {
        const g = mergeGate({ state: s, verify: 'passed' });
        expect(g.allowed).toBe(false);
        expect(g.reason).toBeTruthy();
        expect(g.primary).toBe(false);
      }
    });
    test('未実行・失敗は確認が必要と判定される', () => {
      for (const v of ['none', 'failed'] as const) expect(mergeGate({ state: 'waiting', verify: v })).toMatchObject({ allowed: true, needsConfirm: true, primary: false });
    });
    test('合格のみ primary になる', () => {
      expect(mergeGate({ state: 'waiting', verify: 'passed' })).toMatchObject({ allowed: true, needsConfirm: false, primary: true });
      expect(mergeGate({ state: 'waiting', verify: 'none' }).primary).toBe(false);
      expect(mergeGate({ state: 'waiting', verify: 'failed' }).primary).toBe(false);
      expect(mergeGate({ state: 'waiting', verify: 'unneeded' }).primary).toBe(false);
    });
    test('無効の Merge に title と近くの文で理由が出る', () => {
      const h = view(task({ state: 'working' }));
      expect(h).toMatch(/<button[^>]*disabled=""[^>]*title="[^"]+"[^>]*>(<svg[^>]*>.*?<\/svg>)?Merge<\/button>/);
      expect(h).toMatch(/<p class="merge-reason"[^>]*>[^<]*Merge できません/);
      expect(h).not.toMatch(/class="btn primary"[^>]*>(<svg[^>]*>.*?<\/svg>)?Merge/);
    });
    test('確認ダイアログの見出しが問いで中に「検証を実行」がある', async () => {
      const reqs: Array<{ title?: string; extraLabel?: string }> = [];
      const { api } = fakeApi(() => new Response(JSON.stringify({ id: 't1' })));
      await completeTask(api, 't1', ((_m: string, o?: { title?: string; extraLabel?: string }) => (reqs.push({ ...o }), false)) as never, task({ verifyCommand: 'npm test' }));
      await completeTask(api, 't1', ((_m: string, o?: { title?: string; extraLabel?: string }) => (reqs.push({ ...o }), true)) as never, task({ verifyCommand: 'npm test' }));
      const r = reqs.find((x) => x.extraLabel);
      expect(r?.title).toBe('検証を実行せずに Merge しますか');
      expect(r?.extraLabel).toContain('検証を実行');
    });
    test('未実行の Merge の確認は1回で、検証への言及がある', async () => {
      const reqs: Array<{ m: string; title?: string; extraLabel?: string }> = [];
      const { api } = fakeApi(() => new Response(JSON.stringify({ id: 't1' })));
      await completeTask(api, 't1', ((m: string, o?: { title?: string; extraLabel?: string }) => (reqs.push({ m, ...o }), true)) as never, task({ verifyCommand: 'npm test' }));
      expect(reqs).toHaveLength(1);
      expect(reqs[0].m).toContain('検証');
      expect(reqs[0].extraLabel).toBe('検証を実行');
    });
    test('「…」メニューの項目が状態ごとの表と一致する', () => {
      for (const [state, ids] of Object.entries(MORE_MENU_TABLE)) {
        expect(moreMenuItems(state as never)).toEqual(ids);
        const t = state === 'done' ? task({ status: 'done' as never, state: 'done' as never })
          : state === 'discarded' ? task({ status: 'discarded', state: 'stopped' })
          : state === 'conflict' ? task({ status: 'conflict' as never })
          : task({ state: state as never });
        const h = view(t, { onDuplicate: () => {} });
        const got = [...h.matchAll(/data-menu-item="([a-z-]+)"/g)].map((m) => m[1]);
        expect(got).toEqual(ids);
      }
    });
    test('案内する / ? G を案内から外すか動作させる', () => {
      const home = readFileSync('src/web/components/Home.tsx', 'utf8');
      const foot = home.slice(home.indexOf('<footer className="list-foot">'), home.indexOf('</footer>'));
      const keys = [...foot.matchAll(/<Kbd>([^<]+)<\/Kbd>/g)].map((m) => m[1]);
      const state = readFileSync('src/web/taskListState.ts', 'utf8');
      for (const k of ['?', 'G']) if (keys.includes(k)) expect(state).toContain(`'${k}'`);
      expect(state).toContain("'/'");
    });
  });
});

describe('T3: 状態別表示の整合', () => {
  test('完了タスクの差分件数と表示ファイル数が一致する', () => {
    const files = ['a.ts', 'b.ts', 'c.ts'];
    const t = task({ status: 'completed', state: 'done', changedFiles: files, finalDiff: { files, filesChanged: 3, linesAdded: 5, linesDeleted: 1 } } as never);
    const h = view(t, { changes: [] });
    expect((h.match(/class="path"/g) ?? []).length).toBe(3);
    expect(h).toContain('3 ファイル');
  });
  test('競合タスクの競合件数と帯のファイル名が一致する', () => {
    const h = view(task({ status: 'conflict', conflictFiles: ['src/a.ts', 'README.md'] } as never));
    expect(h).toContain('競合: src/a.ts, README.md');
    expect(h).toContain('2 件');
  });
  test('停止タスクに終了コードと最後の出力が表示される', () => {
    const h = view(task({ state: 'stopped', demoExitCode: 1, demoLastOutput: ['npm ERR! code ENOTFOUND', 'Agent が終了コード 1 で終了しました'] } as never));
    expect(h).toContain('終了コード 1');
    expect(h).toContain('npm ERR! code ENOTFOUND');
    expect(h).not.toContain('Agent が終了コード 1 で終了しました');
  });
  test('「Workspace で開く」は当該タスクの Workspace 画面へのリンク', () => {
    const h = view(task({ workspaceId: 'w9' }), { selected: 'a.ts' });
    expect(h).toContain('href="/workspaces/w9?file=a.ts"');
  });
});

describe('T6: Diff の帯（1段・構文色・変更の札・増減・overview ruler なし）', () => {
  const renderBar = (extra: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(DiffViewer, { path: 'src/a.ts', original: 'a\nb', modified: 'a\nc\nd', status: 'M', ...extra } as never));
  const countOf = (h: string, re: RegExp) => (h.match(re) ?? []).length;

  test('Diff の帯が1段である（タスク画面の Diff 欄に帯が1つだけ）', () => {
    const viewer = createElement(DiffViewer, { path: 'a.ts', original: 'a', modified: 'b', status: 'M' } as never);
    const h = view(task(), { selected: 'a.ts', viewer });
    const pane = h.slice(h.indexOf('aria-label="Diff"'), h.indexOf('aria-label="Terminal"'));
    expect(countOf(pane, /class="[^"]*\bdiff-bar\b/g)).toBe(1);
    expect(countOf(pane, /class="pane-head/g)).toBe(1);
    expect(pane).not.toContain('diff-tabs');
    expect(pane).toContain('Workspace で開く');
  });
  test('ファイルの変更の札と増減が帯に出る（増減は表示中の差分と同じ数え方）', () => {
    const h = renderBar();
    expect(h).toMatch(/class="fstat m"/);
    expect(h).toMatch(/class="add[^"]*"[^>]*>\+2</);
    expect(h).toMatch(/class="del[^"]*"[^>]*>[−-]1</);
    expect(renderBar({ status: '?' })).toMatch(/class="fstat a"/);
  });
  test('構文の色の規則がテーマにある', () => {
    const t = buildMonacoTheme(() => '');
    const tokens = Object.fromEntries(t.rules.map((r) => [r.token, r.foreground]));
    for (const k of ['keyword', 'string', 'comment', 'number', 'type']) expect(tokens[k], k).toMatch(/^[0-9a-f]{6}$/i);
    expect(new Set([tokens.keyword, tokens.string, tokens.comment, tokens.number]).size).toBe(4);
  });
  test('overview ruler が無い', () => {
    expect(DIFF_VIEW_OPTIONS.renderOverviewRuler).toBe(false);
    expect(DIFF_VIEW_OPTIONS.overviewRulerLanes).toBe(0);
    expect(DIFF_VIEW_OPTIONS.overviewRulerBorder).toBe(false);
    expect(DIFF_VIEW_OPTIONS.hideCursorInOverviewRuler).toBe(true);
  });
});

describe('T6: 確認ダイアログが設計 7.15 の表と一致する', () => {
  type Req = { m: string; title?: string; confirmLabel?: string; extraLabel?: string; danger?: boolean };
  const run = async (t: Partial<TaskRow>) => {
    const reqs: Req[] = [];
    const { api } = fakeApi(() => new Response(JSON.stringify({ id: 't1' })));
    await completeTask(api, 't1', ((m: string, o?: object) => (reqs.push({ m, ...o }), false)) as never, task(t));
    return reqs;
  };
  test('Discard', async () => {
    const reqs: Req[] = [];
    const { api } = fakeApi(() => new Response('{}'));
    await abortTask(api, 't1', ((m: string, o?: object) => (reqs.push({ m, ...o }), false)) as never, { dirty: true, name: 'ws-1', branch: 'task/ab12cd34', files: 3 });
    expect(reqs).toHaveLength(1);
    expect(reqs[0]).toMatchObject({ title: 'このタスクを Discard しますか', confirmLabel: 'Discard する', danger: true });
    expect(reqs[0].m).toBe('Workspace（ブランチ task/ab12cd34）と、まだ Merge していない変更（3 ファイル）を削除します。元に戻せません。');
  });
  test('Merge（検証が未実行）', async () => {
    const reqs = await run({ verifyCommand: 'npm test', changes: { files: 3, added: 1, deleted: 0 } });
    expect(reqs).toEqual([{ m: '検証コマンド npm test はまだ実行していません。Merge すると、3 ファイルの変更が main に入ります。', title: '検証を実行せずに Merge しますか', confirmLabel: 'Merge する', extraLabel: '検証を実行' }]);
  });
  test('Merge（検証が失敗）', async () => {
    const at = new Date(Date.now() - 3 * 60_000).toISOString();
    const reqs = await run({ verifyCommand: 'npm test', changes: { files: 3, added: 1, deleted: 0 }, verifyResult: { ok: false, output: 'x', at, workspaceId: 'w1', taskId: 't1' } });
    expect(reqs).toHaveLength(1);
    expect(reqs[0]).toMatchObject({ title: '検証が失敗したまま Merge しますか', confirmLabel: '失敗のまま Merge する', extraLabel: '検証を実行', danger: true });
    expect(reqs[0].m).toMatch(/^npm test が .+に失敗しました。Merge すると、失敗したままの変更が main に入ります。$/);
  });
  test('Merge（変更が0）', async () => {
    const reqs = await run({ changes: { files: 0, added: 0, deleted: 0 }, verifyCommand: 'npm test' });
    expect(reqs).toEqual([{ m: 'Workspace に変更がありません。完了にすると Workspace を削除します。', title: '変更なしで完了にしますか', confirmLabel: '完了にする' }]);
  });
  test('Merge（検証が合格）は確認なしで進む', async () => {
    const reqs: Req[] = [];
    const { api, calls } = fakeApi(() => new Response(JSON.stringify({ id: 't1' })));
    const ok = { ok: true, output: '', at: new Date().toISOString(), workspaceId: 'w1', taskId: 't1' };
    await completeTask(api, 't1', ((m: string) => (reqs.push({ m }), true)) as never, task({ verifyCommand: 'npm test', verifyResult: ok, changes: { files: 1, added: 1, deleted: 0 } }));
    expect(reqs).toHaveLength(0);
    expect(calls).toHaveLength(1);
  });
  test('見出しに「？」を付けず、ボタンは動詞＋する', async () => {
    for (const r of [...await run({ verifyCommand: 'x' }), ...await run({ changes: { files: 0, added: 0, deleted: 0 } })]) {
      expect(r.title).not.toMatch(/[？?]/);
      expect(r.confirmLabel).toMatch(/する$/);
    }
  });
  test('未実行・古い検証の Merge で「検証を実行」が出る', async () => {
    const stale = { ok: true, output: '', at: new Date().toISOString(), workspaceId: 'w1', taskId: 't1' };
    for (const t of [{ verifyCommand: 'npm test' }, { verifyCommand: 'npm test', verifyResult: stale, verifyFreshness: 'stale' as const }]) {
      expect((await run(t))[0].extraLabel).toBe('検証を実行');
    }
  });
});

describe('r10-#7: 停止の理由（本物のタスク）', () => {
  const stopped = () => task({ state: 'stopped', exitCode: 2, lastOutput: ['bye', 'error: boom'] } as never);
  test('本物のタスクを停止すると終了コードと最後の出力が表示される', () => {
    const h = view(stopped());
    expect(h).toContain('終了コード 2');
    expect(h).toContain('error: boom');
  });
  test('停止時に同じ出力が帯と Terminal に重複しない', () => {
    const h = view(stopped());
    expect(h.split('error: boom').length - 1).toBe(1);
    expect(h.split('終了コード 2').length - 1).toBe(1);
  });
  test('Agent 停止中は追加の指示の欄が無い', () => {
    expect(view(stopped())).not.toContain('aria-label="追加の指示"');
  });
});

describe('T7: 骨組み・1 files・新規ファイルの行数', () => {
  const base = {
    changes: [], selected: null, message: '', busy: false, error: '', terminal: null, viewer: null, now: Date.parse('2026-01-01T00:18:00Z'),
    onSelect: () => {}, onMessage: () => {}, onSend: () => {}, onVerify: () => {}, onComplete: () => {}, onAbort: () => {},
    onRename: () => {}, onFixByAgent: () => {}, onFocusTerminal: () => {},
  };
  test('r4-#5: 差分を読み込む前は「変更ファイルなし」でなく骨組みが出る', () => {
    const h = renderToStaticMarkup(createElement(TaskViewView, { ...base, task: task(), changesLoaded: false } as never));
    expect(h).not.toContain('変更ファイルなし');
    expect(h).not.toContain('変更ファイルを選ぶと');
    expect(h).toContain('data-testid="diff-skeleton"');
    const done = renderToStaticMarkup(createElement(TaskViewView, { ...base, task: task(), changesLoaded: true } as never));
    expect(done).not.toContain('diff-skeleton');
  });
  test('r10-#10: 確認文が「1 files」でなく「1 ファイル」になる', async () => {
    const msgs: string[] = [];
    const api = createApi((async () => new Response('{}')) as never);
    await completeTask(api, 't1', (m) => (msgs.push(m), false), task({ verifyCommand: 'npm test', changes: { files: 1, added: 1, deleted: 0 } }));
    expect(msgs[0]).not.toMatch(/\d+ files/);
    expect(msgs[0]).toContain('1 ファイル');
    const m2: string[] = [];
    await abortTask(api, 't1', (m) => (m2.push(m), false), { files: 1 });
    expect(m2[0]).not.toMatch(/\d+ files/);
  });
  test('r10-#10: 新規ファイルの行数は末尾の改行を行に数えない', () => {
    expect(lineStats('', 'a\nb\n')).toEqual({ added: 2, deleted: 0 });
    expect(lineStats('a\n', '')).toEqual({ added: 0, deleted: 1 });
    expect(lineStats('a\nb', 'a\nc')).toEqual({ added: 1, deleted: 1 });
  });
});

describe('幅 1024 の切れ（r11-5）', () => {
  const css = readFileSync('src/web/styles.css', 'utf8');
  test('検証の見出しは折り返せて、再実行ボタンは縮まない', () => {
    expect(css).toMatch(/\.sec-title \{[^}]*flex-wrap: wrap/);
    expect(css).toMatch(/\.sec-title \.act \{[^}]*flex: none/);
  });
  test('情報欄の「作業」「待ち」は切らずに 2 行に分ける', () => {
    expect(css).toMatch(/\.figure \.s\.one-line > span \{ display: block/);
    expect(readFileSync('src/web/components/TaskView.tsx', 'utf8')).toContain('うち待ち ${elapsedText(wait)}');
  });
});

describe('T1: 利用者停止の表示と最後の出力の 1 行化', () => {
  const stopped = (o: Record<string, unknown> = {}) => task({ state: 'stopped', exitCode: 143, lastOutput: ['error: boom'], ...o } as never);
  test('stoppedBy:user は「停止しました（あなたが止めた）」で終了コードを出さない', () => {
    const h = view(stopped({ stoppedBy: 'user' }));
    expect(h).toContain('停止しました（あなたが止めた）');
    expect(h).not.toContain('終了コード');
  });
  test('stoppedBy が無い既存データは従来どおり終了コードを出す', () => {
    const h = view(stopped());
    expect(h).toContain('Agent が停止しています');
    expect(h).toContain('終了コード 143');
    expect(h).not.toContain('あなたが止めた');
  });
  test('CR を含む出力は最後の部分だけが 1 行で表示される', () => {
    const h = view(stopped({ lastOutput: ['done', 'progress 10%\rprogress 50%\rprogress 100%'] }));
    expect(h).toContain('progress 100%');
    expect(h).not.toContain('progress 10%');
    expect(h).not.toContain('progress 50%');
    expect(h).not.toContain('\r');
  });
});

describe('T3: 停止の帯 1 本と 2 行目の抽出', () => {
  const stoppedEmpty = (o: Record<string, unknown> = {}) => task({ state: 'stopped', status: 'active', exitCode: 1, changes: { files: 0, added: 0, deleted: 0 }, lastOutput: ['error: boom'], ...o } as never);
  const bands = (h: string) => (h.match(/class="band /g) ?? []).length;
  test('停止タスクに「変更なしで完了にできます」が出ない', () => {
    expect(view(stoppedEmpty())).not.toContain('変更なしで完了にできます');
  });
  test('帯が 1 本で右に「完了にする」がある', () => {
    const h = view(stoppedEmpty());
    expect(bands(h)).toBe(1);
    expect(h).toContain('class="band stopped"');
    expect(h.slice(h.indexOf('class="acts"'))).toContain('完了にする</button>');
  });
  test('最後の出力にエラー行があればそれが 2 行目に出る', () => {
    const h = view(stoppedEmpty({ lastOutput: ['error: boom', 'tail line'] }));
    expect(h).toContain('error: boom');
    expect(h).not.toContain('tail line</pre>');
  });
  test('決まり文句のみの出力なら 2 行目が無い', () => {
    expect(view(stoppedEmpty({ lastOutput: ['Agent が終了コード 1 で終了しました'] }))).not.toContain('last-output');
  });
  test('出力なしなら 2 行目が無い', () => {
    expect(view(stoppedEmpty({ lastOutput: [] }))).not.toContain('last-output');
  });
  test('空行・プロンプト記号・ANSI のみの行は除外される', () => {
    expect(meaningfulLine(['real line', '', '   ', '$', '>', '❯ ', '\u001b[0m', '\u001b[2K\u001b[1G'])).toBe('real line');
    expect(meaningfulLine(['', '>', '\u001b[0m'])).toBe('');
  });
  test('エラー行を優先し、無ければ最後の中身のある行', () => {
    expect(meaningfulLine(['Build failed', 'later'])).toBe('Build failed');
    expect(meaningfulLine(['a', 'b'])).toBe('b');
  });
});
