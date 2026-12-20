// T4: タスク作成・同時実行上限・追加指示
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Agents } from '../src/server/agents';
import { spawnPty } from '../src/server/pty';
import { TaskError, TaskManager } from '../src/server/taskManager';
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

// 擬似エージェント: 引数を表示して cat で待つ（種別 id は claude なので --model <m> が付く）
const fake = (over: Record<string, unknown> = {}) =>
  ({ id: 'claude', label: 'fake', command: 'sh', args: ['-c', 'echo ARGS:"$@"; cat', 'sh'], promptMode: 'immediate', installed: true, ...over }) as never;

function setup(max = 2, kinds: unknown[] = [fake()]) {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wb-tm-')));
  sh(repo, 'init', '-q', '-b', 'main');
  sh(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'init');
  const agents = new Agents(60_000);
  made.push(agents);
  const cfg: TaskConfig = { models: [], taskKinds: DEFAULT_TASK_KINDS, maxConcurrentTasks: max, verifyCommands: [], allowCustomModel: true, stats: { minCount: 3, minCompletionRate: 0.8, minPassRate: 0.8 }, warnings: [] };
  const store = new TaskStore(repo, realpathSync(mkdtempSync(join(tmpdir(), 'wb-tmc-'))));
  const ws = new Workspaces(repo);
  const tm = new TaskManager({ repo, workspaces: ws, agents, store, kinds: () => kinds as never, config: () => cfg });
  return { repo, agents, store, ws, tm };
}
const input = (o: Record<string, unknown> = {}) => ({ title: 'T', prompt: 'PROMPT-X', kind: '調査', agentKind: 'claude', model: 'sonnet', baseBranch: 'main', ...o });

describe('作成時刻の前倒し', () => {
  ptyTest('createdAt はエージェント起動より前に確定する', async () => {
    const { tm, agents } = setup();
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const T0 = Date.parse('2026-01-01T00:00:00Z');
      vi.setSystemTime(T0);
      const real = agents.start.bind(agents);
      let startedAt = 0;
      vi.spyOn(agents, 'start').mockImplementation((...a: Parameters<typeof real>) => {
        vi.setSystemTime(T0 + 50);
        startedAt = Date.now();
        return real(...a);
      });
      const t = await tm.create(input());
      expect(startedAt).toBe(T0 + 50);
      expect(Date.parse(t.createdAt)).toBeLessThan(startedAt);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('TaskManager.create', () => {
  ptyTest('作業場が作られ、指定モデルでエージェントが起動し、指示が渡される', async () => {
    const { tm, agents, ws, store } = setup();
    const t = await tm.create(input());
    expect((await ws.list()).some((w) => w.id === t.workspaceId)).toBe(true);
    expect(store.get(t.id)?.status).toBe('active');
    const [s] = agents.list(t.workspaceId);
    const r = await agents.waitPattern(s.id, /PROMPT-X/, 5000);
    expect(r.timedOut).toBe(false);
    expect(agents.output(s.id, 4000, true)).toContain('--model sonnet');
  });

  ptyTest('上限 2 のとき 3 つ目は理由つきで拒否される', async () => {
    const { tm } = setup(2);
    await tm.create(input());
    await tm.create(input());
    await expect(tm.create(input())).rejects.toMatchObject({ status: 409, message: expect.stringContaining('上限') });
  });

  ptyTest('並行して作成しても上限を超えない', async () => {
    const { tm, store } = setup(2);
    const rs = await Promise.allSettled([1, 2, 3, 4, 5].map(() => tm.create(input())));
    expect(rs.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
    expect(store.list()).toHaveLength(2);
  });

  ptyTest('完了・やめる・止まったは上限に数えない', async () => {
    const { tm, store, agents } = setup(2);
    const a = await tm.create(input());
    const b = await tm.create(input());
    store.save({ ...a, status: 'completed' });
    store.save({ ...b, status: 'aborted' });
    await tm.create(input());
    const d = await tm.create(input());
    expect(tm.activeCount()).toBe(2);
    const [s] = agents.list(d.workspaceId);
    agents.stop(s.id);
    await agents.wait(s.id, 'exited', 5000);
    expect(tm.activeCount()).toBe(1);
    await tm.create(input());
  });

  test('未導入の種別での作成は拒否される', async () => {
    const { tm, store } = setup(2, [fake({ installed: false, command: 'nope' })]);
    await expect(tm.create(input())).rejects.toBeInstanceOf(TaskError);
    expect(store.list()).toHaveLength(0);
    expect(tm.isInstalled('claude')).toBe(false);
    await expect(tm.create(input({ agentKind: 'unknown' }))).rejects.toBeInstanceOf(TaskError);
  });

  test('不正なモデル名は拒否される', async () => {
    const { tm } = setup();
    await expect(tm.create(input({ model: '--x; rm' }))).rejects.toBeInstanceOf(TaskError);
  });
});

describe('TaskManager.send', () => {
  ptyTest('追加の指示が既存の指示渡し（agents.input）でエージェントに届く', async () => {
    const { tm, agents } = setup();
    const t = await tm.create(input());
    const [s] = agents.list(t.workspaceId);
    await tm.send(t.id, 'MORE-INFO');
    const r = await agents.waitPattern(s.id, /MORE-INFO/, 5000);
    expect(r.timedOut).toBe(false);
  });
});

describe('TaskManager 独自 Agent', () => {
  ptyTest('独自 Agent はモデルあり・なしで作成できる', async () => {
    const { tm } = setup(4, [fake({ id: 'mine' })]);
    await tm.create(input({ agentKind: 'mine', model: 'x1' }));
    await tm.create(input({ agentKind: 'mine', model: '' }));
  });
  test('ollama で model 空は TaskError(400)', async () => {
    const { tm } = setup(4, [fake({ id: 'ollama' })]);
    await expect(tm.create(input({ agentKind: 'ollama', model: '' }))).rejects.toMatchObject({ status: 400 });
  });
});

describe('状態履歴の記録（第5版E3 T2）', () => {
  const seed = (store: TaskStore, over: Record<string, unknown> = {}) => {
    store.save({ id: 'x1', title: 'T', prompt: 'p', kind: '調査', agentKind: 'claude', model: '', baseBranch: 'main', workspaceId: 'w1', status: 'active', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', ...over } as never);
  };
  test('状態が変わるたび stateHistory に状態と時刻が追加される', () => {
    const { tm, store } = setup();
    seed(store, { stateHistory: [{ state: 'working', at: '2026-01-01T00:00:00.000Z' }] });
    tm.recordAgentState('w1', 'needs-attention');
    tm.recordAgentState('w1', 'needs-attention'); // 同じ状態は重ねない
    tm.recordAgentState('w1', 'running');
    const h = store.get('x1')!.stateHistory!;
    expect(h.map((x) => x.state)).toEqual(['working', 'attention', 'working']);
    expect(h.every((x) => Number.isFinite(Date.parse(x.at)))).toBe(true);
  });
  test('r10-#7: 終了コードは再起動で消え、再終了で古い値が残らない', () => {
    const { tm, store } = setup();
    seed(store, { stateHistory: [{ state: 'working', at: '2026-01-01T00:00:00.000Z' }] });
    tm.recordAgentState('w1', 'exited', { exitCode: 2, lastOutput: 'boom\n' });
    expect(store.get('x1')).toMatchObject({ exitCode: 2, lastOutput: ['boom'] });
    tm.recordAgentState('w1', 'running');
    expect(store.get('x1')!.exitCode).toBeUndefined();
    expect(store.get('x1')!.lastOutput).toBeUndefined();
    tm.recordAgentState('w1', 'exited', { exitCode: null, lastOutput: '' });
    expect(store.get('x1')!.exitCode).toBeUndefined();
    expect(store.get('x1')!.lastOutput).toEqual([]);
  });
  test('stateHistory 無しの既存タスクでも壊れない', () => {
    const { tm, store } = setup();
    seed(store);
    expect(() => tm.recordAgentState('w1', 'idle')).not.toThrow();
    expect(store.get('x1')!.stateHistory!.map((x) => x.state)).toEqual(['waiting']);
  });
  test('第5版Q Q1: 競合中（Agent に直させる間）の working・waiting も記録し、作業時間に入る', () => {
    const { tm, store } = setup();
    seed(store, { status: 'conflict', stateHistory: [{ state: 'conflict', at: '2026-01-01T00:00:00.000Z' }] });
    tm.recordAgentState('w1', 'running');
    tm.recordAgentState('w1', 'idle');
    expect(store.get('x1')!.stateHistory!.map((x) => x.state)).toEqual(['conflict', 'working', 'waiting']);
  });
  test('終了済みタスクと無関係な Workspace は記録しない', () => {
    const { tm, store } = setup();
    seed(store, { status: 'completed' });
    tm.recordAgentState('w1', 'idle');
    tm.recordAgentState('zzz', 'idle');
    expect(store.get('x1')!.stateHistory).toBeUndefined();
  });
});
