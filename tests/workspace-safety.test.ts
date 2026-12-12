// FR-10 / FR-11: 作業場の安全な削除と基準ブランチ・detached 対応
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { buildApp } from '../src/server/app';
import { PtyGroup, spawnPty } from '../src/server/pty';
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

const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@e.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@e.com' };
const gitIn = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, env: ENV, stdio: 'pipe' }).toString().trim();

function makeRepo(config: unknown = { idleSeconds: 60, agents: [{ id: 'cat', label: 'cat', command: 'cat', args: [] }] }) {
  const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-ws-'))), 'repo');
  mkdirSync(repo);
  gitIn(repo, 'init', '-b', 'main');
  writeFileSync(join(repo, 'README.md'), 'hello\n');
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify(config));
  gitIn(repo, 'add', '.');
  gitIn(repo, 'commit', '-m', 'init');
  return repo;
}

async function start(config?: unknown) {
  const repo = makeRepo(config);
  const ptys = new PtyGroup();
  const app = withDefaults(await buildApp({ repo, ptys }));
  cleanups.push(() => app.close());
  return { app, repo, ptys };
}
type App = Awaited<ReturnType<typeof start>>['app'];
const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const create = async (app: App, branch: string) => (await app.inject({ method: 'POST', url: '/api/workspaces', payload: { branch } })).json();
const find = async (app: App, id: string) => (await app.inject('/api/workspaces')).json().find((w: { id: string }) => w.id === id);
const startAgent = async (app: App, wsId: string) => (await app.inject({ method: 'POST', url: '/api/workspaces/' + wsId + '/agents', payload: { kindId: 'cat' } })).json();

describe('作業場の削除 (FR-10)', () => {
  ptyTest('稼働中の作業場の削除は 409 で稼働一覧を含む', async () => {
    const { app } = await start();
    const ws = await create(app, 'feat/a');
    const ag = await startAgent(app, ws.id);
    const res = await app.inject({ method: 'DELETE', url: '/api/workspaces/' + ws.id });
    expect(res.statusCode).toBe(409);
    const body = res.json();
    expect(body.error).toBeTruthy();
    expect(body.running.agents.map((a: { id: string }) => a.id)).toEqual([ag.id]);
    expect(await find(app, ws.id)).toBeTruthy();
  });

  ptyTest('force=stop で削除でき子プロセスが残らない', async () => {
    const { app, ptys } = await start();
    const ws = await create(app, 'feat/b');
    const ag = await startAgent(app, ws.id);
    const pids = ptys.liveOf(ws.id).map((p) => p.pid);
    const res = await app.inject({ method: 'DELETE', url: '/api/workspaces/' + ws.id + '?force=stop' });
    expect(res.statusCode).toBe(200);
    expect(await find(app, ws.id)).toBeUndefined();
    const sessions = (await app.inject('/api/agents')).json();
    expect(sessions.find((s: { id: string }) => s.id === ag.id)?.status).toBe('exited');
    // 子プロセス（cat）が残っていない（ps は使わず pid で確認）
    expect(pids.length).toBe(1);
    expect(isAlive(pids[0])).toBe(false);
    expect(ptys.liveOf(ws.id)).toEqual([]);
  });

  ptyTest('未コミット変更のある作業場を force=stop で削除するとエラーで端末は動いたまま', async () => {
    const { app, ptys } = await start();
    const ws = await create(app, 'feat/dirty');
    await startAgent(app, ws.id);
    writeFileSync(join(ws.path, 'dirty.txt'), 'x');
    const res = await app.inject({ method: 'DELETE', url: '/api/workspaces/' + ws.id + '?force=stop' });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.json().error).toMatch(/未コミット/);
    expect(ptys.liveOf(ws.id).length).toBe(1);
    expect(await find(app, ws.id)).toBeTruthy();
  });

  ptyTest('ロックされた作業場も端末を止めず理由つきエラーになる', async () => {
    const { app, repo, ptys } = await start();
    const ws = await create(app, 'feat/locked');
    await startAgent(app, ws.id);
    gitIn(repo, 'worktree', 'lock', ws.path, '--reason', 'testing');
    const res = await app.inject({ method: 'DELETE', url: '/api/workspaces/' + ws.id + '?force=stop' });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.json().error).toMatch(/ロック/);
    expect(ptys.liveOf(ws.id).length).toBe(1);
    expect(await find(app, ws.id)).toBeTruthy();
  });

  ptyTest('確認と実行の間に変更が入ると実行時エラーで返る', async () => {
    const { app } = await start();
    const ws = await create(app, 'feat/race');
    await startAgent(app, ws.id);
    const { Workspaces } = await import('../src/server/workspaces');
    const orig = Workspaces.prototype.checkRemovable;
    const spy = vi.spyOn(Workspaces.prototype, 'checkRemovable').mockImplementation(async function (this: InstanceType<typeof Workspaces>, id: string) {
      await orig.call(this, id);
      writeFileSync(join(ws.path, 'late.txt'), 'x');
    });
    try {
      const res = await app.inject({ method: 'DELETE', url: '/api/workspaces/' + ws.id + '?force=stop' });
      expect(res.statusCode).toBeGreaterThanOrEqual(400);
      expect(res.json().error).toMatch(/未コミット/);
    } finally {
      spy.mockRestore();
    }
  });

  ptyTest('停止中の作業場は従来どおり削除できる', async () => {
    const { app } = await start();
    const ws = await create(app, 'feat/c');
    const ag = await startAgent(app, ws.id);
    await app.inject({ method: 'POST', url: '/api/agents/' + ag.id + '/stop' });
    await app.inject('/api/agents/' + ag.id + '/wait?until=exited&timeout=5');
    expect((await app.inject({ method: 'DELETE', url: '/api/workspaces/' + ws.id })).statusCode).toBe(200);
  });

  test('稼働が無ければ従来どおり削除できる', async () => {
    const { app } = await start();
    const ws = await create(app, 'feat/d');
    expect((await app.inject({ method: 'DELETE', url: '/api/workspaces/' + ws.id })).statusCode).toBe(200);
  });
});

describe('基準ブランチ (FR-11)', () => {
  test('基準ブランチとの ahead/behind が返る', async () => {
    const { app, repo } = await start();
    const ws = await create(app, 'feat/x');
    writeFileSync(join(ws.path, 'x.txt'), 'x');
    gitIn(ws.path, 'add', '.');
    gitIn(ws.path, 'commit', '-m', 'x');
    writeFileSync(join(repo, 'm.txt'), 'm');
    gitIn(repo, 'add', '.');
    gitIn(repo, 'commit', '-m', 'm');
    const w = await find(app, ws.id);
    expect(w.baseBranch).toBe('main');
    expect(w.ahead).toBe(1);
    expect(w.behind).toBe(1);
    expect(w.baseReason).toBeUndefined();
  });

  test('baseBranch の変更が反映される', async () => {
    const { app, repo } = await start();
    gitIn(repo, 'branch', 'develop');
    const ws = await create(app, 'feat/y');
    writeFileSync(join(repo, 'm.txt'), 'm');
    gitIn(repo, 'add', '.');
    gitIn(repo, 'commit', '-m', 'm');
    expect((await find(app, ws.id)).behind).toBe(1);
    writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ idleSeconds: 60, baseBranch: 'develop' }));
    const w = await find(app, ws.id);
    expect(w.baseBranch).toBe('develop');
    expect(w.behind).toBe(0);
    expect(w.ahead).toBe(0);
  });

  test('基準が無いと理由が返り数は出ない', async () => {
    const { app } = await start({ idleSeconds: 60, baseBranch: 'nope' });
    const ws = await create(app, 'feat/z');
    const w = await find(app, ws.id);
    expect(w.ahead).toBeNull();
    expect(w.behind).toBeNull();
    expect(w.baseReason).toMatch(/nope/);
  });

  test('detached は HEAD の sha で返る', async () => {
    const { app, repo } = await start();
    const ws = await create(app, 'feat/dd');
    const sha = gitIn(repo, 'rev-parse', 'HEAD');
    gitIn(ws.path, 'checkout', '--detach');
    const w = await find(app, ws.id);
    expect(w.detached).toBe(true);
    expect(w.sha).toBe(sha);
    expect(w.branch).toBe(sha.slice(0, 7));
    expect(w.ahead).toBe(0);
  });
});
