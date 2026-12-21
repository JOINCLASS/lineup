// T4: 同一リポジトリの Merge は直列化され、index.lock で落ちない。別リポジトリは待たない
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { repoKey, withRepoLock } from '../src/server/repoMutex';
import { withDefaults, stopTaskAgents } from './helpers';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});
const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Merge の直列化', () => {
  test('同一リポジトリへ 10 件同時に complete しても全て成功し index.lock で落ちない', async () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-ms-')));
    const repo = join(base, 'repo');
    mkdirSync(repo);
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'user.email', 't@example.com');
    git(repo, 'config', 'user.name', 't');
    writeFileSync(join(repo, 'README.md'), 'hello\n');
    writeFileSync(
      join(repo, 'workbench.config.json'),
      JSON.stringify({ agents: [{ id: 'mine', label: 'Fake', command: 'sh', args: ['-c', 'sleep 60', 'sh'], promptMode: 'immediate' }], allowCustomModel: true, verifyCommands: ['true'], idleSeconds: 0.3 }),
    );
    git(repo, 'add', '.');
    git(repo, 'commit', '-m', 'init');
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-ms-store-')));
    const app = withDefaults(await buildApp({ repo, taskStoreDir: dir }));
    cleanups.push(() => app.close());
    const call = async (method: string, url: string, payload?: unknown) => {
      const r = await app.inject({ method: method as 'GET', url, payload: payload as never });
      return { json: r.json(), statusCode: r.statusCode };
    };
    const N = 10;
    const tasks: Array<{ id: string; workspaceId: string }> = [];
    for (let i = 0; i < N; i++) {
      const r = await call('POST', '/api/tasks', { title: `T${i}`, prompt: 'do', kind: '調査', agentKind: 'mine', model: 'm1', baseBranch: 'main', verifyCommand: '' });
      expect(r.statusCode).toBe(200);
      const t = r.json as { id: string; workspaceId: string };
      tasks.push(t);
      const ws = ((await call('GET', '/api/workspaces')).json as Array<{ id: string; path: string }>).find((w) => w.id === t.workspaceId)!;
      writeFileSync(join(ws.path, `f${i}.txt`), `${i}\n`);
      await stopTaskAgents(call, t.workspaceId); // 上限に数えられないよう止める
    }
    const res = await Promise.all(tasks.map((t) => call('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true })));
    expect(res.map((r) => r.statusCode)).toEqual(Array(N).fill(200));
    expect(JSON.stringify(res.map((r) => r.json))).not.toContain('index.lock');
  }, 60_000);

  test('別リポジトリの操作は互いに待たされない', async () => {
    const slow = withRepoLock(await repoKey('/tmp/ms-a'), () => sleep(500));
    const t0 = Date.now();
    await withRepoLock(await repoKey('/tmp/ms-b'), async () => undefined);
    expect(Date.now() - t0).toBeLessThan(300);
    await slow;
  });
});
