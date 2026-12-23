import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { TaskViewView } from '../src/web/components/TaskView';
import { WorkspaceBar } from '../src/web/components/WorkspaceBar';
import { GitPanel } from '../src/web/components/GitPanel';
import { AgentTabs } from '../src/web/components/AgentTabs';
import { FileTree } from '../src/web/components/FileTree';
import { verifyTail } from '../src/shared/task';
import { createApi } from '../src/web/api';
import { abortTask, completeTask, fixInWorkspace } from '../src/web/taskViewState';
import { ConfirmDialog } from '../src/web/components/ConfirmDialog';
import { DiffViewer, isNewFileDiff, lineStats } from '../src/web/components/DiffViewer';
import { parseRoute } from '../src/web/route';
import { ApiError } from '../src/web/errors';
import { ErrorDetail } from '../src/web/components/ErrorDetail';
import type { TaskRow } from '../src/web/taskListState';

const css = readFileSync('src/web/styles.css', 'utf8');
const rule = (sel: string) => css.split('}').filter((b) => b.split('{')[0].trim() === sel).map((b) => b.split('{')[1]).join(';');

const task = (o: Record<string, unknown> = {}): TaskRow => ({
  id: 't1', title: 'T', prompt: 'p', kind: 'feature', agentKind: 'claude', model: '', baseBranch: 'main', workspaceId: 'w1',
  status: 'active', state: 'working', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', verifyCommand: 'sh check.sh', ...o,
} as never);
const view = (t: TaskRow) => renderToStaticMarkup(createElement(TaskViewView, {
  task: t, changes: [], selected: null, message: '', busy: false, error: '', terminal: null, viewer: null, now: Date.parse('2026-01-01T09:00:00Z'),
  onSelect() {}, onMessage() {}, onSend() {}, onVerify() {}, onComplete() {}, onAbort() {}, onRename() {}, onFixByAgent() {}, onFocusTerminal() {},
}));

describe('T7 検証失敗の出力', () => {
  test('終了コードと出力末尾が画面に出る', () => {
    const h = view(task({ verifyResult: { ok: false, output: 'boom: line', exitCode: 3, at: '2026-01-01T01:00:00Z', workspaceId: 'w1', taskId: 't1' } }));
    expect(h).toContain('終了コード 3');
    expect(h).toContain('boom: line');
  });
  test('verifyTail は末尾だけ返す', () => {
    expect(verifyTail('a'.repeat(5000), 100)).toHaveLength(100);
  });
  test('サーバーが exitCode を返す', () => {
    expect(readFileSync('src/server/taskManager.ts', 'utf8')).toContain('exitCode');
  });
});

describe('T7 情報欄', () => {
  test('待ちが無いとき「うち待ち」が出ない', () => {
    expect(view(task())).not.toContain('うち待ち');
  });
  test('1440 と 1024 で1行に収める CSS', () => {
    expect(rule('.figure .s.one-line')).toMatch(/white-space:\s*nowrap/);
    expect(rule('.figure .s.one-line')).toMatch(/overflow:\s*hidden/);
    expect(view(task())).toContain('class="s one-line"');
  });
});

describe('T7 Workspace 画面の部品', () => {
  const ws = { id: 'w', path: '/a/b', branch: 'feat', isMain: false } as never;
  test('上部右のアイコン群に title と aria-label が付く', () => {
    const h = renderToStaticMarkup(createElement(WorkspaceBar, { workspace: ws, onPalette() {}, onSearch() {}, onSplit() {}, onSettings() {}, onHelp() {}, onDelete() {} }));
    for (const l of ['ファイルを開く', '検索', 'エディタを左右に分ける', 'その他']) {
      expect(h).toMatch(new RegExp(`<button[^>]*class="[^"]*btn[^"]*icon-only[^"]*"[^>]*title="[^"]+"[^>]*aria-label="${l}"`));
    }
    // 設定とキー一覧は「…」メニューの中
    for (const l of ['Settings', 'ショートカット一覧']) expect(h).toMatch(new RegExp(`role="menuitem"[^>]*>(?:<svg[\\s\\S]*?</svg>)?${l}</button>`));
  });
  test('タスクの題名をパンくずに出し、タスクへのリンクとブランチの札を添える（ブランチ名は1回だけ）', () => {
    const h = renderToStaticMarkup(createElement(WorkspaceBar, { workspace: ws, task: { id: 't1', title: '検索を付ける' }, onSearch() {}, onSettings() {}, onHelp() {}, onDelete() {} }));
    expect(h).toContain('href="/tasks/t1"');
    expect(h).toMatch(/class="here">検索を付ける</);
    expect(h.match(/>feat</g)).toHaveLength(1);
    // タスクが無ければブランチ名が題名になり、札は重ねない
    const plain = renderToStaticMarkup(createElement(WorkspaceBar, { workspace: ws, onSearch() {}, onSettings() {}, onHelp() {}, onDelete() {} }));
    expect(plain).toMatch(/class="here">feat</);
    expect(plain).not.toContain('branch-tag');
  });
  const panel = (changes: unknown[], message = 'm') => renderToStaticMarkup(createElement(GitPanel, {
    changes: changes as never, message, mergeMode: 'ff', conflicts: [], caps: null,
    onToggle() {}, onMessage() {}, onCommit() {}, onMergeMode() {}, onMerge() {}, onPush() {}, onPr() {},
  }));
  test('Stage 0 件で Commit が押せず理由が出る', () => {
    const h = panel([{ path: 'a.ts', status: 'M', staged: false }]);
    expect(h).toMatch(/<button[^>]*disabled[^>]*>[^]*?Commit/);
    expect(h).toContain('Stage したファイルがありません');
  });
  test('Commit は .btn primary、Merge 方式は v3 のラジオ', () => {
    const h = panel([{ path: 'a.ts', status: 'M', staged: true }]);
    expect(h).toMatch(/class="btn primary[^"]*"[^>]*>[^]*?Commit/);
    expect(h).toMatch(/role="radiogroup"[\s\S]*role="radio"/);
    expect(h).not.toContain('type="radio"');
    expect(css).toContain('.seg-control');
  });
  test('新規ファイルは木の見出し行の sm アイコンボタン、「Agent を起動」は帯の右の ghost sm（設計 9.9）', () => {
    const t = renderToStaticMarkup(createElement(FileTree, { entries: { '': [] }, expanded: new Set(['']), onToggle() {}, onOpen() {}, onCreate() {} }));
    expect(t).toMatch(/class="side-head"[\s\S]*<button[^>]*class="[^"]*btn icon-only sm tree-new"[^>]*aria-label="新規ファイル"/);
    const a = renderToStaticMarkup(createElement(AgentTabs, { agents: [], active: null, onSelect() {}, onStop() {}, onLaunch() {} }));
    expect(a).toMatch(/class="btn ghost sm[^"]*"[^>]*>[^]*?Agent を起動/);
  });
});

describe('T2 競合タスクの流れ（画面側）', () => {
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
  const mk = (respond: (u: string) => Response) => createApi((async (u: string) => respond(u)) as unknown as typeof fetch);

  test('Workspace で直すを押すと競合ファイルを開く Workspace 画面の href が返る', async () => {
    const api = mk(() => json({ files: ['src/a.ts', 'b.ts'], instruction: 'x' }));
    expect(await fixInWorkspace(api, 't1', 'w 1')).toEqual({ ok: true, href: '/workspaces/w%201?file=src%2Fa.ts' });
    expect(parseRoute('/workspaces/w%201', '?file=src%2Fa.ts')).toEqual({ page: 'workspace', id: 'w 1', file: 'src/a.ts' });
  });

  test('競合タスクの Workspace の Merge は確認ダイアログを通り、API の文をそのまま出さない', async () => {
    const raw = '取り込みに失敗: 衝突しました: README.md';
    const api = mk((u) => (u.endsWith('/merge') ? json({ error: raw, conflicts: ['README.md'] }, 409) : json({})));
    const asked: string[] = [];
    const t = { id: 't1', workspaceId: 'w1' } as never;
    const r = await completeTask(api, 't1', (m) => { asked.push(m); return true; }, t, (ack) => api.merge('w1', 'ff', ack));
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('Merge');
    expect(r.ok).toBe(false);
    const msg = (r as { error: string }).error;
    expect(msg).not.toContain(raw);
    expect(msg).toContain('README.md');
    expect(msg).toContain('競合');
    let called = false;
    const r2 = await completeTask(api, 't1', () => false, t, async () => { called = true; });
    expect(called).toBe(false);
    expect(r2).toEqual({ ok: false, cancelled: true });
  });

  test('Commit 失敗の要約と詳細が分かれて返り、詳細を展開できる', () => {
    const err = new ApiError('Commit できません: 未解決の競合が 1 件あります', 'U README.md\nfatal: x');
    const h = renderToStaticMarkup(createElement(ErrorDetail, { error: err }));
    expect(h).toContain('Commit できません: 未解決の競合が 1 件あります');
    expect(h).toMatch(/<details[^>]*>[^]*<summary[^>]*>詳細[^]*fatal: x/);
  });
});

describe('第5版Q4 T2: 文言・Merge 方式・新規ファイルの Diff', () => {
  const api = () => createApi({ baseUrl: 'http://x/', token: 't', fetch: (async () => new Response('{}')) as never } as never);
  test('検証の失敗は「たった今失敗しました」で、旧文言「たった今に」が無い', async () => {
    const failed = (at: string) => task({ verifyCommand: 'npm test', changes: { files: 1, added: 1, deleted: 0 }, verifyResult: { ok: false, output: 'x', at, workspaceId: 'w1', taskId: 't1' } });
    const msgs: string[] = [];
    await completeTask(api(), 't1', (m) => (msgs.push(m), false), failed(new Date().toISOString()));
    expect(msgs[0]).toContain('たった今失敗しました');
    expect(msgs[0]).not.toContain('たった今に');
    await completeTask(api(), 't1', (m) => (msgs.push(m), false), failed(new Date(Date.now() - 5 * 60_000).toISOString()));
    expect(msgs[1]).toContain('分前に失敗しました');
  });
  test('Discard の確認はブランチ名を出し、16 進 ID を出さない', async () => {
    const msgs: string[] = [];
    await abortTask(api(), 't1', (m) => (msgs.push(m), false), { name: '3f9a1c2b7d4e', branch: 'task/3f9a1c2b', files: 2 });
    expect(msgs[0]).toContain('task/3f9a1c2b');
    expect(msgs[0]).not.toMatch(/[0-9a-f]{12}/);
  });
  test('タスクの Workspace に方式の切り替えが無く、Merge ダイアログ内にだけある', () => {
    const p = (extra: Record<string, unknown>) => renderToStaticMarkup(createElement(GitPanel, {
      changes: [{ path: 'a.ts', status: 'M', staged: true }] as never, message: 'm', mergeMode: 'ff', conflicts: [], caps: null,
      onToggle() {}, onMessage() {}, onCommit() {}, onMergeMode() {}, onMerge() {}, onPush() {}, onPr() {}, ...extra,
    }));
    expect(p({ mergeModeInDialog: true })).not.toContain('Merge の方式');
    expect(p({})).toContain('Merge の方式');
    const dlg = renderToStaticMarkup(createElement(ConfirmDialog, { title: 'Merge しますか', message: 'm', choices: [{ value: 'ff', label: '早送り' }, { value: 'merge', label: 'マージコミット' }], choice: 'ff', onChoice() {}, onResult() {} }));
    expect(dlg).toContain('Merge の方式');
    expect(dlg).toContain('早送り');
    expect(dlg).toContain('マージコミット');
  });
  test('新規ファイルは空の「−」行が出る差分ではなく追加だけの表示にする', () => {
    expect(isNewFileDiff('', 'a\nb\n')).toBe(true);
    expect(isNewFileDiff('a\n', 'a\nb\n')).toBe(false);
    expect(isNewFileDiff('', '')).toBe(false);
    const h = renderToStaticMarkup(createElement(DiffViewer, { path: 'n.ts', original: '', modified: 'a\n', status: 'A' }));
    expect(h).toContain('data-new-file="true"');
    expect(lineStats('', 'a\nb\n').deleted).toBe(0);
  });
});

describe('T4 保存のみの状態の「main へ Merge」', () => {
  test('title が状態に合う（直して保存しただけ → Commit を促す。印が残る → 塊のボタンを促す）', async () => {
    const { conflictMergeReason } = await import('../src/shared/mergeability');
    const noop = () => {};
    const html = (reason?: string) => renderToStaticMarkup(createElement(GitPanel, {
      changes: [], message: '', mergeMode: 'ff', conflicts: [], caps: null, baseName: 'main', mergeDisabledReason: reason,
      onToggle: noop, onMessage: noop, onCommit: noop, onMergeMode: noop, onMerge: noop, onPush: noop, onPr: noop,
    } as never));
    const saved = conflictMergeReason({ status: 'conflict', merging: true, conflictMarkers: false, conflictResolved: false });
    expect(html(saved)).toMatch(/<button[^>]*title="Merge を確定する（Commit）と押せます"[^>]*>[\s\S]*main へ Merge/);
    expect(html(saved)).not.toContain('競合を直すと押せます');
    const marked = conflictMergeReason({ status: 'conflict', merging: true, conflictMarkers: true, conflictFiles: ['x/app.ts'] });
    expect(marked).toBe('競合が 1 ファイルに残っています（app.ts）。塊の上のボタンで選んで保存してください');
  });
});
