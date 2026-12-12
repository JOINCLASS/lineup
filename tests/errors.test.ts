import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { classifyError } from '../src/server/errors';
import { GitError } from '../src/server/git';
import { withDefaults } from './helpers';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function start() {
  const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-err-'))), 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  git('add', '.');
  git('commit', '-m', 'init');
  const app = withDefaults(await buildApp({ repo }));
  cleanups.push(() => app.close());
  const ws = (await app.inject('/api/workspaces')).json()[0];
  return { app, repo, wsId: ws.id as string };
}

describe('エラー分類', () => {
  test('存在しないパスのファイル取得は 404', async () => {
    const { app, wsId } = await start();
    const res = await app.inject('/api/workspaces/' + wsId + '/file?path=nope.txt');
    expect(res.statusCode).toBe(404);
    expect(typeof res.json().error).toBe('string');
  });

  test('git コマンド失敗は 400 か 409 で stderr の要点を含む', async () => {
    const { app } = await start();
    const res = await app.inject({ method: 'POST', url: '/api/workspaces', payload: { branch: 'bad..name' } });
    expect([400, 409]).toContain(res.statusCode);
    expect(res.json().error).toBeTruthy();
  });

  test('classifyError: git 失敗は stderr の 1 行目が error、全文が detail', () => {
    const r = classifyError(new GitError("fatal: '/x' already exists\nhint: foo"));
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("fatal: '/x' already exists");
    expect(r.body.detail).toContain('hint: foo');
    expect(classifyError(new GitError('fatal: bad')).status).toBe(400);
  });

  test('想定外の例外は 500 で理由を含む', () => {
    const r = classifyError(new Error('boom reason'));
    expect(r.status).toBe(500);
    expect(r.body.error).toBeTruthy();
    expect(r.body.detail).toContain('boom reason');
  });

  test('ENOENT は 404', () => {
    const e = Object.assign(new Error("ENOENT: no such file, open '/x'"), { code: 'ENOENT' });
    expect(classifyError(e).status).toBe(404);
  });

  test('既存 API の成功応答の形式は変わらない', async () => {
    const { app, wsId } = await start();
    const f = await app.inject('/api/workspaces/' + wsId + '/file?path=a.txt');
    expect(f.statusCode).toBe(200);
    // 既存フィールドは維持し、version だけが追加される（T2）
    expect(f.json()).toMatchObject({ path: 'a.txt', content: 'a\n' });
    const p = await app.inject({ method: 'PUT', url: '/api/workspaces/' + wsId + '/file', payload: { path: 'a.txt', content: 'b' } });
    expect(p.json()).toMatchObject({ ok: true });
  });
});

describe('エラー本文のパス除去', () => {
  test('リポジトリ内の絶対パスは相対パスになり、外は伏せ字になる', async () => {
    const { sanitizePaths, REDACTED_PATH } = await import('../src/server/errors');
    const repo = '/tmp/x/repo';
    expect(sanitizePaths(`fatal: ${repo}/src/a.ts と /etc/passwd`, repo)).toBe(`fatal: src/a.ts と ${REDACTED_PATH}`);
    expect(sanitizePaths(`at ${repo}`, repo)).toBe('at .');
  });

  test('API エラー応答の絶対パスがリポジトリ相対になる', async () => {
    const { app, repo, wsId } = await start();
    const res = await app.inject('/api/workspaces/' + wsId + '/file?path=nope.txt');
    expect(res.body).not.toContain(repo);
    expect(res.body).toContain('nope.txt');
  });

  test('リポジトリ外の絶対パスは固定の伏せ字になる', () => {
    const e = Object.assign(new Error("ENOENT: no such file '/var/secret/dir/f.txt'"), { code: 'ENOENT' });
    const { body } = classifyError(e, '/tmp/x/repo');
    expect(JSON.stringify(body)).not.toContain('/var/secret');
  });
});
