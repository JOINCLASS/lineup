// T3: 変更一覧と Diff を merge-base 基準にする（commit 済み・未 commit・A/D/R の札・競合・完了の保存 Diff・Git 欄の同一集計・見本の数字）
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { changedEntries, diff as gitDiff } from '../src/server/gitOps';
import { loadLineupDemo } from '../src/server/lineupDemo';
import { TaskStore } from '../src/server/taskStore';
import { workspaceId } from '../src/server/workspaces';
import type { Task } from '../src/shared/task';
import { savedFileDiff } from '../src/web/taskViewState';
import { withDefaults } from './helpers';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});
const tmp = (p: string) => realpathSync(mkdtempSync(join(tmpdir(), p)));

/** main に 3 ファイルあるリポジトリと、そこから分かれた worktree（ブランチ feat）を作る */
function setup() {
  const base = tmp('wb-chg-');
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'ignore' });
  g(repo, 'init', '-b', 'main');
  g(repo, 'config', 'user.email', 't@example.com');
  g(repo, 'config', 'user.name', 't');
  writeFileSync(join(repo, 'keep.txt'), 'keep\n');
  writeFileSync(join(repo, 'gone.txt'), 'gone\n');
  writeFileSync(join(repo, 'old-name.txt'), Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n') + '\n');
  g(repo, 'add', '.');
  g(repo, 'commit', '-m', 'init');
  const ws = join(base, 'ws');
  g(repo, 'worktree', 'add', '-b', 'feat', ws, 'main');
  g(repo, 'config', '--local', 'branch.feat.workbenchBase', 'main');
  g(ws, 'config', 'user.email', 't@example.com');
  g(ws, 'config', 'user.name', 't');
  return { base, repo, ws, g };
}

/** commit 済み: 新規 added.txt・削除 gone.txt・改名 old-name.txt → new-name.txt。未 commit: keep.txt の編集と未追跡 loose.txt */
function change(ws: string, g: ReturnType<typeof setup>['g']) {
  writeFileSync(join(ws, 'added.txt'), 'new\n');
  rmSync(join(ws, 'gone.txt'));
  renameSync(join(ws, 'old-name.txt'), join(ws, 'new-name.txt'));
  g(ws, 'add', '-A');
  g(ws, 'commit', '-m', 'work');
  writeFileSync(join(ws, 'keep.txt'), 'keep\nedited\n');
  writeFileSync(join(ws, 'loose.txt'), 'loose\n');
}

describe('changedEntries / diff（merge-base 基準）', () => {
  test('commit 済みと未 commit の両方が含まれる', async () => {
    const { ws, g } = setup();
    change(ws, g);
    const paths = (await changedEntries(ws, 'main')).map((e) => e.path);
    expect(paths).toEqual(['added.txt', 'gone.txt', 'keep.txt', 'loose.txt', 'new-name.txt']);
    const text = (await gitDiff(ws, { base: 'main' })).text;
    expect(text).toContain('added.txt');
    expect(text).toContain('+edited');
    expect(text).toContain('loose.txt');
  });

  test('新規は A、削除は D、改名は R、編集は M の札になる', async () => {
    const { ws, g } = setup();
    change(ws, g);
    const by = Object.fromEntries((await changedEntries(ws, 'main')).map((e) => [e.path, e.status]));
    expect(by).toEqual({ 'added.txt': 'A', 'gone.txt': 'D', 'keep.txt': 'M', 'loose.txt': 'A', 'new-name.txt': 'R' });
  });

  test('Base が先へ進んでも、その分を変更に数えない', async () => {
    const { repo, ws, g } = setup();
    change(ws, g);
    writeFileSync(join(repo, 'main-only.txt'), 'x\n');
    g(repo, 'add', '.');
    g(repo, 'commit', '-m', 'main moves');
    expect((await changedEntries(ws, 'main')).map((e) => e.path)).not.toContain('main-only.txt');
  });

  test('オプションに見える base は拒否する', async () => {
    const { ws } = setup();
    await expect(changedEntries(ws, '--output=x')).rejects.toThrow();
  });
});

describe('API: タスク画面と Workspace の Git 欄', () => {
  const task = (id: string, wsId: string, over: Partial<Task> = {}): Task => ({
    id,
    title: id,
    prompt: 'p',
    kind: '機能追加',
    agentKind: 'claude',
    model: 'sonnet',
    baseBranch: 'main',
    workspaceId: wsId,
    status: 'active',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...over,
  });

  async function start(over: Partial<Task> = {}) {
    const s = setup();
    change(s.ws, s.g);
    const dir = tmp('wb-chg-store-');
    const wsId = workspaceId(s.ws);
    new TaskStore(s.repo, dir).save(task('t1', wsId, over));
    const app = withDefaults(await buildApp({ repo: s.repo, taskStoreDir: dir }));
    cleanups.push(() => app.close());
    return { ...s, app, wsId };
  }

  test('進行中: 一覧に commit 済み・未 commit が札つきで出て、Workspace の Git 欄と件数が一致する', async () => {
    const { app, wsId } = await start();
    const t = (await app.inject({ method: 'GET', url: '/api/tasks/t1' })).json();
    expect(t.changedFiles).toHaveLength(5);
    expect(t.changes.files).toBe(5);
    expect(Object.fromEntries(t.changedEntries.map((e: { path: string; status: string }) => [e.path, e.status]))['new-name.txt']).toBe('R');
    const gitPane = (await app.inject({ method: 'GET', url: `/api/workspaces/${wsId}/changes?base=main` })).json();
    expect(gitPane).toHaveLength(t.changedFiles.length);
    // 1 ファイルの Diff も merge-base 時点との比較（commit 済みの削除ファイルは working が空）
    const d = (await app.inject({ method: 'GET', url: `/api/workspaces/${wsId}/diff?path=gone.txt&base=main` })).json();
    expect(d.head).toBe('gone\n');
    expect(d.working).toBe('');
    const k = (await app.inject({ method: 'GET', url: `/api/workspaces/${wsId}/diff?path=keep.txt&base=main` })).json();
    expect(k.head).toBe('keep\n');
    expect(k.working).toBe('keep\nedited\n');
  });

  test('競合の修復を始めて解消（未解消なし・merge 途中でない）したら conflictFiles は空になる', async () => {
    const { app } = await start({ status: 'conflict', conflictFiles: ['keep.txt'], conflictFixing: true });
    const t = (await app.inject({ method: 'GET', url: '/api/tasks/t1' })).json();
    expect(t.conflictFiles).toEqual([]);
  });

  test('競合のタスクでも一覧が読める', async () => {
    const { app } = await start({ status: 'conflict', conflictFiles: ['keep.txt'] });
    const t = (await app.inject({ method: 'GET', url: '/api/tasks/t1' })).json();
    expect(t.changedFiles).toContain('keep.txt');
    expect(t.changedFiles).toHaveLength(5);
    expect(t.conflictFiles).toEqual(['keep.txt']);
  });

  test('完了は保存した Diff の中身を返す', async () => {
    const { app } = await start({
      status: 'completed',
      finalDiff: { filesChanged: 1, linesAdded: 1, linesDeleted: 0, files: ['a.txt'], statuses: { 'a.txt': 'A' }, text: 'diff --git a/a.txt b/a.txt\n--- /dev/null\n+++ b/a.txt\n@@ -0,0 +1 @@\n+hello\n' },
    });
    const t = (await app.inject({ method: 'GET', url: '/api/tasks/t1' })).json();
    expect(t.savedDiff).toContain('+hello');
    expect(t.changedEntries).toEqual([{ path: 'a.txt', status: 'A' }]);
  });

  test('savedFileDiff は 1 ファイル分の hunk だけを取り出す', () => {
    const text = 'diff --git a/a b/a\n--- a/a\n+++ b/a\n@@ -1 +1 @@\n-x\n+y\ndiff --git a/b b/b\n--- a/b\n+++ b/b\n@@ -1 +1 @@\n-p\n+q\n';
    expect(savedFileDiff(text, 'b')).toBe('@@ -1 +1 @@\n-p\n+q');
    expect(savedFileDiff(text, 'zzz')).toBeNull();
  });
});

describe('LINEUP_DEMO の数字は実差分と一致する', () => {
  test('進行中の見本の「+N −M」が擬似差分の + / − 行数と同じ（2 ファイルで +48 −12）', () => {
    const d = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp('wb-demo-') })!;
    const withDiff = d.tasks.filter((t) => t.demoDiff && t.lastDiff);
    expect(withDiff.length).toBeGreaterThan(0);
    let sawTwo = false;
    for (const t of withDiff) {
      const lines = Object.values(t.demoDiff!).flatMap((x) => x.split('\n'));
      expect(t.lastDiff!.linesAdded).toBe(lines.filter((l) => l.startsWith('+')).length);
      expect(t.lastDiff!.linesDeleted).toBe(lines.filter((l) => l.startsWith('-')).length);
      if (t.lastDiff!.files.length === 2) {
        sawTwo = true;
        expect([t.lastDiff!.linesAdded, t.lastDiff!.linesDeleted]).toEqual([48, 12]);
      }
    }
    expect(sawTwo).toBe(true);
  });
});
