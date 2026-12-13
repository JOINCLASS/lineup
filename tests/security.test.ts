// 外部ページ（DNS リバインディング・フォーム送信・fetch）からの操作を防ぐ確認。
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import WebSocket from 'ws';
import { buildApp } from '../src/server/app';
import { hostAllowed } from '../src/server/auth';
import { PathError, safePath, writeFile, readFile, listTree } from '../src/server/files';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

function makeRepo(): string {
  const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-sec-'))), 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hello\n');
  git('add', '.');
  git('commit', '-m', 'init');
  return repo;
}

async function start(token?: string) {
  const repo = makeRepo();
  const app = await buildApp({ repo, token });
  await app.listen({ port: 0, host: '127.0.0.1' });
  cleanups.push(() => app.close());
  const port = (app.server.address() as AddressInfo).port;
  const good = { host: `127.0.0.1:${port}`, 'x-workbench': '1' };
  return { app, repo, port, good };
}

function wsOutcome(url: string, headers: Record<string, string> = {}) {
  return new Promise<{ opened: boolean; ws?: WebSocket; status?: number }>((resolve) => {
    const ws = new WebSocket(url, { headers });
    ws.once('open', () => resolve({ opened: true, ws }));
    ws.once('unexpected-response', (_req, res) => resolve({ opened: false, status: res.statusCode }));
    ws.once('error', () => resolve({ opened: false }));
  });
}

describe('Host の確認', () => {
  test('hostAllowed: 127.0.0.1:<port> と localhost:<port> だけ', () => {
    expect(hostAllowed({ host: '127.0.0.1:4330' })).toBe(true);
    expect(hostAllowed({ host: 'localhost:4330' })).toBe(true);
    expect(hostAllowed({ host: 'localhost:4330' }, 4331)).toBe(false);
    for (const h of ['evil.example:4330', '127.0.0.1', 'localhost', '127.0.0.1.evil.example:80', 'evil.example', '[::1]:4330', '']) {
      expect(hostAllowed({ host: h })).toBe(false);
    }
    expect(hostAllowed({})).toBe(false);
  });

  test('偽の Host は HTTP（API・画面）で 403', async () => {
    const { app, port, good } = await start();
    for (const url of ['/api/repo', '/', '/index.html', '/nope']) {
      const res = await app.inject({ url, headers: { ...good, host: `evil.example:${port}` } });
      expect(res.statusCode, url).toBe(403);
    }
    expect((await app.inject({ url: '/api/repo', headers: { ...good, host: '127.0.0.1:1' } })).statusCode).toBe(403);
    expect((await app.inject({ url: '/api/repo', headers: good })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/repo', headers: { ...good, host: `localhost:${port}` } })).statusCode).toBe(200);
  });

  test('偽の Host は WebSocket でも 403', async () => {
    const { app, port } = await start();
    const main = (await app.inject({ url: '/api/workspaces', headers: { host: `127.0.0.1:${port}` } })).json()[0];
    const r = await wsOutcome(`ws://127.0.0.1:${port}/ws/terminal/${main.id}`, { Host: `evil.example:${port}` });
    expect(r.opened).toBe(false);
    expect(r.status).toBe(403);
  });
});

describe('Origin と X-Workbench ヘッダー', () => {
  const body = { branch: 'feat/sec' };

  test('他のオリジンからの変更系は 403', async () => {
    const { app, port, good } = await start();
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
      const res = await app.inject({ method, url: '/api/workspaces', headers: { ...good, origin: 'http://evil.example' }, payload: body });
      expect(res.statusCode, method).toBe(403);
    }
    const sameHostOtherPort = await app.inject({ method: 'POST', url: '/api/workspaces', headers: { ...good, origin: `http://127.0.0.1:${port + 1}` }, payload: body });
    expect(sameHostOtherPort.statusCode).toBe(403);
    const nullOrigin = await app.inject({ method: 'POST', url: '/api/workspaces', headers: { ...good, origin: 'null' }, payload: body });
    expect(nullOrigin.statusCode).toBe(403);
    expect((await app.inject({ url: '/api/workspaces', headers: good })).json()).toHaveLength(1);
  });

  test('X-Workbench ヘッダー無し（単純なフォーム送信相当）は 403、付ければ通る', async () => {
    const { app, port, good } = await start();
    const noHeader = { host: good.host };
    const form = await app.inject({
      method: 'POST',
      url: '/api/workspaces',
      headers: { ...noHeader, origin: `http://127.0.0.1:${port}`, 'content-type': 'text/plain' },
      payload: JSON.stringify(body),
    });
    expect(form.statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/workspaces', headers: noHeader, payload: body })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/workspaces', headers: { ...good, 'x-workbench': '0' }, payload: body })).statusCode).toBe(403);
    const ok = await app.inject({ method: 'POST', url: '/api/workspaces', headers: { ...good, origin: `http://127.0.0.1:${port}` }, payload: body });
    expect(ok.statusCode).toBe(200);
  });

  test('POST /api/agents/rescan も X-Workbench・Origin・Host の検査を通る', async () => {
    const { app, port, good } = await start();
    const post = (headers: Record<string, string>) => app.inject({ method: 'POST', url: '/api/agents/rescan', headers, payload: {} });
    expect((await post({ host: good.host })).statusCode).toBe(403);
    expect((await post({ ...good, 'x-workbench': '0' })).statusCode).toBe(403);
    expect((await post({ ...good, origin: 'http://evil.example' })).statusCode).toBe(403);
    expect((await post({ ...good, host: 'evil.example' })).statusCode).toBe(403);
    expect((await post({ ...good, origin: `http://127.0.0.1:${port}` })).statusCode).toBe(200);
  }, 20000);

  test('WebSocket は他のオリジンを 403', async () => {
    const { app, port, good } = await start();
    const main = (await app.inject({ url: '/api/workspaces', headers: good })).json()[0];
    const url = `ws://127.0.0.1:${port}/ws/terminal/${main.id}`;
    const evil = await wsOutcome(url, { Origin: 'http://evil.example' });
    expect(evil.opened).toBe(false);
    expect(evil.status).toBe(403);
  });
});

describe('トークン（dev でも必須）', () => {
  test('トークン無しは 401、あれば通る（Host・ヘッダーの確認はトークンがあっても有効）', async () => {
    const { app, port, good } = await start('tok');
    expect((await app.inject({ url: '/api/repo', headers: good })).statusCode).toBe(401);
    expect((await app.inject({ url: '/api/repo?token=tok', headers: good })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/repo?token=tok', headers: { ...good, host: `evil.example:${port}` } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/workspaces?token=tok', headers: { host: good.host }, payload: { branch: 'x' } })).statusCode).toBe(403);
  });

  test('トークン無し運用（WORKBENCH_DEV_NO_TOKEN）でも Host・Origin・ヘッダーは確認される', async () => {
    const { app, port, good } = await start(undefined);
    expect((await app.inject({ url: '/api/repo', headers: good })).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/repo', headers: { ...good, host: 'evil.example:80' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/workspaces', headers: { host: good.host }, payload: { branch: 'x' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/workspaces', headers: { ...good, origin: 'http://evil.example' }, payload: { branch: 'x' } })).statusCode).toBe(403);
    expect(port).toBeGreaterThan(0);
  });
});

describe('.git へのアクセス拒否', () => {
  test('API: .git/hooks への書き込み・読み出しは 400 で、ファイルはできない', async () => {
    const { app, repo, good } = await start();
    const main = (await app.inject({ url: '/api/workspaces', headers: good })).json()[0];
    for (const path of ['.git/hooks/pre-commit', '.git/config', '.GIT/hooks/pre-commit', './.git/hooks/x', 'sub/../.git/hooks/post-commit']) {
      const put = await app.inject({ method: 'PUT', url: `/api/workspaces/${main.id}/file`, headers: good, payload: { path, content: '#!/bin/sh\ntouch /tmp/pwned\n' } });
      expect(put.statusCode, path).toBe(400);
      const get = await app.inject({ url: `/api/workspaces/${main.id}/file?path=${encodeURIComponent(path)}`, headers: good });
      expect(get.statusCode, path).toBe(400);
    }
    expect(existsSync(join(repo, '.git', 'hooks', 'pre-commit'))).toBe(false);
    const tree = await app.inject({ url: `/api/workspaces/${main.id}/tree?path=.git`, headers: good });
    expect(tree.statusCode).toBe(400);
  });

  test('files: .git（フォルダ・worktree の .git ファイル・配下）は読み書き・一覧とも拒否', async () => {
    const repo = makeRepo();
    // worktree の .git はファイル
    const wt = `${repo}.worktrees/w`;
    execFileSync('git', ['worktree', 'add', '-b', 'w', wt], { cwd: repo, stdio: 'ignore' });
    for (const root of [repo, wt]) {
      expect(existsSync(join(root, '.git'))).toBe(true);
      await expect(safePath(root, '.git')).rejects.toBeInstanceOf(PathError);
      await expect(readFile(root, '.git')).rejects.toBeInstanceOf(PathError);
      await expect(writeFile(root, '.git', 'gitdir: /elsewhere')).rejects.toBeInstanceOf(PathError);
      await expect(writeFile(root, '.git/hooks/pre-commit', 'x')).rejects.toBeInstanceOf(PathError);
      await expect(listTree(root, '.git')).rejects.toBeInstanceOf(PathError);
    }
    expect(existsSync(join(repo, '.git', 'hooks', 'pre-commit'))).toBe(false);
    // 通常のファイルは今まで通り
    await writeFile(repo, 'sub/.gitignore', 'x');
    expect(await readFile(repo, 'sub/.gitignore')).toBe('x');
  });
});

describe('CSP とフレーム禁止', () => {
  test('API・404 の全応答に CSP と X-Frame-Options が付く', async () => {
    const { app, good } = await start();
    for (const url of ['/api/repo', '/api/nothing', '/no-such-page']) {
      const res = await app.inject({ url, headers: good });
      expect(res.headers['x-frame-options'], url).toBe('DENY');
      const csp = String(res.headers['content-security-policy']);
      expect(csp, url).toContain("default-src 'self'");
      expect(csp).toContain("worker-src 'self' blob:");
      expect(csp).toMatch(/connect-src 'self' ws:\/\/127\.0\.0\.1:\*/);
      expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    }
  });

  test('CSP 文字列は従来の固定値のまま（T9: 緩めない）', async () => {
    const { CSP } = await import('../src/server/app');
    expect(CSP).toBe(
      [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "worker-src 'self' blob:",
        "connect-src 'self' ws://127.0.0.1:*",
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        "object-src 'none'",
        "base-uri 'self'",
        "frame-ancestors 'none'",
      ].join('; '),
    );
  });
});

describe('--dev の Vite 開発サーバー', () => {
  test('127.0.0.1 以外で待ち受けず、トークン無しでアプリのソースを返さない', async () => {
    const { startServer } = await import('../src/server/start');
    const s = await startServer({ repo: makeRepo(), port: 0, dev: true, token: 'tok' });
    cleanups.push(() => s.close());
    const host = '127.0.0.1:' + s.port;
    const addr = s.app.server.address() as AddressInfo;
    expect(addr.address).toBe('127.0.0.1');
    for (const p of ['/src/web/main.tsx', '/main.tsx', '/@vite/client', '/package.json']) {
      const r = await fetch('http://' + host + p);
      expect(r.status, p).toBe(401);
      expect(await r.text()).not.toContain('createRoot');
    }
    const ok = await fetch('http://' + host + '/main.tsx?token=tok');
    expect(ok.status).toBe(200);
  }, 60_000);
});
