// T6: タスクの HTTP API（作成・一覧・詳細・追加の指示・検証・完了・やめる）
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { spawnPty } from '../src/server/pty';
import { withDefaults } from './helpers';

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

function makeRepo(): string {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-apit-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hello\n');
  writeFileSync(
    join(repo, 'workbench.config.json'),
    JSON.stringify({
      agents: [{ id: 'claude', label: 'Fake', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate' }],
      allowCustomModel: true,
      verifyCommands: ['true'],
    }),
  );
  git('add', '.');
  git('commit', '-m', 'init');
  return repo;
}

async function startCustom() {
  return start(undefined, true);
}

async function start(token?: string, custom = false) {
  const repo = makeRepo();
  if (custom) {
    writeFileSync(
      join(repo, 'workbench.config.json'),
      JSON.stringify({
        agents: [{ id: 'mine', label: 'Mine', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate' }],
        allowCustomModel: true,
        maxConcurrentTasks: 4,
        verifyCommands: ['true'],
      }),
    );
  }
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-apit-store-')));
  const app = withDefaults(await buildApp({ repo, token, taskStoreDir: dir }));
  cleanups.push(() => app.close());
  const auth: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {};
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown, headers: Record<string, string> = {}) =>
    app.inject({ method, url, payload: payload as never, headers: { ...auth, ...headers } });
  return { app, repo, call };
}
const body = (o: Record<string, unknown> = {}) => ({ title: 'T', prompt: 'do it', kind: '調査', agentKind: 'claude', model: 'm1', baseBranch: 'main', verifyCommand: 'true', ...o });

describe('タスク API', () => {
  ptyTest('POST /api/tasks で作成でき、詳細・一覧で見える', async () => {
    const { call } = await start();
    const r = await call('POST', '/api/tasks', body());
    expect(r.statusCode).toBe(200);
    const t = r.json();
    expect(t.title).toBe('T');
    expect(t.workspaceId).toBeTruthy();
    const d = (await call('GET', `/api/tasks/${t.id}`)).json();
    expect(d.id).toBe(t.id);
    expect(['working', 'waiting', 'attention']).toContain(d.state);
    const l = (await call('GET', '/api/tasks')).json();
    expect(l.map((x: { id: string }) => x.id)).toEqual([t.id]);
  });

  ptyTest('タスク応答に attentionReason・作業時間の終端時刻が含まれる', async () => {
    const { call } = await start();
    const t = (await call('POST', '/api/tasks', body())).json();
    const d = (await call('GET', `/api/tasks/${t.id}`)).json();
    expect(d).toHaveProperty('attentionReason');
    expect(d.workEndedAt).toBeNull();
    const done = (await call('POST', `/api/tasks/${t.id}/abort`)).json();
    expect(done.workEndedAt).toBe(done.finishedAt);
  });

  ptyTest('競合時は 409 で状態が conflict になり応答に解消手順が含まれ、Discard で discarded になる', async () => {
    const { call, repo } = await start();
    const t = (await call('POST', '/api/tasks', body({ verifyCommand: undefined }))).json();
    const w = (await call('GET', '/api/workspaces')).json().find((x: { id: string }) => x.id === t.workspaceId);
    writeFileSync(join(w.path, 'README.md'), 'from-task\n');
    writeFileSync(join(repo, 'README.md'), 'from-main\n');
    execFileSync('git', ['commit', '-am', 'm'], { cwd: repo, stdio: 'ignore' });
    const c = await call('POST', `/api/tasks/${t.id}/complete`);
    expect(c.statusCode).toBe(409);
    expect(c.json().status).toBe('conflict');
    expect(c.json().resolution).toContain('Workspace');
    expect(c.json().resolution).toContain('Discard');
    expect((await call('GET', `/api/tasks/${t.id}`)).json().status).toBe('conflict');
    const d = (await call('POST', `/api/tasks/${t.id}/abort`, { confirmDiscardDirty: true })).json();
    expect(d.status).toBe('discarded');
    expect(d.discardedAt).toBeTruthy();
  });

  ptyTest('GET /api/tasks は FR-4 の並び順（止まったより作業中などが先）で返る', async () => {
    const { call } = await start();
    const a = (await call('POST', '/api/tasks', body({ title: 'A' }))).json();
    const b = (await call('POST', '/api/tasks', body({ title: 'B' }))).json();
    expect((await call('POST', `/api/tasks/${b.id}/abort`)).statusCode).toBe(200);
    expect((await call('POST', `/api/tasks/${a.id}/message`, { message: 'more' })).statusCode).toBe(200);
    const l = (await call('GET', '/api/tasks')).json() as Array<{ id: string; state: string }>;
    expect(l).toHaveLength(2);
    expect(l[0].id).toBe(a.id);
    expect(l[1].id).toBe(b.id);
    expect(l[1].state).toBe('stopped');
  });

  ptyTest('verify と complete が動く', async () => {
    const { call } = await start();
    const t = (await call('POST', '/api/tasks', body())).json();
    const v = (await call('POST', `/api/tasks/${t.id}/verify`)).json();
    expect(v.ok).toBe(true);
    const c = await call('POST', `/api/tasks/${t.id}/complete`);
    expect(c.statusCode).toBe(200);
    expect(c.json().status).toBe('completed');
    expect((await call('GET', `/api/tasks/${t.id}`)).json().state).toBe('done');
  });

  ptyTest('model 空で claude のタスクを作成できる', async () => {
    const { call } = await start();
    const r = await call('POST', '/api/tasks', body({ model: '' }));
    expect(r.statusCode).toBe(200);
    expect(r.json().model).toBe('');
  });

  test('ollama で model 空だと 400', async () => {
    const { call } = await start();
    const r = await call('POST', '/api/tasks', body({ agentKind: 'ollama', model: '' }));
    expect(r.statusCode).toBe(400);
  });

  ptyTest('独自 Agent: モデルありでも 500 にならず、なしで作成できる', async () => {
    const { call } = await startCustom();
    const a = await call('POST', '/api/tasks', body({ agentKind: 'mine', model: 'm1' }));
    expect(a.statusCode).toBe(200);
    const b = await call('POST', '/api/tasks', body({ agentKind: 'mine', model: '' }));
    expect(b.statusCode).toBe(200);
  });

  test('不明な ID は 404、不正な入力は 400', async () => {
    const { call } = await start();
    expect((await call('GET', '/api/tasks/nope')).statusCode).toBe(404);
    expect((await call('POST', '/api/tasks', { title: 'x' })).statusCode).toBe(400);
  });

  test('認証なし・不正な Host/Origin では拒否される', async () => {
    const { call } = await start('secret');
    const bad = { authorization: '' };
    expect((await call('GET', '/api/tasks', undefined, bad)).statusCode).toBe(401);
    expect((await call('POST', '/api/tasks', body(), bad)).statusCode).toBe(401);
    expect((await call('GET', '/api/tasks', undefined, { host: 'evil.example' })).statusCode).toBe(403);
    expect((await call('POST', '/api/tasks', body(), { origin: 'http://evil.example' })).statusCode).toBe(403);
    expect((await call('POST', '/api/tasks', body(), { 'x-workbench': '' })).statusCode).toBe(403);
  });

  test('GET /api に 7 ルートが載る', async () => {
    const { call } = await start();
    const routes = (await call('GET', '/api')).json().routes as Array<{ method: string; path: string }>;
    const keys = routes.map((r) => `${r.method} ${r.path}`);
    for (const k of [
      'POST /api/tasks',
      'GET /api/tasks',
      'GET /api/tasks/:id',
      'POST /api/tasks/:id/message',
      'POST /api/tasks/:id/verify',
      'POST /api/tasks/:id/complete',
      'POST /api/tasks/:id/abort',
    ])
      expect(keys).toContain(k);
  });
});
