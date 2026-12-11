import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { withDefaults } from './helpers';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function start() {
  const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-ver-'))), 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'a.txt'), 'one\n');
  git('add', '.');
  git('commit', '-m', 'init');
  const app = withDefaults(await buildApp({ repo }));
  cleanups.push(() => app.close());
  const wsId = (await app.inject('/api/workspaces')).json()[0].id as string;
  const url = `/api/workspaces/${wsId}/file`;
  const get = async (path = 'a.txt') => (await app.inject(`${url}?path=${path}`)).json();
  const put = (payload: Record<string, unknown>) => app.inject({ method: 'PUT', url, payload });
  return { app, repo, get, put };
}

describe('ファイルの版と 409', () => {
  test('GET file は content と version を返す', async () => {
    const { get } = await start();
    const r = await get();
    expect(r.content).toBe('one\n');
    expect(typeof r.version).toBe('string');
    expect(r.version).not.toBe('');
  });

  test('正しい baseVersion の PUT は成功し新しい version を返す', async () => {
    const { get, put, repo } = await start();
    const v1 = (await get()).version;
    const res = await put({ path: 'a.txt', content: 'two!!\n', baseVersion: v1 });
    expect(res.statusCode).toBe(200);
    const { version } = res.json();
    expect(version).not.toBe(v1);
    expect((await get()).version).toBe(version);
    expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('two!!\n');
  });

  test('古い baseVersion の PUT は 409 と現在の content・version を返し、ファイルは変わらない', async () => {
    const { get, put, repo } = await start();
    const v1 = (await get()).version;
    writeFileSync(join(repo, 'a.txt'), 'external change\n'); // 外部での変更
    const cur = await get();
    const res = await put({ path: 'a.txt', content: 'mine\n', baseVersion: v1 });
    expect(res.statusCode).toBe(409);
    const body = res.json();
    expect(body.error).toBeTruthy();
    expect(body.content).toBe('external change\n');
    expect(body.version).toBe(cur.version);
    expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('external change\n');
    // 最新の版を付けて再送すれば上書きできる
    const again = await put({ path: 'a.txt', content: 'mine\n', baseVersion: body.version });
    expect(again.statusCode).toBe(200);
    expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('mine\n');
  });

  test('リポジトリ外と .git への PUT は引き続き拒否される', async () => {
    const { get, put, repo } = await start();
    const v = (await get()).version;
    for (const path of ['../evil.txt', '.git/config', '/etc/passwd']) {
      const res = await put({ path, content: 'x', baseVersion: v });
      expect(res.statusCode).toBeGreaterThanOrEqual(400);
    }
    expect(readFileSync(join(repo, '.git', 'config'), 'utf8')).not.toBe('x');
  });
});
