// T6: タスクの HTTP API（作成・一覧・詳細・追加の指示・検証・完了・やめる）
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { spawnPty } from '../src/server/pty';
import { TaskStore } from '../src/server/taskStore';
import { stopTaskAgents, withDefaults } from './helpers';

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

describe('T5: タスク詳細 API の拡充', () => {
  async function seeded(tasks: Array<Record<string, unknown>>) {
    const repo = makeRepo();
    // 設定に行の無いモデルは不明（費用に入れない）。この試験は定額の流れを見るので定額と明示する
    writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ models: [{ agentKind: 'claude', model: 'opus', billing: 'subscription' }] }));
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-apit-store-')));
    const store = new TaskStore(repo, dir);
    for (const o of tasks) store.save({ title: 'x', prompt: '指示文です', kind: '調査', agentKind: 'claude', model: 'opus', baseBranch: 'main', workspaceId: 'w', status: 'active', updatedAt: new Date().toISOString(), ...o } as never);
    const app = withDefaults(await buildApp({ repo, taskStoreDir: dir }));
    cleanups.push(() => app.close());
    return { repo, app, store, get: async (id: string) => (await app.inject({ method: 'GET', url: '/api/tasks/' + id })).json() };
  }
  const files = ['a.ts', 'b.ts'];
  const diff = { filesChanged: 2, linesAdded: 10, linesDeleted: 3, files };
  const verifyAt = '2026-03-04T05:06:07.000Z';

  test('応答に指示文・経過・トークン・費用・変更量・ファイル一覧・検証結果（ISO とローカル時刻）が含まれる', async () => {
    const { get } = await seeded([
      {
        id: 'done1', status: 'completed', createdAt: '2026-03-04T05:00:00.000Z', finishedAt: '2026-03-04T05:10:00.000Z', mergedAt: '2026-03-04T05:10:00.000Z',
        workMs: 120000, finalDiff: diff, workspaceId: 'w',
        verifyResult: { ok: true, output: 'ok', at: verifyAt, workspaceId: 'w', taskId: 'done1' },
        metrics: { durationMs: 600000, extraPrompts: 0, verifyResult: 'passed', verifyRuns: 1, outcome: 'done', filesChanged: 2, linesAdded: 10, linesDeleted: 3, tokens: { input: 5, output: 6, cacheRead: 7, cacheWrite: 8 }, cost: { amount: 1.5, currency: 'USD' } },
      },
    ]);
    const d = await get('done1');
    expect(d.prompt).toBe('指示文です');
    expect(d.elapsedMs).toBe(120000);
    expect(d.tokens).toEqual({ input: 5, output: 6, cacheRead: 7, cacheWrite: 8 });
    // 既定の billing は定額。費用は cost ではなく apiEquivalentCost に出る
    expect(d.cost).toBeNull();
    expect(d.apiEquivalentCost).toEqual({ amount: 1.5, currency: 'USD' });
    expect(d.changes).toEqual({ files: 2, added: 10, deleted: 3 });
    expect(d.changedFiles).toEqual(files);
    expect(d.verification.ok).toBe(true);
    expect(d.verification.at).toBe(verifyAt);
    expect(d.verification.atLocal).toBe(new Date(verifyAt).toLocaleString());
  });

  test('finalDiff 無しの既存の完了・Discard 済みタスクでも壊れず差分なしを返す', async () => {
    const { get } = await seeded([
      { id: 'o1', status: 'completed', createdAt: '2026-03-04T05:00:00.000Z', finishedAt: '2026-03-04T05:10:00.000Z' },
      { id: 'o2', status: 'discarded', createdAt: '2026-03-04T05:00:00.000Z', finishedAt: '2026-03-04T05:10:00.000Z' },
    ]);
    for (const id of ['o1', 'o2']) {
      const d = await get(id);
      expect(d.changedFiles).toEqual([]);
      expect(d.changes).toBeUndefined();
    }
  });

  test('検証が未実行なら verification は null', async () => {
    const { get } = await seeded([{ id: 'n1', createdAt: new Date().toISOString() }]);
    const d = await get('n1');
    expect(d.verification).toBeNull();
    expect(d).toHaveProperty('tokens');
    expect(d).toHaveProperty('cost');
    expect(d).toHaveProperty('changedFiles');
  });

  test('作業中は経過が途中値で時間と共に増える', async () => {
    const created = new Date(Date.now() - 5000).toISOString();
    const { get } = await seeded([{ id: 'live1', createdAt: created, stateHistory: [{ state: 'working', at: created }] }]);
    const a = (await get('live1')).elapsedMs;
    expect(a).toBeGreaterThanOrEqual(5000);
    await new Promise((r) => setTimeout(r, 60));
    expect((await get('live1')).elapsedMs).toBeGreaterThan(a);
  });

  test('作業中のトークン（費用の元）は途中値で増える', async () => {
    const home = realpathSync(mkdtempSync(join(tmpdir(), 'wb-apit-home-')));
    const oldHome = process.env.HOME;
    process.env.HOME = home;
    try {
      const { app, store, get } = await seeded([]);
      const ws = ((await app.inject({ method: 'GET', url: '/api/workspaces' })).json() as Array<{ id: string; path: string }>)[0];
      const created = new Date(Date.now() - 5000).toISOString();
      store.save({ id: 'live2', title: 'x', prompt: 'p', kind: '調査', agentKind: 'claude', model: 'opus', baseBranch: 'main', workspaceId: ws.id, status: 'active', createdAt: created, updatedAt: created } as never);
      const dir = join(home, '.claude', 'projects', realpathSync(ws.path).replace(/[^a-zA-Z0-9]/g, '-'));
      mkdirSync(dir, { recursive: true });
      const line = (n: number) => JSON.stringify({ timestamp: new Date().toISOString(), message: { usage: { input_tokens: n, output_tokens: 1 } } }) + '\n';
      writeFileSync(join(dir, 's.jsonl'), line(10));
      expect((await get('live2')).tokens.input).toBe(10);
      appendFileSync(join(dir, 's.jsonl'), line(5));
      expect((await get('live2')).tokens.input).toBe(15);
    } finally {
      if (oldHome === undefined) delete process.env.HOME;
      else process.env.HOME = oldHome;
    }
  });

  test('Merge 前後で /api/tasks/:id とホーム一覧の変更量が同一', async () => {
    const { app, get } = await seeded([
      { id: 'm1', status: 'completed', createdAt: '2026-03-04T05:00:00.000Z', finishedAt: '2026-03-04T05:10:00.000Z', finalDiff: diff },
      { id: 'm2', status: 'discarded', createdAt: '2026-03-04T05:00:00.000Z', finishedAt: '2026-03-04T05:10:00.000Z', lastDiff: diff },
    ]);
    const list = (await app.inject({ method: 'GET', url: '/api/tasks' })).json() as Array<{ id: string; changes: unknown; changedFiles?: string[] }>;
    for (const id of ['m1', 'm2']) {
      const d = await get(id);
      const row = list.find((x) => x.id === id)!;
      expect(d.changes).toEqual({ files: 2, added: 10, deleted: 3 });
      expect(row.changes).toEqual(d.changes);
      expect(row.changedFiles).toEqual(d.changedFiles);
    }
  });
});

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
    const t = (await call('POST', '/api/tasks', body({ verifyCommand: '' }))).json();
    const w =(await call('GET', '/api/workspaces')).json().find((x: { id: string }) => x.id === t.workspaceId);
    writeFileSync(join(w.path, 'README.md'), 'from-task\n');
    writeFileSync(join(repo, 'README.md'), 'from-main\n');
    execFileSync('git', ['commit', '-am', 'm'], { cwd: repo, stdio: 'ignore' });
    await stopTaskAgents(call, t.workspaceId);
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

  ptyTest('verifyCommand を省くと承認済み verifyCommands[0] が入る', async () => {
    const { call } = await start();
    const r = await call('POST', '/api/tasks', body({ verifyCommand: undefined }));
    expect(r.statusCode).toBe(200);
    expect(r.json().verifyCommand).toBe('true');
  });

  ptyTest('verifyCommand: "" 明示は検証なし（空）', async () => {
    const { call } = await start();
    const r = await call('POST', '/api/tasks', body({ verifyCommand: '' }));
    expect(r.statusCode).toBe(200);
    expect(r.json().verifyCommand ?? '').toBe('');
  });

  ptyTest('承認済み verifyCommands が空で省略すると空', async () => {
    const repo = makeRepo();
    const cfg = JSON.parse(readFileSync(join(repo, 'workbench.config.json'), 'utf8'));
    writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ ...cfg, verifyCommands: [] }));
    execFileSync('git', ['commit', '-qam', 'cfg'], { cwd: repo, stdio: 'ignore' });
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-apit-store-')));
    const app = withDefaults(await buildApp({ repo, taskStoreDir: dir }));
    cleanups.push(() => app.close());
    const r = await app.inject({ method: 'POST', url: '/api/tasks', payload: body({ verifyCommand: undefined }) as never });
    expect(r.statusCode).toBe(200);
    expect(r.json().verifyCommand ?? '').toBe('');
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
    expect(l[1].state).toBe('discarded'); // Discard 済みは discarded（第5版E3 T2）
  });

  ptyTest('verify と complete が動く', async () => {
    const { call } = await start();
    const t = (await call('POST', '/api/tasks', body())).json();
    const v = (await call('POST', `/api/tasks/${t.id}/verify`)).json();
    expect(v.ok).toBe(true);
    await stopTaskAgents(call, t.workspaceId);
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

describe('T4: タスク題名の更新 API', () => {
  async function seededOne() {
    const repo = makeRepo();
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-apit-store-')));
    const store = new TaskStore(repo, dir);
    store.save({ id: 'tt1', title: '元の題名', prompt: 'p', kind: '調査', agentKind: 'claude', model: 'opus', baseBranch: 'main', workspaceId: 'w', status: 'active', updatedAt: new Date().toISOString() } as never);
    const app = withDefaults(await buildApp({ repo, taskStoreDir: dir }));
    cleanups.push(() => app.close());
    const patch = (id: string, payload: unknown) => app.inject({ method: 'PATCH', url: '/api/tasks/' + id, payload: payload as never });
    return { app, patch };
  }

  test('題名を更新でき、再取得しても保持される', async () => {
    const { app, patch } = await seededOne();
    const r = await patch('tt1', { title: '  新しい題名  ' });
    expect(r.statusCode).toBe(200);
    expect(r.json().title).toBe('新しい題名');
    const got = (await app.inject({ method: 'GET', url: '/api/tasks/tt1' })).json();
    expect(got.title).toBe('新しい題名');
  });
  test('空文字（空白のみ含む）は 400', async () => {
    const { patch } = await seededOne();
    expect((await patch('tt1', { title: '' })).statusCode).toBe(400);
    expect((await patch('tt1', { title: '   ' })).statusCode).toBe(400);
  });
  test('過長は 400', async () => {
    const { patch } = await seededOne();
    expect((await patch('tt1', { title: 'あ'.repeat(201) })).statusCode).toBe(400);
    expect((await patch('tt1', { title: 'あ'.repeat(200) })).statusCode).toBe(200);
  });
  test('制御文字を含むと 400', async () => {
    const { patch } = await seededOne();
    expect((await patch('tt1', { title: 'a\u0000b' })).statusCode).toBe(400);
    expect((await patch('tt1', { title: 'a\nb' })).statusCode).toBe(400);
    expect((await patch('tt1', { title: 'a\u007fb' })).statusCode).toBe(400);
  });
  test('存在しない id は 404', async () => {
    const { patch } = await seededOne();
    expect((await patch('nope', { title: 'x' })).statusCode).toBe(404);
  });
});

describe('E3-T1: merge-base 基準の changedFiles', () => {
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'ignore' });
  async function withTask() {
    const { repo, call } = await start();
    const t = (await call('POST', '/api/tasks', body())).json();
    const ws = ((await call('GET', '/api/workspaces')).json() as Array<{ id: string; path: string }>).find((w) => w.id === t.workspaceId)!;
    return { repo, call, t, ws };
  }
  ptyTest('Workspace で git commit -am 後も changedFiles に出る。未 commit も含まれ、一覧と同じ', async () => {
    const { call, t, ws } = await withTask();
    writeFileSync(join(ws.path, 'README.md'), 'changed\n');
    git(ws.path, 'commit', '-q', '-am', 'x');
    writeFileSync(join(ws.path, 'wip.txt'), 'w\n');
    const d = (await call('GET', `/api/tasks/${t.id}`)).json();
    expect(d.changedFiles).toEqual(['README.md', 'wip.txt']);
    const row = (await call('GET', '/api/tasks')).json().find((x: { id: string }) => x.id === t.id);
    expect(row.changedFiles).toEqual(d.changedFiles);
    const diff = (await call('GET', `/api/workspaces/${ws.id}/diff?base=main`)).json();
    expect(JSON.stringify(diff)).toContain('changed');
  });
  ptyTest('競合中は Merge 前に保存した差分ではなく現在の merge-base 差分を返す', async () => {
    const { repo, call, t, ws } = await withTask();
    writeFileSync(join(ws.path, 'README.md'), 'task\n');
    git(ws.path, 'commit', '-q', '-am', 'x');
    writeFileSync(join(repo, 'README.md'), 'main\n');
    git(repo, 'commit', '-q', '-am', 'main');
    await stopTaskAgents(call, t.workspaceId);
    const r = await call('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true });
    expect(r.statusCode).toBe(409);
    writeFileSync(join(ws.path, 'later.txt'), 'l\n');
    const d = (await call('GET', `/api/tasks/${t.id}`)).json();
    expect(d.status).toBe('conflict');
    expect(d.changedFiles).toEqual(['README.md', 'later.txt']);
  });
});
