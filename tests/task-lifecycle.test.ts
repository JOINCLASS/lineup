// T5: 検証・完了・やめる
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Agents } from '../src/server/agents';
import { spawnPty } from '../src/server/pty';
import { TaskManager } from '../src/server/taskManager';
import { DEFAULT_TASK_KINDS, type TaskConfig } from '../src/server/taskConfig';
import { TaskStore } from '../src/server/taskStore';
import { Workspaces } from '../src/server/workspaces';

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

const sh = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });
const made: Agents[] = [];
afterEach(async () => {
  while (made.length) await made.pop()!.stopAll();
});

const fake = () => ({ id: 'claude', label: 'fake', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate', installed: true }) as never;

function setup(verifyCommands: string[] = ['echo hello-verify', 'exit 3']) {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wb-tl-')));
  sh(repo, 'init', '-q', '-b', 'main');
  sh(repo, 'config', 'user.name', 't');
  sh(repo, 'config', 'user.email', 't@t');
  writeFileSync(join(repo, 'a.txt'), 'base\n');
  sh(repo, 'add', '.');
  sh(repo, 'commit', '-q', '-m', 'init');
  const agents = new Agents(60_000);
  made.push(agents);
  const cfg: TaskConfig = { models: [], taskKinds: DEFAULT_TASK_KINDS, maxConcurrentTasks: 4, verifyCommands, allowCustomModel: true, stats: { minCount: 3, minCompletionRate: 0.8, minPassRate: 0.8 }, warnings: [] };
  const store = new TaskStore(repo, realpathSync(mkdtempSync(join(tmpdir(), 'wb-tlc-'))));
  const ws = new Workspaces(repo);
  const tm = new TaskManager({ repo, workspaces: ws, agents, store, kinds: () => [fake()] as never, config: () => cfg });
  const mk = (verifyCommand?: string) =>
    tm.create({ title: 'T', prompt: 'P', kind: '調査', agentKind: 'claude', model: 'sonnet', baseBranch: 'main', ...(verifyCommand ? { verifyCommand } : {}) });
  return { repo, agents, store, ws, tm, mk };
}

describe('verify', () => {
  ptyTest('成功/失敗・出力末尾・時刻が保存される', async () => {
    const { tm, mk, store } = setup();
    const t = await mk('echo hello-verify');
    const r = await tm.verify(t.id);
    expect(r.ok).toBe(true);
    expect(r.output).toContain('hello-verify');
    expect(Number.isNaN(Date.parse(r.at))).toBe(false);
    expect(store.get(t.id)?.verifyResult).toEqual(r);
    const t2 = await mk('exit 3');
    const r2 = await tm.verify(t2.id);
    expect(r2.ok).toBe(false);
    expect(store.get(t2.id)?.verifyResult?.ok).toBe(false);
  });

  ptyTest('承認範囲外のコマンドは実行されない', async () => {
    const { tm, mk, store, ws } = setup();
    const t = await mk('echo hello-verify');
    const w = await ws.get(t.workspaceId);
    store.save({ ...t, verifyCommand: 'touch ' + join(w.path, 'pwned') });
    await expect(tm.verify(t.id)).rejects.toMatchObject({ status: 400 });
    expect(existsSync(join(w.path, 'pwned'))).toBe(false);
    const t3 = await mk();
    await expect(tm.verify(t3.id)).rejects.toMatchObject({ status: 400 });
  });
});

describe('complete', () => {
  ptyTest('commit され元ブランチに取り込まれ、状態が完了になる', async () => {
    const { tm, mk, store, ws, repo } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    writeFileSync(join(w.path, 'new.txt'), 'work\n');
    const done = await tm.complete(t.id);
    expect(done.status).toBe('completed');
    expect(done.finishedAt).toBeTruthy();
    expect(store.get(t.id)?.status).toBe('completed');
    expect(readFileSync(join(repo, 'new.txt'), 'utf8')).toBe('work\n');
    expect(sh(repo, 'log', '--oneline').trim().split('\n').length).toBeGreaterThan(1);
  });

  ptyTest('競合時は状態が変わらず原因が返る', async () => {
    const { tm, mk, store, ws, repo } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    writeFileSync(join(w.path, 'a.txt'), 'from-task\n');
    writeFileSync(join(repo, 'a.txt'), 'from-main\n');
    sh(repo, 'commit', '-q', '-am', 'main change');
    await expect(tm.complete(t.id)).rejects.toMatchObject({ status: 409, message: expect.stringContaining('a.txt') });
    expect(store.get(t.id)?.status).toBe('conflict');
    expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('from-main\n');
  });
});

describe('abort', () => {
  ptyTest('エージェントが止まり作業場とブランチが消える', async () => {
    const { tm, mk, store, ws, agents, repo } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    const aborted = await tm.abort(t.id);
    expect(aborted.status).toBe('discarded');
    expect(store.get(t.id)?.status).toBe('discarded');
    expect(agents.list(t.workspaceId)[0].status).toBe('exited');
    expect(existsSync(w.path)).toBe(false);
    expect(sh(repo, 'branch', '--list', w.branch).trim()).toBe('');
  });

  ptyTest('未コミットの変更があれば止めずに拒否する（安全検査）', async () => {
    const { tm, mk, ws, agents } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    writeFileSync(join(w.path, 'dirty.txt'), 'x');
    await expect(tm.abort(t.id)).rejects.toMatchObject({ status: 409 });
    expect(agents.list(t.workspaceId)[0].status).not.toBe('exited');
  });
});

describe('Discard の確認フラグ（T4）', () => {
  ptyTest('未コミット変更ありはフラグ無しで拒否される', async () => {
    const { tm, mk, ws, store } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    writeFileSync(join(w.path, 'dirty.txt'), 'x');
    await expect(tm.abort(t.id)).rejects.toMatchObject({ status: 409 });
    expect(store.get(t.id)?.status).toBe('active');
  });

  ptyTest('confirmDiscardDirty ありなら停止後に作業ツリーとブランチが破棄され、完了率に反映される', async () => {
    const { tm, mk, store, ws, agents, repo } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    writeFileSync(join(w.path, 'dirty.txt'), 'x');
    const r = await tm.abort(t.id, { confirmDiscardDirty: true });
    expect(r.status).toBe('discarded');
    expect(agents.list(t.workspaceId)[0].status).toBe('exited');
    expect(existsSync(w.path)).toBe(false);
    expect(sh(repo, 'branch', '--list', w.branch).trim()).toBe('');
    expect(store.get(t.id)?.metrics?.outcome).toBe('abandoned');
  });
});

describe('Merge の検証確認（T4）', () => {
  ptyTest('検証不合格は acknowledgeUnverified 無しで拒否される', async () => {
    const { tm, mk, store } = setup();
    const t = await mk('exit 3');
    await tm.verify(t.id);
    await expect(tm.complete(t.id)).rejects.toMatchObject({ status: 409 });
    expect(store.get(t.id)?.status).toBe('active');
    expect((await tm.complete(t.id, { acknowledgeUnverified: true })).status).toBe('completed');
  });

  ptyTest('検証未実行も拒否され、了承ありなら成功する', async () => {
    const { tm, mk } = setup();
    const t = await mk('echo hello-verify');
    await expect(tm.complete(t.id)).rejects.toMatchObject({ status: 409 });
    expect((await tm.complete(t.id, { acknowledgeUnverified: true })).status).toBe('completed');
  });

  ptyTest('合格していれば了承は不要で、前タスクの検証結果は後のタスクに現れない', async () => {
    const { tm, mk, store } = setup();
    const a = await mk('echo hello-verify');
    await tm.verify(a.id);
    const done = await tm.complete(a.id);
    expect(done.metrics?.verifyResult).toBe('passed');
    const b = await mk('echo hello-verify');
    expect(store.get(b.id)?.verifyResult).toBeUndefined();
    const doneB = await tm.complete(b.id, { acknowledgeUnverified: true });
    expect(doneB.metrics?.verifyResult).toBe('notRun');
  });

  ptyTest('taskId の無い既存の検証結果は未実行として扱われる', async () => {
    const { tm, mk, store } = setup();
    const t = await mk('echo hello-verify');
    store.save({ ...t, verifyResult: { ok: true, output: '', at: new Date().toISOString() } });
    await expect(tm.complete(t.id)).rejects.toMatchObject({ status: 409 });
    const done = await tm.complete(t.id, { acknowledgeUnverified: true });
    expect(done.metrics?.verifyResult).toBe('notRun');
  });
});

describe('Merge 後の後始末・競合・変更量（T3）', () => {
  ptyTest('成功後にプロセス・worktree・ブランチが残らず、変更量とファイル一覧が固定される', async () => {
    const { tm, mk, store, ws, agents, repo } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    writeFileSync(join(w.path, 'new.txt'), 'work\n');
    const done = await tm.complete(t.id);
    expect(agents.list(t.workspaceId)[0].status).toBe('exited');
    expect(existsSync(w.path)).toBe(false);
    expect(sh(repo, 'branch', '--list', w.branch).trim()).toBe('');
    expect(done.finalDiff).toMatchObject({ filesChanged: 1, files: ['new.txt'] });
    expect(store.get(t.id)?.finalDiff).toEqual(done.finalDiff);
    expect(done.cleanupLeftovers ?? []).toEqual([]);
  });

  ptyTest('競合時は worktree・ブランチ・プロセスが全て残り、解消手順が返り、解消後に再 Merge できる', async () => {
    const { tm, mk, store, ws, agents, repo } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    writeFileSync(join(w.path, 'a.txt'), 'from-task\n');
    writeFileSync(join(repo, 'a.txt'), 'from-main\n');
    sh(repo, 'commit', '-q', '-am', 'main change');
    const err = await tm.complete(t.id).catch((e) => e);
    expect(err.status).toBe(409);
    expect(err.extra.resolution).toEqual(expect.stringContaining('Workspace'));
    expect(err.extra.resolution).toEqual(expect.stringContaining('Discard'));
    expect(store.get(t.id)?.status).toBe('conflict');
    expect(existsSync(w.path)).toBe(true);
    expect(sh(repo, 'branch', '--list', w.branch).trim()).not.toBe('');
    expect(agents.list(t.workspaceId)[0].status).not.toBe('exited');
    const fixed = store.get(t.id)!.finalDiff;
    expect(fixed?.files).toEqual(['a.txt']);
    sh(w.path, 'merge', '-q', '--no-edit', 'main', '-X', 'ours');
    const done = await tm.complete(t.id);
    expect(done.status).toBe('completed');
    expect(done.finalDiff?.files).toEqual(fixed?.files);
  });

  ptyTest('Discard は discarded・時刻・最後の変更量を記録する', async () => {
    const { tm, mk, ws } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    writeFileSync(join(w.path, 'x.txt'), 'x\n');
    const r = await tm.abort(t.id, { confirmDiscardDirty: true });
    expect(r.status).toBe('discarded');
    expect(Number.isNaN(Date.parse(r.discardedAt!))).toBe(false);
    expect(r.lastDiff).toBeDefined();
  });

  ptyTest('Agent が commit 済み＋未 commit の変更でも finalDiff に両方入る', async () => {
    const { tm, mk, ws } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    writeFileSync(join(w.path, 'a.txt'), 'edited\n');
    sh(w.path, 'commit', '-q', '-am', 'agent commit');
    writeFileSync(join(w.path, 'fresh.txt'), 'u\n');
    const done = await tm.complete(t.id);
    expect(done.finalDiff?.files).toEqual(['a.txt', 'fresh.txt']);
  });

  ptyTest('Merge 直前に finalDiff が保存される（競合で失敗しても残る）', async () => {
    const { tm, mk, store, ws, repo } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    writeFileSync(join(w.path, 'a.txt'), 'from-task\n');
    writeFileSync(join(repo, 'a.txt'), 'from-main\n');
    sh(repo, 'commit', '-q', '-am', 'main change');
    await tm.complete(t.id).catch(() => undefined);
    expect(store.get(t.id)?.finalDiff?.files).toEqual(['a.txt']);
  });

  ptyTest('Discard でも finalDiff が保存される', async () => {
    const { tm, mk, store, ws } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    writeFileSync(join(w.path, 'x.txt'), 'x\n');
    const r = await tm.abort(t.id, { confirmDiscardDirty: true });
    expect(r.finalDiff?.files).toEqual(['x.txt']);
    expect(store.get(t.id)?.finalDiff?.files).toEqual(['x.txt']);
  });

  ptyTest('変更0件の Merge は変更なし完了として記録される', async () => {
    const { tm, mk } = setup();
    const t = await mk();
    const done = await tm.complete(t.id);
    expect(done.status).toBe('completed');
    expect(done.noChanges).toBe(true);
    expect(done.finalDiff?.filesChanged).toBe(0);
  });

  ptyTest('後始末が途中で失敗しても残存物が列挙される', async () => {
    const s = setup();
    const tm = new TaskManager({
      repo: s.repo, workspaces: s.ws, agents: s.agents, store: s.store, kinds: () => [fake()] as never,
      config: () => ({ models: [], taskKinds: DEFAULT_TASK_KINDS, maxConcurrentTasks: 4, verifyCommands: [], allowCustomModel: true, stats: { minCount: 3, minCompletionRate: 0.8, minPassRate: 0.8 }, warnings: [] }),
      killWorkspace: async () => {
        throw new Error('kill failed');
      },
    });
    const t = await tm.create({ title: 'T', prompt: 'P', kind: '調査', agentKind: 'claude', model: 'sonnet', baseBranch: 'main' });
    const w = await s.ws.get(t.workspaceId);
    writeFileSync(join(w.path, 'n.txt'), 'n\n');
    const done = await tm.complete(t.id);
    expect(done.status).toBe('completed');
    expect(done.cleanupLeftovers).toEqual(expect.arrayContaining([expect.stringContaining('agent')]));
  });
});

describe('競合の修復導線', () => {
  const conflictTask = async (verifyCommand?: string) => {
    const env = setup();
    const t = await env.mk(verifyCommand);
    const w = await env.ws.get(t.workspaceId);
    writeFileSync(join(w.path, 'a.txt'), 'from-task\n');
    writeFileSync(join(env.repo, 'a.txt'), 'from-main\n');
    sh(env.repo, 'commit', '-q', '-am', 'main change');
    await expect(env.tm.complete(t.id, { acknowledgeUnverified: true })).rejects.toMatchObject({ status: 409 });
    return { ...env, t, w };
  };

  ptyTest('merge 試行 API が競合状態にして競合ファイル名を返す', async () => {
    const { tm, t, w, store } = await conflictTask();
    const r = await tm.prepareConflictFix(t.id);
    expect(r.files).toEqual(['a.txt']);
    expect(sh(w.path, 'diff', '--name-only', '--diff-filter=U').trim()).toBe('a.txt');
    expect(readFileSync(join(w.path, 'a.txt'), 'utf8')).toContain('<<<<<<<');
    expect(store.get(t.id)?.conflictFiles).toEqual(['a.txt']);
  });

  ptyTest('指示文に競合ファイル名・Base branch・検証コマンドが含まれる', async () => {
    const { tm, t } = await conflictTask('echo hello-verify');
    const r = await tm.prepareConflictFix(t.id);
    expect(r.instruction).toContain('a.txt');
    expect(r.instruction).toContain('main');
    expect(r.instruction).toContain('echo hello-verify');
  });

  ptyTest('指示は自動 Yes を送らない既存経路（send → agents.input）で渡される', async () => {
    const { tm, t, agents } = await conflictTask('echo hello-verify');
    const input = vi.spyOn(agents, 'input');
    const r = await tm.fixConflictByAgent(t.id);
    expect(input).toHaveBeenCalledTimes(1);
    const sent = input.mock.calls[0][1] as string;
    expect(sent).toBe(r.instruction + '\r');
    expect(sent).not.toMatch(/^(y|yes)\r?$/i);
  });

  ptyTest('Base 取り込み失敗時はエラーにし指示を送らない', async () => {
    const { tm, t, agents, store } = await conflictTask();
    store.update(t.id, (x) => ({ ...x, baseBranch: 'no-such-branch' }));
    const input = vi.spyOn(agents, 'input');
    await expect(tm.fixConflictByAgent(t.id)).rejects.toMatchObject({ status: 409, message: expect.stringContaining('Base') });
    expect(input).not.toHaveBeenCalled();
  });

  ptyTest('競合でないタスクには使えない', async () => {
    const { tm, mk } = setup();
    const t = await mk();
    await expect(tm.prepareConflictFix(t.id)).rejects.toMatchObject({ status: 409 });
  });
});
