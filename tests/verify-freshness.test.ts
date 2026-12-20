// T1: 検証をコードの状態に結びつける（作業ツリーのハッシュ・fresh/stale/none・Merge の扱い）
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createMcp, mcpToolRequests } from '../src/mcp/server';
import { defineRoutes } from '../src/server/routes';
import { buildApp } from '../src/server/app';
import { HomeView } from '../src/web/components/Home';
import { TaskViewView } from '../src/web/components/TaskView';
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

function setup(verifyCommands: string[] = ['true']) {
  const repo = repoWith();
  const cfg: TaskConfig = { models: [], taskKinds: DEFAULT_TASK_KINDS, maxConcurrentTasks: 4, verifyCommands, allowCustomModel: true, stats: { minCount: 3, minCompletionRate: 0.8, minPassRate: 0.8 }, warnings: [] };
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

describe('検証中に作業ツリーが変わる', () => {
  test('検証の途中で未追跡ファイルが増えると結果は stale になり Merge できない', async () => {
    // 検証コマンド自身が実行中にファイルを足す（検証中にコードが変わった状況）
    const { tm, ws, store, agents } = setup(['echo changed > during.txt']);
    const t = await tm.create({ title: 'T', prompt: 'P', kind: '調査', agentKind: 'claude', model: 'sonnet', baseBranch: 'main', verifyCommand: 'echo changed > during.txt' });
    try {
      const w = await ws.get(t.workspaceId);
      await tm.verify(t.id);
      const saved = store.get(t.id)!;
      expect(saved.verifyResult?.ok).toBe(true);
      expect(await tm.freshnessOf(saved)).toBe('stale');
      await expect(tm.complete(t.id)).rejects.toMatchObject({ status: 409 });
      expect(sh(w.path, 'log', '--oneline', 'main').trim().split('\n')).toHaveLength(1);
    } finally {
      await agents.stopAll();
    }
  });
});

describe('r10-#9: 検証は古い結果に stale を返す', () => {
  const mkTask = (tm: TaskManager, cmd: string) => tm.create({ title: 'T', prompt: 'P', kind: '調査', agentKind: 'claude', model: 'sonnet', baseBranch: 'main', verifyCommand: cmd });
  test('検証中にコードが変わると stale:true、変わらなければ stale:false（ok は結果のまま）', async () => {
    const a = setup(['echo changed > during.txt']);
    const b = setup(['true']);
    try {
      const t1 = await mkTask(a.tm, 'echo changed > during.txt');
      const t2 = await mkTask(b.tm, 'true');
      const r1 = await a.tm.verifyWithFreshness(t1.id);
      expect(r1.ok).toBe(true);
      expect(r1.stale).toBe(true);
      const r2 = await b.tm.verifyWithFreshness(t2.id);
      expect(r2.ok).toBe(true);
      expect(r2.stale).toBe(false);
    } finally {
      await a.agents.stopAll();
      await b.agents.stopAll();
    }
  }, 30_000);

  test('検証ルートの記述に stale があり、MCP の task_verify は同じルートを呼ぶ', () => {
    const d = defineRoutes().find((x) => x.method === 'POST' && x.path === '/api/tasks/:id/verify')!;
    expect(JSON.stringify(d)).toContain('stale');
    const r = mcpToolRequests().find((x) => x.tool === 'task_verify')!;
    expect(r.path.replace(/~/g, ':id')).toBe('/api/tasks/:id/verify');
  });

  test('画面は stale の検証結果を未検証として扱う', () => {
    const reason = unverifiedReason({ id: 't', workspaceId: 'w', verifyCommand: 'true', verifyResult: { ok: true, output: '', at: 'x', taskId: 't', workspaceId: 'w' }, verifyFreshness: 'stale' });
    expect(reason).toContain('古い');
  });
});

describe('作業中タスクの Merge 拒否（API と MCP）', () => {
  test('タスク API と MCP の task_complete は Agent が作業中なら 409 で拒否し、状態を変えない', async () => {
    const repo = repoWith();
    writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ agents: [{ id: 'claude', label: 'Fake', command: 'sh', args: ['-c', 'exec cat'], promptMode: 'immediate' }], allowCustomModel: true }));
    sh(repo, 'add', '.');
    sh(repo, 'commit', '-q', '-m', 'cfg');
    const token = 'tok-vf';
    const app = await buildApp({ repo, token, taskStoreDir: realpathSync(mkdtempSync(join(tmpdir(), 'wb-vfs-'))) });
    await app.listen({ port: 0, host: '127.0.0.1' });
    try {
      const port = (app.server.address() as AddressInfo).port;
      const mcp = createMcp({ baseUrl: `http://127.0.0.1:${port}`, token });
      const tool = async (name: string, args: Record<string, unknown>) => {
        const res = (await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })) as { result: { isError?: boolean; content: Array<{ text: string }> } };
        return { isError: !!res.result.isError, text: res.result.content[0].text };
      };
      const h = { authorization: `Bearer ${token}`, 'x-workbench': '1', host: `127.0.0.1:${port}` };
      const t = (await app.inject({ method: 'POST', url: '/api/tasks', headers: h, payload: { title: 'T', prompt: 'p', kind: '調査', agentKind: 'claude', model: 'm1', baseBranch: 'main' } })).json();
      const viaApi = await app.inject({ method: 'POST', url: `/api/tasks/${t.id}/complete`, headers: h, payload: { acknowledgeUnverified: true } });
      expect(viaApi.statusCode).toBe(409);
      expect(viaApi.json().error).toContain('作業中');
      const viaMcp = await tool('task_complete', { taskId: t.id, acknowledgeUnverified: true });
      expect(viaMcp.isError).toBe(true);
      expect(viaMcp.text).toContain('作業中');
      expect((await app.inject({ method: 'GET', url: `/api/tasks/${t.id}`, headers: h })).json().status).toBe('active');
    } finally {
      await app.close();
    }
  });
});

describe('古い検証の表示（3 箇所）', () => {
  const task = (o: Record<string, unknown> = {}) => ({
    id: 't1', title: 'T', prompt: 'p', kind: '調査', agentKind: 'claude', model: 'sonnet', baseBranch: 'main', workspaceId: 'w1', verifyCommand: 'npm test',
    status: 'active', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', state: 'working',
    verifyResult: { ok: true, output: 'pass', at: '2026-01-01T00:05:00Z', taskId: 't1', workspaceId: 'w1' }, ...o,
  }) as never;
  const detail = (t: never) => renderToStaticMarkup(createElement(TaskViewView, {
    task: t, changes: [], selected: null, message: '', busy: false, error: '', terminal: null, viewer: null, now: Date.parse('2026-01-01T00:18:00Z'),
    onSelect: () => {}, onMessage: () => {}, onSend: () => {}, onVerify: () => {}, onComplete: () => {}, onAbort: () => {}, onRename: () => {}, onFixByAgent: () => {}, onFocusTerminal: () => {},
  } as never));
  const list = (t: never) => renderToStaticMarkup(createElement(HomeView, { tasks: [t], now: Date.parse('2026-01-01T00:10:00Z'), agentLabel: (k: string) => k, composer: null } as never));

  test('作業中の検証欄・完了後の一覧・/tasks/:id がどれも「古い（再実行が必要）」を出し、合格とは出さない', () => {
    expect(detail(task({ verifyFreshness: 'stale' }))).toContain('古い（再実行が必要）');
    expect(detail(task({ verifyFreshness: 'stale', status: 'completed', state: 'done' }))).toContain('古い（再実行が必要）');
    const row = list(task({ verifyFreshness: 'stale', status: 'completed', state: 'done' }));
    // 一覧の列は「古い」だけ。詳しい文は title に置く（第5版Q4 T2）
    expect(row).toContain('>古い</span>');
    expect(row).toContain('再実行が必要です');
    expect(row).not.toContain('>合格<');
    expect(detail(task({ verifyFreshness: 'fresh' }))).not.toContain('古い（再実行が必要）');
    expect(detail(task({ verifyFreshness: 'fresh' }))).toContain('合格');
  });
});
