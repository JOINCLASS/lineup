import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { withDefaults } from './helpers';

test('削除可能な作業場は force=stop で端末停止後に削除できる', async () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-force-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  git('add', '.');
  git('commit', '-m', 'init');
  const { PtyGroup } = await import('../src/server/pty');
  const ptys = new PtyGroup();
  const app = withDefaults(await buildApp({ repo, ptys }));
  try {
    const ws = (await app.inject({ method: 'POST', url: '/api/workspaces', payload: { branch: 'feat/ok' } })).json();
    const res = await app.inject({ method: 'DELETE', url: '/api/workspaces/' + ws.id + '?force=stop' });
    expect(res.statusCode).toBe(200);
    expect((await app.inject('/api/workspaces')).json().map((w: { id: string }) => w.id)).not.toContain(ws.id);
  } finally {
    await app.close();
    rmSync(base, { recursive: true, force: true });
  }
});

test('ディレクトリが消えた worktree があっても一覧と /api/repo が成功する', async () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-stale-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  git('add', '.');
  git('commit', '-m', 'init');
  const gone = join(base, 'gone');
  git('worktree', 'add', '-b', 'gone', gone);
  git('worktree', 'add', '-b', 'alive', join(base, 'alive'));
  rmSync(gone, { recursive: true });

  const app = withDefaults(await buildApp({ repo }));
  try {
    const repoRes = await app.inject('/api/repo');
    expect(repoRes.statusCode).toBe(200);
    expect(repoRes.json().branch).toBe('main');
    const res = await app.inject('/api/workspaces');
    expect(res.statusCode).toBe(200);
    expect(res.json().map((w: { branch: string }) => w.branch)).toEqual(['main', 'alive']);
  } finally {
    await app.close();
    rmSync(base, { recursive: true, force: true });
  }
});
