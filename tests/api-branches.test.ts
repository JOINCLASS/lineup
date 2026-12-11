import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { withDefaults } from './helpers';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

function makeRepo(): { repo: string; git: (...a: string[]) => string } {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-br-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' }).trim();
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hello\n');
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ agents: [{ id: 'cat', label: 'Cat', command: 'cat', args: [] }] }));
  git('add', '.');
  git('commit', '-m', 'init');
  // develop ブランチには main に無いコミットを置く
  git('checkout', '-b', 'develop');
  writeFileSync(join(repo, 'dev.txt'), 'dev\n');
  git('add', '.');
  git('commit', '-m', 'dev');
  git('checkout', 'main');
  return { repo, git };
}

async function start(token?: string) {
  const r = makeRepo();
  const app = withDefaults(await buildApp({ repo: r.repo, token }));
  cleanups.push(() => app.close());
  return { app, ...r };
}

const create = (app: Awaited<ReturnType<typeof start>>['app'], body: object) =>
  app.inject({ method: 'POST', url: '/api/workspaces', payload: body });

describe('ブランチ一覧 API', () => {
  test('ローカルブランチと現在ブランチを返す', async () => {
    const { app } = await start();
    const res = await app.inject('/api/repo/branches');
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect([...body.branches].sort()).toEqual(['develop', 'main']);
    expect(body.current).toBe('main');
  });
});

describe('作業場作成の baseBranch', () => {
  test('未指定ならリポジトリの現在ブランチが起点', async () => {
    const { app, git } = await start();
    git('checkout', 'develop');
    const res = await create(app, { branch: 'feat/a' });
    expect(res.statusCode).toBe(200);
    expect(git('rev-parse', 'feat/a')).toBe(git('rev-parse', 'develop'));
  });

  test('指定すればそのブランチが起点', async () => {
    const { app, git } = await start();
    const res = await create(app, { branch: 'feat/b', baseBranch: 'develop' });
    expect(res.statusCode).toBe(200);
    expect(git('rev-parse', 'feat/b')).toBe(git('rev-parse', 'develop'));
    expect(git('rev-parse', 'feat/b')).not.toBe(git('rev-parse', 'main'));
  });

  test('存在しない baseBranch は 4xx', async () => {
    const { app } = await start();
    const res = await create(app, { branch: 'feat/c', baseBranch: 'nope' });
    expect(res.statusCode).toBeGreaterThanOrEqual(400);
    expect(res.statusCode).toBeLessThan(500);
    const bad = await create(app, { branch: 'feat/d', baseBranch: '--orphan' });
    expect(bad.statusCode).toBe(400);
  });

  test('変更系は X-Workbench とトークンを要求する', async () => {
    const { app } = await start('secret');
    const auth = { authorization: 'Bearer secret' };
    const noHeader = await app.inject({ method: 'POST', url: '/api/workspaces', headers: { ...auth, 'x-workbench': '0' }, payload: { branch: 'x1' } });
    expect(noHeader.statusCode).toBe(403);
    const noToken = await app.inject({ method: 'POST', url: '/api/workspaces', payload: { branch: 'x2' } });
    expect(noToken.statusCode).toBe(401);
    const ok = await app.inject({ method: 'POST', url: '/api/workspaces', headers: auth, payload: { branch: 'x3' } });
    expect(ok.statusCode).toBe(200);
  });
});
