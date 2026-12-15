// T1: 検証をコードの状態に結びつける（作業ツリーのハッシュ・fresh/stale/none・Merge の扱い）
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { Agents } from '../src/server/agents';
import { DEFAULT_TASK_KINDS, type TaskConfig } from '../src/server/taskConfig';
import { TaskManager } from '../src/server/taskManager';
import { TaskStore } from '../src/server/taskStore';
import { Workspaces } from '../src/server/workspaces';
import { worktreeState } from '../src/server/worktreeHash';
import { verifyFreshness, type VerifyResult } from '../src/shared/task';
import { completeTask, unverifiedReason } from '../src/web/taskViewState';

const sh = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });
function repoWith() {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wb-vf-')));
  sh(repo, 'init', '-q', '-b', 'main');
  sh(repo, 'config', 'user.name', 't');
  sh(repo, 'config', 'user.email', 't@t');
  writeFileSync(join(repo, '.gitignore'), 'ignored.log\n');
  writeFileSync(join(repo, 'a.txt'), 'base\n');
  sh(repo, 'add', '.');
  sh(repo, 'commit', '-q', '-m', 'init');
  return repo;
}

describe('作業ツリーのハッシュ', () => {
  test('未追跡ファイルを含み、ユーザーの index を変えない', async () => {
    const repo = repoWith();
    writeFileSync(join(repo, 'a.txt'), 'edited\n');
    const before = await worktreeState(repo);
    writeFileSync(join(repo, 'new.txt'), 'new\n');
    const after = await worktreeState(repo);
    expect(after.treeHash).not.toBe(before.treeHash);
    expect(after.head).toBe(before.head);
    expect(sh(repo, 'status', '--porcelain')).toBe(' M a.txt\n?? new.txt\n');
    expect(sh(repo, 'diff', '--cached', '--name-only')).toBe('');
  });

  test('ファイルを変更するとハッシュが変わり、.gitignore 対象では変わらない', async () => {
    const repo = repoWith();
    const h0 = (await worktreeState(repo)).treeHash;
    expect((await worktreeState(repo)).treeHash).toBe(h0);
    writeFileSync(join(repo, 'ignored.log'), 'x\n');
    expect((await worktreeState(repo)).treeHash).toBe(h0);
    writeFileSync(join(repo, 'a.txt'), 'changed\n');
    const h1 = (await worktreeState(repo)).treeHash;
    expect(h1).not.toBe(h0);
    mkdirSync(join(repo, 'd'));
    writeFileSync(join(repo, 'd', 'b.txt'), 'b\n');
    expect((await worktreeState(repo)).treeHash).not.toBe(h1);
  });
});

describe('fresh / stale / none', () => {
  const rec = (extra: Partial<VerifyResult> = {}): VerifyResult => ({ ok: true, output: '', at: 'x', verifiedHead: 'H', verifiedTreeHash: 'T', ...extra });
  test('一致なら fresh、違えば stale、記録の無い既存の合格は stale、未実行は none', () => {
    expect(verifyFreshness(rec(), { head: 'H', treeHash: 'T' })).toBe('fresh');
    expect(verifyFreshness(rec(), { head: 'H', treeHash: 'T2' })).toBe('stale');
    expect(verifyFreshness(rec(), { head: 'H2', treeHash: 'T' })).toBe('stale');
    expect(verifyFreshness(rec({ verifiedHead: undefined, verifiedTreeHash: undefined }), { head: 'H', treeHash: 'T' })).toBe('stale');
    expect(verifyFreshness(undefined, { head: 'H', treeHash: 'T' })).toBe('none');
  });
});

function setup() {
  const repo = repoWith();
  const cfg: TaskConfig = { models: [], taskKinds: DEFAULT_TASK_KINDS, maxConcurrentTasks: 4, verifyCommands: ['true'], allowCustomModel: true, stats: { minCount: 3, minCompletionRate: 0.8, minPassRate: 0.8 }, warnings: [] };
  const store = new TaskStore(repo, realpathSync(mkdtempSync(join(tmpdir(), 'wb-vfc-'))));
  const ws = new Workspaces(repo);
  const agents = new Agents(60_000);
  const fake = { id: 'claude', label: 'fake', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate', installed: true } as never;
  const tm = new TaskManager({ repo, workspaces: ws, agents, store, kinds: () => [fake] as never, config: () => cfg });
  return { store, ws, tm, agents };
}

describe('検証記録と Merge', () => {
  test('検証記録に verifiedHead と verifiedTreeHash が保存され、コードが変わると stale になる', async () => {
    const { tm, ws, store, agents } = setup();
    const t = await tm.create({ title: 'T', prompt: 'P', kind: '調査', agentKind: 'claude', model: 'sonnet', baseBranch: 'main', verifyCommand: 'true' });
    try {
      const r = await tm.verify(t.id);
      const w = await ws.get(t.workspaceId);
      const cur = await worktreeState(w.path);
      expect(r.verifiedHead).toBe(cur.head);
      expect(r.verifiedTreeHash).toBe(cur.treeHash);
      expect(store.get(t.id)?.verifyResult?.verifiedTreeHash).toBe(cur.treeHash);
      expect(await tm.freshnessOf(store.get(t.id)!)).toBe('fresh');
      writeFileSync(join(w.path, 'a.txt'), 'broken\n');
      expect(await tm.freshnessOf(store.get(t.id)!)).toBe('stale');
      // stale は未実行と同じ扱い: 了承なしの Merge は拒否される
      await expect(tm.complete(t.id)).rejects.toMatchObject({ status: 409 });
    } finally {
      await agents.stopAll();
    }
  });

  const base = { id: 't', workspaceId: 'w', verifyCommand: 'true' };
  const okResult = { ok: true, output: '', at: 'x', taskId: 't', workspaceId: 'w' };
  test('Merge 確認は stale のとき検証に触れ「検証を実行」を出す', async () => {
    const task = { ...base, verifyResult: okResult, verifyFreshness: 'stale' as const };
    expect(unverifiedReason(task)).toContain('古い');
    expect(unverifiedReason({ ...task, verifyFreshness: 'fresh' })).toBeNull();
    const confirm = vi.fn(async () => true);
    const api = { taskComplete: vi.fn() } as never;
    await completeTask(api, 't', confirm as never, task).catch(() => undefined);
    const calls = confirm.mock.calls as unknown as Array<[string, { extraLabel?: string }]>;
    expect(calls.some((c) => c[1]?.extraLabel === '検証を実行')).toBe(true);
  });
});
