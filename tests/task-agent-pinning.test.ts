// T1: タスクの Agent・状態・追加の指示は、タスクが起動したセッションで決める（Workspace の最後の Agent に引きずられない）
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { Agents } from '../src/server/agents';
import { spawnPty } from '../src/server/pty';
import { TaskManager, taskSession } from '../src/server/taskManager';
import { TaskStore } from '../src/server/taskStore';
import { Workspaces } from '../src/server/workspaces';
import { DEFAULT_TASK_KINDS, type TaskConfig } from '../src/server/taskConfig';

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

const kind = (id: string) => ({ id, label: id, command: 'sh', args: ['-c', 'echo START-' + id + '; cat', 'sh'], promptMode: 'immediate', installed: true }) as never;

function setup() {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wb-pin-')));
  sh(repo, 'init', '-q', '-b', 'main');
  sh(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'init');
  const agents = new Agents(60_000);
  made.push(agents);
  const cfg: TaskConfig = { models: [], taskKinds: DEFAULT_TASK_KINDS, maxConcurrentTasks: 2, verifyCommands: [], allowCustomModel: true, stats: { minCount: 3, minCompletionRate: 0.8, minPassRate: 0.8 }, warnings: [] };
  const store = new TaskStore(repo, realpathSync(mkdtempSync(join(tmpdir(), 'wb-pinc-'))));
  const kinds = [kind('claude'), kind('codex')];
  const tm = new TaskManager({ repo, workspaces: new Workspaces(repo), agents, store, kinds: () => kinds, config: () => cfg });
  return { agents, store, tm, kinds };
}
const input = { title: 'T', prompt: 'P', kind: '調査', agentKind: 'claude', model: 'sonnet', baseBranch: 'main' };

describe('タスクの Agent をタスクのセッションに固定する', () => {
  ptyTest('Codex を後から起動しても、追加の指示は Claude に届き、回数は 1 になる', async () => {
    const { agents, tm, store, kinds } = setup();
    const t = await tm.create(input);
    const [claude] = agents.list(t.workspaceId);
    const codex = agents.start(kinds[1], t.workspaceId, '/tmp', 'x', 'b');
    await agents.waitPattern(claude.id, /START-claude/, 5000);
    await agents.waitPattern(codex.id, /START-codex/, 5000);
    await tm.send(t.id, 'MORE-INFO');
    expect((await agents.waitPattern(claude.id, /MORE-INFO/, 5000)).timedOut).toBe(false);
    expect(agents.output(codex.id, 4000, true)).not.toContain('MORE-INFO');
    expect(store.get(t.id)?.extraPrompts).toBe(1);
  });

  ptyTest('Claude が止まっているなら、動いている Codex があっても送れない', async () => {
    const { agents, tm, kinds } = setup();
    const t = await tm.create(input);
    const [claude] = agents.list(t.workspaceId);
    agents.start(kinds[1], t.workspaceId, '/tmp', 'x', 'b');
    agents.stop(claude.id);
    await agents.wait(claude.id, 'exited', 5000);
    await expect(tm.send(t.id, 'M')).rejects.toMatchObject({ status: 409 });
  });

  ptyTest('同時実行の数は Claude のセッションの状態で決まる', async () => {
    const { agents, tm, kinds } = setup();
    const t = await tm.create(input);
    const [claude] = agents.list(t.workspaceId);
    agents.stop(claude.id);
    await agents.wait(claude.id, 'exited', 5000);
    agents.start(kinds[1], t.workspaceId, '/tmp', 'x', 'b');
    expect(tm.activeCount()).toBe(0);
  });

  ptyTest('別 Agent の終了はタスクの停止状態にしない', async () => {
    const { agents, tm, store, kinds } = setup();
    const t = await tm.create(input);
    const codex = agents.start(kinds[1], t.workspaceId, '/tmp', 'x', 'b');
    tm.recordAgentState(t.workspaceId, 'exited', { exitCode: 1, lastOutput: 'boom' }, codex.id);
    expect(store.get(t.id)?.stateHistory?.at(-1)?.state).toBe('working');
    expect(store.get(t.id)?.exitCode).toBeUndefined();
  });

  test('taskSession: 起動記録の無い過去のタスクでもエラーにならず、種別が合う最新を選ぶ', () => {
    const s = (id: string, kindId: string) => ({ id, kindId });
    const list = [s('a', 'claude'), s('b', 'codex')];
    expect(taskSession(list, { agentKind: 'claude' })?.id).toBe('a');
    expect(taskSession(list, { agentKind: 'claude', agentSessionId: 'zzz' })?.id).toBe('a');
    expect(taskSession(list, { agentKind: 'gemini' })).toBeUndefined();
    expect(taskSession([], { agentKind: 'claude' })).toBeUndefined();
  });
});
