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
    const h = renderToStaticMarkup(createElement(WorkspaceBar, { workspace: ws, onSearch() {}, onSettings() {}, onHelp() {}, onDelete() {} }));
    for (const l of ['検索', '設定', 'ショートカット一覧', 'その他']) {
      expect(h).toContain(`title="${l}"`);
      expect(h).toContain(`aria-label="${l}"`);
    }
  });
  test('タスクへ戻るリンクが出てブランチ名を重ねない', () => {
    const h = renderToStaticMarkup(createElement(WorkspaceBar, { workspace: ws, task: { id: 't1', title: '検索を付ける' }, onSearch() {}, onSettings() {}, onHelp() {}, onDelete() {} }));
    expect(h).toContain('href="/tasks/t1"');
    expect(h).toContain('検索を付ける');
    expect(h).not.toContain('feat');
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
    expect(h).toContain('class="radio"');
    expect(css).toContain('.radio');
  });
  test('「＋ 新規ファイル」と「Agent を起動」が .btn', () => {
    const t = renderToStaticMarkup(createElement(FileTree, { entries: { '': [] }, expanded: new Set(['']), onToggle() {}, onOpen() {}, onCreate() {} }));
    expect(t).toMatch(/class="btn[^"]*tree-new/);
    const a = renderToStaticMarkup(createElement(AgentTabs, { agents: [], active: null, onSelect() {}, onStop() {}, onLaunch() {} }));
    expect(a).toMatch(/class="btn primary"[^>]*>[^]*?Agent を起動/);
  });
});
