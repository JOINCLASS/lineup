// 起動時のトークン: dev でもランダム生成され、表示する URL（openUrl。main.ts がそのまま出力する）に付く。
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { startServer, type Started } from '../src/server/start';

const started: Started[] = [];
afterEach(async () => {
  while (started.length) await started.pop()!.close();
});

function makeRepo(): string {
  const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-tok-'))), 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hi\n');
  git('add', '.');
  git('commit', '-m', 'init');
  return repo;
}

async function boot(env: Record<string, string | undefined>) {
  const saved = { ...process.env };
  Object.assign(process.env, env);
  for (const k of Object.keys(env)) if (env[k] === undefined) delete process.env[k];
  try {
    const s = await startServer({ repo: makeRepo(), port: 0, dev: true });
    started.push(s);
    return s;
  } finally {
    process.env = saved;
  }
}

describe('dev サーバーの起動', () => {
  test('既定ではランダムなトークンを生成し、表示 URL に付ける。トークン無しは 401', async () => {
    const s = await boot({ WORKBENCH_TOKEN: undefined, WORKBENCH_DEV_NO_TOKEN: undefined });
    expect(s.token).toMatch(/^[0-9a-f]{32,}$/);
    expect(s.openUrl).toBe(`http://127.0.0.1:${s.port}/?token=${s.token}`);
    const headers = { host: `127.0.0.1:${s.port}` };
    expect((await s.app.inject({ url: '/api/repo', headers })).statusCode).toBe(401);
    expect((await s.app.inject({ url: `/api/repo?token=${s.token}`, headers })).statusCode).toBe(200);
  }, 30_000);

  test('WORKBENCH_TOKEN があればそれを使う', async () => {
    const s = await boot({ WORKBENCH_TOKEN: 'fixed-token', WORKBENCH_DEV_NO_TOKEN: undefined });
    expect(s.token).toBe('fixed-token');
    expect(s.openUrl).toContain('?token=fixed-token');
  }, 30_000);

  test('WORKBENCH_DEV_NO_TOKEN=1 のときだけトークン無し（URL にも付かない）', async () => {
    const s = await boot({ WORKBENCH_TOKEN: undefined, WORKBENCH_DEV_NO_TOKEN: '1' });
    expect(s.token).toBeUndefined();
    expect(s.openUrl).toBe(`http://127.0.0.1:${s.port}/`);
    const headers = { host: `127.0.0.1:${s.port}` };
    expect((await s.app.inject({ url: '/api/repo', headers })).statusCode).toBe(200);
    expect((await s.app.inject({ url: '/api/repo', headers: { host: 'evil.example:80' } })).statusCode).toBe(403);
  }, 30_000);
});
