import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { withDefaults } from './helpers';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function start(config: object = {}) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-setup-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hi\n');
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify(config));
  git('add', '.');
  git('commit', '-m', 'init');
  const app = withDefaults(await buildApp({ repo, userConfigDir: join(base, 'user') }));
  cleanups.push(() => app.close());
  const create = (body: object) => app.inject({ method: 'POST', url: '/api/workspaces', payload: body });
  const setup = async (id: string) => (await app.inject(`/api/workspaces/${id}/setup`)).json();
  const settled = async (id: string) => {
    for (let i = 0; i < 100; i++) {
      const s = await setup(id);
      if (s.state !== 'running') return s;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('setup が終わらない');
  };
  return { app, repo, create, setup, settled };
}

describe('準備コマンドの承認制実行', () => {
  test('未承認の setupCommands は実行されず承認待ちを返す', async () => {
    const t = await start();
    const res = await t.create({ branch: 'feat/a', setupCommands: 'echo x > marker.txt' });
    expect(res.statusCode).toBe(200);
    const ws = res.json();
    expect(ws.setup.state).toBe('pending');
    expect(typeof ws.setup.hash).toBe('string');
    expect(existsSync(join(ws.path, 'marker.txt'))).toBe(false);
    expect((await t.setup(ws.id)).state).toBe('pending');
  });

  test('承認後は複数行のコマンドが順に実行される', async () => {
    const t = await start();
    const ws = (await t.create({ branch: 'feat/b', setupCommands: 'echo one > a.txt\necho two >> a.txt' })).json();
    const bad = await t.app.inject({ method: 'POST', url: `/api/workspaces/${ws.id}/setup/approve`, payload: { hash: 'deadbeef' } });
    expect(bad.statusCode).toBe(409);
    expect(existsSync(join(ws.path, 'a.txt'))).toBe(false);
    const ok = await t.app.inject({ method: 'POST', url: `/api/workspaces/${ws.id}/setup/approve`, payload: { hash: ws.setup.hash } });
    expect(ok.statusCode).toBe(200);
    const s = await t.settled(ws.id);
    expect(s.state).toBe('succeeded');
    expect(readFileSync(join(ws.path, 'a.txt'), 'utf8')).toBe('one\ntwo\n');
    expect(s.steps.map((x: { command: string }) => x.command)).toEqual(['echo one > a.txt', 'echo two >> a.txt']);
  });

  test('同じ準備コマンドは 2 回目の作成で承認待ちにならない', async () => {
    const t = await start();
    const body = { setupCommands: 'echo same > s.txt' };
    const a = (await t.create({ branch: 'feat/s1', ...body })).json();
    expect(a.setup.state).toBe('pending');
    await t.app.inject({ method: 'POST', url: `/api/workspaces/${a.id}/setup/approve`, payload: { hash: a.setup.hash } });
    const b = (await t.create({ branch: 'feat/s2', ...body })).json();
    expect(b.setup.state).not.toBe('pending');
    expect((await t.settled(b.id)).state).toBe('succeeded');
    // 違う内容は別承認
    const c = (await t.create({ branch: 'feat/s3', setupCommands: 'echo other' })).json();
    expect(c.setup.state).toBe('pending');
  });

  test('失敗しても作業場は残り、失敗結果と出力が取得できる', async () => {
    const t = await start();
    const ws = (await t.create({ branch: 'feat/c', setupCommands: 'echo before\necho oops >&2; exit 3\necho never > never.txt' })).json();
    await t.app.inject({ method: 'POST', url: `/api/workspaces/${ws.id}/setup/approve`, payload: { hash: ws.setup.hash } });
    const s = await t.settled(ws.id);
    expect(s.state).toBe('failed');
    expect(s.steps).toHaveLength(2);
    expect(s.steps[1].exitCode).toBe(3);
    expect(s.steps[1].output).toContain('oops');
    expect(s.steps[0].output).toContain('before');
    expect(existsSync(join(ws.path, 'never.txt'))).toBe(false);
    const list = (await t.app.inject('/api/workspaces')).json();
    expect(list.some((w: { id: string }) => w.id === ws.id)).toBe(true);
  });

  test('リポジトリ設定の準備コマンドが既定値として返り、設定承認後は承認待ちにならず実行される', async () => {
    const t = await start({ setupCommands: ['echo cfg > cfg.txt'] });
    expect((await t.app.inject('/api/repo')).json().setupCommands).toBe('echo cfg > cfg.txt');
    // 設定ファイル自体が未承認なら、既定値でも実行しない
    const ws = (await t.create({ branch: 'feat/d' })).json();
    expect(ws.setup.state).toBe('pending');
    expect(existsSync(join(ws.path, 'cfg.txt'))).toBe(false);
    const trust = (await t.app.inject('/api/config-trust')).json();
    expect((await t.app.inject({ method: 'POST', url: '/api/config-trust', payload: { hash: trust.hash } })).statusCode).toBe(200);
    const ws2 = (await t.create({ branch: 'feat/e' })).json();
    const s = await t.settled(ws2.id);
    expect(s.state).toBe('succeeded');
    expect(readFileSync(join(ws2.path, 'cfg.txt'), 'utf8')).toBe('cfg\n');
  });

  test('準備コマンドが無ければ setup は none', async () => {
    const t = await start();
    const ws = (await t.create({ branch: 'feat/f' })).json();
    expect(ws.setup.state).toBe('none');
  });
});

describe('元ブランチの記録と解決', () => {
  test('作成時に元ブランチ(dev)が記録され、解決される', async () => {
    const t = await start();
    execFileSync('git', ['branch', 'dev'], { cwd: t.repo });
    const ws = (await t.create({ branch: 'feat/from-dev', baseBranch: 'dev' })).json();
    const mod = await import('../src/server/workspaces');
    expect(await mod.readRecordedBase(t.repo, 'feat/from-dev')).toBe('dev');
    expect(await mod.resolveBaseBranch(t.repo, 'feat/from-dev', true)).toBe('dev');
    expect(ws.baseBranch).toBe('dev');
  });

  test('記録なしは承認済み設定の baseBranch、無ければ main', async () => {
    const mod = await import('../src/server/workspaces');
    const t = await start({ baseBranch: 'develop' });
    expect(await mod.resolveBaseBranch(t.repo, 'nothing', true)).toBe('develop');
    expect(await mod.resolveBaseBranch(t.repo, 'nothing', false)).toBe('main');
    const t2 = await start();
    expect(await mod.resolveBaseBranch(t2.repo, 'nothing', true)).toBe('main');
  });
});
