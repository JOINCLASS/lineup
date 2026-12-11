// T5: runs・adopt・diff・stage/unstage・commit・merge・push・pr の HTTP ルート
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { spawnPty } from '../src/server/pty';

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

async function start(token?: string, extraAgents: Array<Record<string, unknown>> = []) {
  const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-runs-'))), 'repo');
  mkdirSync(repo);
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  g('config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  writeFileSync(
    join(repo, 'workbench.config.json'),
    JSON.stringify({ agents: [{ id: 'fake1', label: 'f1', command: 'sh', args: ['-c', 'exec cat'] }, ...extraAgents] }),
  );
  g('add', '.');
  g('commit', '-qm', 'init');
  const app = await buildApp({ repo, token });
  await app.listen({ port: 0, host: '127.0.0.1' });
  cleanups.push(() => app.close());
  const port = (app.server.address() as AddressInfo).port;
  const headers: Record<string, string> = {
    host: `127.0.0.1:${port}`,
    'x-workbench': '1',
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown) =>
    app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as object }) });
  return { app, repo, g, port, headers, call };
}

describe('runs API', () => {
  ptyTest('POST /api/runs と GET /api/runs/:id、一覧', async () => {
    const { call } = await start();
    const res = await call('POST', '/api/runs', { instruction: 'hi', baseBranch: 'main', shortName: 't1', kindIds: ['fake1'] });
    expect(res.statusCode).toBe(200);
    const { run, failures } = res.json();
    expect(failures).toEqual([]);
    expect(run.items[0].branch).toBe('try/t1-fake1');
    const got = await call('GET', `/api/runs/${run.id}`);
    expect(got.statusCode).toBe(200);
    expect(got.json().items[0]).toMatchObject({ branch: 'try/t1-fake1', changedFiles: 0 });
    const list = await call('GET', '/api/runs');
    expect(list.json().map((r: { id: string }) => r.id)).toContain(run.id);
    expect((await call('GET', '/api/runs/nope')).statusCode).toBe(404);
  });

  ptyTest('stage・commit・merge が API で動く', async () => {
    const { call, g } = await start();
    const { run } = (await call('POST', '/api/runs', { instruction: 'x', baseBranch: 'main', shortName: 't2', kindIds: ['fake1'] })).json();
    const id = run.items[0].workspaceId;
    const ws = (await call('GET', '/api/workspaces')).json().find((w: { id: string }) => w.id === id);
    writeFileSync(join(ws.path, 'b.txt'), 'b\n');
    expect((await call('GET', `/api/workspaces/${id}/diff?base=main`)).json().text).toContain('b.txt');
    expect((await call('POST', `/api/workspaces/${id}/stage`, { files: ['b.txt'] })).statusCode).toBe(200);
    expect((await call('POST', `/api/workspaces/${id}/commit`, { message: '' })).statusCode).toBe(400);
    expect((await call('POST', `/api/workspaces/${id}/unstage`, { files: ['b.txt'] })).statusCode).toBe(200);
    await call('POST', `/api/workspaces/${id}/stage`, { files: ['b.txt'] });
    expect((await call('POST', `/api/workspaces/${id}/commit`, { message: 'add b' })).statusCode).toBe(200);
    expect((await call('POST', `/api/workspaces/${id}/stage`, { files: ['../x'] })).statusCode).toBe(400);
    const m = await call('POST', `/api/workspaces/${id}/merge`, { mode: 'ff' });
    expect(m.statusCode).toBe(200);
    expect(g('log', '--format=%s', 'main')).toContain('add b');
  });

  ptyTest('adopt が動き、再採用は 409', async () => {
    const { call, g } = await start();
    const { run } = (await call('POST', '/api/runs', { instruction: 'x', baseBranch: 'main', shortName: 't3', kindIds: ['fake1'] })).json();
    const id = run.items[0].workspaceId;
    const ws = (await call('GET', '/api/workspaces')).json().find((w: { id: string }) => w.id === id);
    writeFileSync(join(ws.path, 'c.txt'), 'c\n');
    const r = await call('POST', `/api/runs/${run.id}/adopt`, { workspaceId: id });
    expect(r.statusCode).toBe(200);
    expect(g('ls-files')).toContain('c.txt');
    expect((await call('POST', `/api/runs/${run.id}/adopt`, { workspaceId: id })).statusCode).toBe(409);
  });

  test('push と pr は confirm: true が無いと拒否される', async () => {
    const { call } = await start();
    const id = (await call('GET', '/api/workspaces')).json()[0].id;
    const p = await call('POST', `/api/workspaces/${id}/push`, {});
    expect(p.statusCode).toBe(400);
    expect(p.json().error).toContain('confirm');
    const q = await call('POST', `/api/workspaces/${id}/pr`, { title: 't' });
    expect(q.statusCode).toBe(400);
    expect(q.json().error).toContain('confirm');
    const caps = await call('GET', `/api/workspaces/${id}/capabilities`);
    expect(caps.json()).toEqual({ remote: false, gh: expect.any(Boolean) });
  });

  test('トークン無し・不正な Host/Origin は拒否される', async () => {
    const { app, headers } = await start('secret');
    const noTok = { host: headers.host, 'x-workbench': '1' };
    expect((await app.inject({ method: 'GET', url: '/api/runs', headers: noTok })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/runs', headers: noTok, payload: {} })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/runs', headers: { ...headers, host: 'evil.example' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/runs', headers: { ...headers, origin: 'http://evil.example' }, payload: {} })).statusCode).toBe(403);
    expect((await app.inject({ method: 'GET', url: '/api/runs', headers })).statusCode).toBe(200);
  });

  test('GET /api に新エンドポイントが含まれる', async () => {
    const { call } = await start();
    const routes = (await call('GET', '/api')).json().routes as Array<{ method: string; path: string }>;
    const has = (m: string, p: string) => routes.some((r) => r.method === m && r.path === p);
    const expected = [
      ['POST', '/api/runs'],
      ['GET', '/api/runs'],
      ['GET', '/api/runs/:id'],
      ['POST', '/api/runs/:id/adopt'],
      ['GET', '/api/workspaces/:id/diff'],
      ['POST', '/api/workspaces/:id/stage'],
      ['POST', '/api/workspaces/:id/unstage'],
      ['POST', '/api/workspaces/:id/commit'],
      ['POST', '/api/workspaces/:id/merge'],
      ['POST', '/api/workspaces/:id/push'],
      ['POST', '/api/workspaces/:id/pr'],
      ['GET', '/api/workspaces/:id/capabilities'],
    ];
    for (const [m, p] of expected) expect(has(m, p), `${m} ${p}`).toBe(true);
  });
});

describe('runs API: agents（種別×本数）', () => {
  const fake2 = { id: 'fake2', label: 'f2', command: 'sh', args: ['-c', 'exec cat'] };
  const missing = { id: 'ghost', label: 'g', command: 'no-such-cmd-wb-xyz', args: [] };
  const run = (call: Awaited<ReturnType<typeof start>>['call'], body: object) =>
    call('POST', '/api/runs', { instruction: 'hi', baseBranch: 'main', shortName: 'p', ...body });
  const branches = (r: { json: () => { candidates: Array<{ branch: string }> } }) => r.json().candidates.map((c) => c.branch);

  ptyTest('fake1×2・fake2×1 で 3 候補が作られ種別が反映される', async () => {
    const { call } = await start(undefined, [fake2]);
    const res = await run(call, { agents: [{ kind: 'fake1', count: 2 }, { kind: 'fake2', count: 1 }] });
    expect(res.statusCode).toBe(200);
    const j = res.json();
    expect(j.failures).toEqual([]);
    expect(j.runId).toBe(j.run.id);
    expect(j.candidates.map((c: { kind: string }) => c.kind)).toEqual(['fake1', 'fake1', 'fake2']);
    expect(branches(res)).toEqual(['try/p-fake1', 'try/p-fake1-2', 'try/p-fake2']);
    expect(j.candidates[0]).toMatchObject({ id: expect.any(String), status: expect.any(String) });
  });

  test('本数 0・負数・小数・合計 7 以上は 4xx', async () => {
    const { call } = await start();
    for (const agents of [
      [{ kind: 'fake1', count: 0 }],
      [{ kind: 'fake1', count: -1 }],
      [{ kind: 'fake1', count: 1.5 }],
      [{ kind: 'fake1', count: 7 }],
      [{ kind: 'fake1', count: 3 }, { kind: 'fake1', count: 4 }],
      [],
    ]) {
      const res = await run(call, { agents });
      expect(res.statusCode, JSON.stringify(agents)).toBeGreaterThanOrEqual(400);
      expect(res.statusCode).toBeLessThan(500);
    }
  });

  ptyTest('合計 6 までは許可される', async () => {
    const { call } = await start();
    const res = await run(call, { agents: [{ kind: 'fake1', count: 6 }] });
    expect(res.statusCode).toBe(200);
    expect(res.json().candidates).toHaveLength(6);
  });

  ptyTest('同じ接頭辞で 2 回起動すると 2 回目に -2 が付き、既存ブランチは変更されない', async () => {
    const { call, g } = await start();
    await run(call, { kindIds: ['fake1'] });
    const before = g('rev-parse', 'try/p-fake1').trim();
    const res = await run(call, { kindIds: ['fake1'] });
    expect(res.statusCode).toBe(200);
    expect(branches(res)).toEqual(['try/p-fake1-2']);
    expect(g('rev-parse', 'try/p-fake1').trim()).toBe(before);
  });

  ptyTest('同一リクエスト内の重複に -2, -3 が付く', async () => {
    const { call } = await start();
    const res = await run(call, { agents: [{ kind: 'fake1', count: 3 }] });
    expect(branches(res)).toEqual(['try/p-fake1', 'try/p-fake1-2', 'try/p-fake1-3']);
  });

  test('全種別が起動失敗すると 4xx で候補ごとの理由を返し、ブランチ・作業場が残らない', async () => {
    const { call, g } = await start(undefined, [missing]);
    const wsBefore = (await call('GET', '/api/workspaces')).json().length;
    const res = await run(call, { agents: [{ kind: 'ghost', count: 2 }] });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.statusCode).toBeLessThan(500);
    const j = res.json();
    expect(j.failures).toHaveLength(2);
    expect(j.failures[0]).toMatchObject({ kind: 'ghost', reason: expect.any(String) });
    expect(g('branch', '--list', 'try/*').trim()).toBe('');
    expect((await call('GET', '/api/workspaces')).json()).toHaveLength(wsBefore);
    expect((await call('GET', '/api/runs')).json()).toEqual([]);
  });

  ptyTest('一部失敗では成功分が作られ failures に理由が出る', async () => {
    const { call, g } = await start(undefined, [missing]);
    const res = await run(call, { agents: [{ kind: 'fake1', count: 1 }, { kind: 'ghost', count: 1 }] });
    expect(res.statusCode).toBe(200);
    const j = res.json();
    expect(j.candidates).toHaveLength(1);
    expect(j.failures).toHaveLength(1);
    expect(j.failures[0]).toMatchObject({ kind: 'ghost', reason: expect.any(String) });
    expect(g('branch', '--list', 'try/*')).not.toContain('ghost');
  });

  ptyTest('既存の kindIds のみ指定も動く', async () => {
    const { call } = await start();
    const res = await run(call, { kindIds: ['fake1'] });
    expect(res.statusCode).toBe(200);
    expect(res.json().candidates[0]).toMatchObject({ kind: 'fake1', branch: 'try/p-fake1' });
  });
});
