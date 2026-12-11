// T10: 本物の配線（startServer・実 git）で、ブランチ指定の作成→準備コマンド承認→ファイル操作→検索の流れ
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { startServer } from '../src/server/start';

const cleanups: Array<() => Promise<unknown> | void> = [];
const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
  if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
  else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
});

async function boot() {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-it5-')));
  const repo = join(tmp, 'repo');
  mkdirSync(repo);
  process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'cfg');
  const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });
  g(repo, 'init', '-q', '-b', 'main');
  g(repo, 'config', 'user.email', 't@example.com');
  g(repo, 'config', 'user.name', 't');
  g(repo, 'config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'a.txt'), 'base\n');
  g(repo, 'add', '.');
  g(repo, 'commit', '-qm', 'init');
  g(repo, 'checkout', '-q', '-b', 'develop');
  writeFileSync(join(repo, 'dev.txt'), 'from develop\n');
  g(repo, 'add', '.');
  g(repo, 'commit', '-qm', 'dev');
  g(repo, 'checkout', '-q', 'main');
  const s = await startServer({ repo, port: 0, webRoot: join(tmp, 'noweb') });
  cleanups.push(() => s.close());
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(s.url.replace(/\/$/, '') + path, {
      method,
      headers: { 'x-workbench': '1', authorization: 'Bearer ' + s.token, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, json };
  };
  const settled = async (id: string) => {
    for (let i = 0; i < 100; i++) {
      const r = (await call('GET', `/api/workspaces/${id}/setup`)).json;
      if (r.state !== 'running') return r;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('setup が終わらない');
  };
  return { repo, call, settled };
}

describe('統合: 作成→準備コマンド→ファイル操作→検索', () => {
  test('ブランチ指定で作成し、未承認の準備コマンドは承認後に実行される', async () => {
    const { call, settled } = await boot();
    const br = await call('GET', '/api/repo/branches');
    expect([...br.json.branches].sort()).toEqual(['develop', 'main']);
    const res = await call('POST', '/api/workspaces', { branch: 'feat/x', baseBranch: 'develop', setupCommands: 'echo ok > made.txt' });
    expect(res.status).toBe(200);
    const ws = res.json;
    expect(existsSync(join(ws.path, 'dev.txt'))).toBe(true);
    expect(ws.setup.state).toBe('pending');
    expect(existsSync(join(ws.path, 'made.txt'))).toBe(false);
    expect((await call('POST', `/api/workspaces/${ws.id}/setup/approve`, { hash: ws.setup.hash })).status).toBe(200);
    expect((await settled(ws.id)).state).toBe('succeeded');
    expect(readFileSync(join(ws.path, 'made.txt'), 'utf8')).toBe('ok\n');
  });

  test('準備コマンドが失敗しても作業場が残る', async () => {
    const { call, settled } = await boot();
    const ws = (await call('POST', '/api/workspaces', { branch: 'feat/f', setupCommands: 'echo boom >&2; exit 2' })).json;
    await call('POST', `/api/workspaces/${ws.id}/setup/approve`, { hash: ws.setup.hash });
    const s = await settled(ws.id);
    expect(s.state).toBe('failed');
    expect(s.steps[0].output).toContain('boom');
    const list = (await call('GET', '/api/workspaces')).json as Array<{ id: string }>;
    expect(list.some((w) => w.id === ws.id)).toBe(true);
    expect(existsSync(ws.path)).toBe(true);
  });

  test('作成→名前変更→削除が変更一覧に反映され、検索で見つかる', async () => {
    const { call } = await boot();
    const ws = (await call('POST', '/api/workspaces', { branch: 'feat/ops' })).json;
    const f = `/api/workspaces/${ws.id}/file`;
    expect((await call('POST', f + '/create', { path: 'docs/note.txt', content: 'needle-xyz\n' })).status).toBe(200);
    expect((await call('POST', f + '/create', { path: 'docs/note.txt', content: 'x' })).status).toBe(409);
    const names = async () => JSON.stringify((await call('GET', `/api/workspaces/${ws.id}/changes`)).json);
    expect(await names()).toContain('docs/note.txt');
    const found = (await call('GET', `/api/workspaces/${ws.id}/search?q=needle-xyz`)).json;
    expect(found.results.map((r: { file: string }) => r.file)).toContain('docs/note.txt');
    expect(JSON.stringify((await call('GET', `/api/workspaces/${ws.id}/files`)).json)).toContain('docs/note.txt');
    expect((await call('POST', f + '/rename', { from: 'docs/note.txt', to: 'docs/renamed.txt' })).status).toBe(200);
    const after = await names();
    expect(after).toContain('docs/renamed.txt');
    expect(after).not.toContain('docs/note.txt');
    expect(JSON.stringify((await call('GET', `/api/workspaces/${ws.id}/files`)).json)).toContain('docs/renamed.txt');
    expect((await call('DELETE', f + '?path=' + encodeURIComponent('docs/renamed.txt'))).status).toBe(200);
    expect(existsSync(join(ws.path, 'docs/renamed.txt'))).toBe(false);
    expect(await names()).not.toContain('renamed');
  });

  test('作業場外・.git への操作が配線全体でも拒否される', async () => {
    const { call, repo } = await boot();
    const ws = (await call('POST', '/api/workspaces', { branch: 'feat/sec' })).json;
    const f = `/api/workspaces/${ws.id}/file`;
    for (const p of ['../escape.txt', '/tmp/abs-escape.txt', '.git/hooks/pre-commit']) {
      const r = await call('POST', f + '/create', { path: p, content: 'x' });
      expect(r.status).toBeGreaterThanOrEqual(400);
      expect(r.status).toBeLessThan(500);
    }
    expect((await call('DELETE', f + '?path=' + encodeURIComponent('../../repo/a.txt'))).status).toBeGreaterThanOrEqual(400);
    expect((await call('POST', f + '/rename', { from: 'a.txt', to: '../moved.txt' })).status).toBeGreaterThanOrEqual(400);
    expect((await call('POST', f + '/rename', { from: 'a.txt', to: '.git/a.txt' })).status).toBeGreaterThanOrEqual(400);
    expect(existsSync(join(ws.path, '..', 'escape.txt'))).toBe(false);
    expect(existsSync(join(repo, 'a.txt'))).toBe(true);
    expect(existsSync(join(ws.path, 'a.txt'))).toBe(true);
  });
});
