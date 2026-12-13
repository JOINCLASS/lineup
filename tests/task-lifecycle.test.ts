// T5: 検証・完了・やめる
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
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
    expect(store.get(t.id)?.status).toBe('active');
    expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('from-main\n');
  });
});

describe('abort', () => {
  ptyTest('エージェントが止まり作業場とブランチが消える', async () => {
    const { tm, mk, store, ws, agents, repo } = setup();
    const t = await mk();
    const w = await ws.get(t.workspaceId);
    const aborted = await tm.abort(t.id);
    expect(aborted.status).toBe('aborted');
    expect(store.get(t.id)?.status).toBe('aborted');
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
