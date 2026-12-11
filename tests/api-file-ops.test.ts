// T4: ファイル操作 API（作成・削除・名前変更）
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function start(token?: string) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-fops-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  g('init', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  writeFileSync(join(repo, 'b.txt'), 'b\n');
  mkdirSync(join(base, 'outside'));
  writeFileSync(join(base, 'outside', 'secret.txt'), 'secret\n');
  symlinkSync(join(base, 'outside'), join(repo, 'link'));
  g('add', '.');
  g('commit', '-m', 'init');
  const app = await buildApp({ repo, token });
  await app.listen({ port: 0, host: '127.0.0.1' });
  cleanups.push(() => app.close());
  const port = (app.server.address() as AddressInfo).port;
  const headers: Record<string, string> = {
    host: '127.0.0.1:' + port,
    'x-workbench': '1',
    ...(token ? { authorization: 'Bearer ' + token } : {}),
  };
  const id = (await app.inject({ url: '/api/workspaces', headers })).json()[0].id as string;
  const url = '/api/workspaces/' + id + '/file';
  const create = (path: string, content?: string, h = headers) =>
    app.inject({ method: 'POST', url: url + '/create', headers: h, payload: { path, ...(content === undefined ? {} : { content }) } });
  const remove = (path: string, h = headers) => app.inject({ method: 'DELETE', url: url + '?path=' + encodeURIComponent(path), headers: h });
  const rename = (from: string, to: string, h = headers) => app.inject({ method: 'POST', url: url + '/rename', headers: h, payload: { from, to } });
  return { repo, base, port, create, remove, rename };
}

describe('ファイル操作 API', () => {
  test('新規作成でファイルができ、既存パスは上書きせずエラー', async () => {
    const { repo, create } = await start();
    expect((await create('dir/new.txt', 'hi')).statusCode).toBe(200);
    expect(readFileSync(join(repo, 'dir/new.txt'), 'utf8')).toBe('hi');
    expect((await create('a.txt', 'overwrite')).statusCode).toBe(409);
    expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('a\n');
  });

  test('削除でファイルが消える', async () => {
    const { repo, remove } = await start();
    expect((await remove('a.txt')).statusCode).toBe(200);
    expect(existsSync(join(repo, 'a.txt'))).toBe(false);
    expect((await remove('a.txt')).statusCode).toBe(404);
  });

  test('名前変更が反映され、同名の存在は拒否される', async () => {
    const { repo, rename } = await start();
    expect((await rename('a.txt', 'sub/c.txt')).statusCode).toBe(200);
    expect(existsSync(join(repo, 'a.txt'))).toBe(false);
    expect(readFileSync(join(repo, 'sub/c.txt'), 'utf8')).toBe('a\n');
    expect((await rename('b.txt', 'sub/c.txt')).statusCode).toBe(409);
    expect(readFileSync(join(repo, 'b.txt'), 'utf8')).toBe('b\n');
    expect(readFileSync(join(repo, 'sub/c.txt'), 'utf8')).toBe('a\n');
  });

  test('作業場外・.git 配下への操作は拒否される', async () => {
    const { repo, base, create, remove, rename } = await start();
    for (const p of ['../evil.txt', '/tmp/evil.txt', '.git/hooks/x', '.git', '.GIT/x']) {
      expect((await create(p, 'x')).statusCode, p).toBe(400);
      expect((await remove(p)).statusCode, p).toBe(400);
      expect((await rename('a.txt', p)).statusCode, p).toBe(400);
      expect((await rename(p, 'z.txt')).statusCode, p).toBe(400);
    }
    expect(existsSync(join(base, 'evil.txt'))).toBe(false);
    expect(existsSync(join(repo, 'a.txt'))).toBe(true);
  });

  test('シンボリックリンクによる脱出は拒否される', async () => {
    const { base, repo, create, remove, rename } = await start();
    expect((await create('link/new.txt', 'x')).statusCode).toBe(400);
    expect(existsSync(join(base, 'outside', 'new.txt'))).toBe(false);
    expect((await remove('link/secret.txt')).statusCode).toBe(400);
    expect(existsSync(join(base, 'outside', 'secret.txt'))).toBe(true);
    expect((await rename('link/secret.txt', 'got.txt')).statusCode).toBe(400);
    expect((await rename('a.txt', 'link/a.txt')).statusCode).toBe(400);
    expect(existsSync(join(base, 'outside', 'a.txt'))).toBe(false);
    expect(existsSync(join(repo, 'got.txt'))).toBe(false);
  });

  test('トークン・Origin・X-Workbench 無しの変更系は拒否される', async () => {
    const { repo, port, create, remove, rename } = await start('tok');
    const host = '127.0.0.1:' + port;
    const noToken = { host, 'x-workbench': '1' };
    const evil = { host, 'x-workbench': '1', authorization: 'Bearer tok', origin: 'http://evil.example' };
    const noHeader = { host, authorization: 'Bearer tok' };
    for (const h of [noToken, evil, noHeader]) {
      expect((await create('n.txt', 'x', h)).statusCode).toBeGreaterThanOrEqual(401);
      expect((await remove('a.txt', h)).statusCode).toBeGreaterThanOrEqual(401);
      expect((await rename('a.txt', 'q.txt', h)).statusCode).toBeGreaterThanOrEqual(401);
    }
    expect(existsSync(join(repo, 'a.txt'))).toBe(true);
    expect(existsSync(join(repo, 'n.txt'))).toBe(false);
  });
});
