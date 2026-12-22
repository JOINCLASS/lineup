// T2: 並列 Merge の index.lock 対策（読むだけの git は optional locks 無効・worktree ごとに直列・index.lock は再試行）
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { git } from '../src/server/git';
import { changes } from '../src/server/workspaces';
import { stopTaskAgents, withDefaults } from './helpers';

const cleanups: Array<() => Promise<unknown> | void> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});
const sh = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** PATH の先頭に偽の git を置く。body は sh の本文 */
function fakeGit(body: string): { dir: string; log: string } {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-fakegit-')));
  const log = join(dir, 'log');
  writeFileSync(join(dir, 'git'), `#!/bin/sh\nLOG="${log}"\n${body}\n`);
  chmodSync(join(dir, 'git'), 0o755);
  const prev = process.env.PATH;
  process.env.PATH = `${dir}:${prev}`;
  cleanups.push(() => {
    process.env.PATH = prev;
    rmSync(dir, { recursive: true, force: true });
  });
  return { dir, log };
}

describe('git の呼び出し方', () => {
  test('changes() が GIT_OPTIONAL_LOCKS=0 で git を呼ぶ', async () => {
    const { log } = fakeGit('echo "$GIT_OPTIONAL_LOCKS $1" >> "$LOG"; exit 0');
    await changes(tmpdir());
    expect(readFileSync(log, 'utf8')).toContain('0 status');
  });

  test('同じ worktree の add・commit・status は直列、別 worktree は並行する', async () => {
    const { log } = fakeGit('echo "start $PWD $1" >> "$LOG"; sleep 0.3; echo "end $PWD $1" >> "$LOG"');
    const a = realpathSync(mkdtempSync(join(tmpdir(), 'wb-wt-a-')));
    const b = realpathSync(mkdtempSync(join(tmpdir(), 'wb-wt-b-')));
    cleanups.push(() => rmSync(a, { recursive: true, force: true }));
    cleanups.push(() => rmSync(b, { recursive: true, force: true }));
    const t0 = Date.now();
    await Promise.all([git(a, ['add', '-A']), git(a, ['commit', '-m', 'x']), git(a, ['status'])]);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(850);
    const lines = readFileSync(log, 'utf8').trim().split('\n').filter((l) => l.includes(a));
    expect(lines.map((l) => l.split(' ')[0])).toEqual(['start', 'end', 'start', 'end', 'start', 'end']);
    const t1 = Date.now();
    await Promise.all([git(a, ['add', '-A']), git(b, ['add', '-A'])]);
    expect(Date.now() - t1).toBeLessThan(600);
  });

  test('index.lock で失敗した操作が再試行されて成功する', async () => {
    const counter = join(tmpdir(), `wb-retry-count-${process.pid}`);
    rmSync(counter, { force: true });
    cleanups.push(() => rmSync(counter, { force: true }));
    const { dir } = fakeGit(
      `n=$(cat "${counter}" 2>/dev/null || echo 0); echo $((n+1)) > "${counter}"; ` +
        `if [ "$n" -lt 2 ]; then echo "fatal: Unable to create '/x/.git/index.lock': File exists." >&2; exit 128; fi; echo ok`,
    );
    expect((await git(dir, ['add', '-A'])).trim()).toBe('ok');
    const { dir: d2 } = fakeGit('echo "fatal: boom" >&2; exit 1');
    await expect(git(d2, ['add', '-A'])).rejects.toThrow('boom');
  });
});

describe('実サーバで 30 件を 5 件ずつ検証 → complete', () => {
  test('index.lock 失敗が 0 件、読み取りも失敗 0 件', async () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-mps-')));
    const repo = join(base, 'repo');
    mkdirSync(repo);
    sh(repo, 'init', '-b', 'main');
    sh(repo, 'config', 'user.email', 't@example.com');
    sh(repo, 'config', 'user.name', 't');
    writeFileSync(join(repo, 'README.md'), 'hello\n');
    writeFileSync(
      join(repo, 'workbench.config.json'),
      JSON.stringify({ agents: [{ id: 'mine', label: 'Fake', command: 'sh', args: ['-c', 'sleep 60', 'sh'], promptMode: 'immediate' }], allowCustomModel: true, verifyCommands: ['true'], idleSeconds: 0.3 }),
    );
    sh(repo, 'add', '.');
    sh(repo, 'commit', '-m', 'init');
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-mps-store-')));
    const app = withDefaults(await buildApp({ repo, taskStoreDir: dir }));
    cleanups.push(() => rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
    cleanups.push(() => app.close());
    const call = async (method: string, url: string, payload?: unknown) => {
      const r = await app.inject({ method: method as 'GET', url, payload: payload as never });
      return { json: r.json(), statusCode: r.statusCode };
    };
    const tasks: Array<{ id: string; workspaceId: string }> = [];
    for (let i = 0; i < 30; i++) {
      const r = await call('POST', '/api/tasks', { title: `T${i}`, prompt: 'do', kind: '調査', agentKind: 'mine', model: 'm1', baseBranch: 'main', verifyCommand: '' });
      expect(r.statusCode).toBe(200);
      const t = r.json as { id: string; workspaceId: string };
      tasks.push(t);
      const ws = ((await call('GET', '/api/workspaces')).json as Array<{ id: string; path: string }>).find((w) => w.id === t.workspaceId)!;
      writeFileSync(join(ws.path, `f${i}.txt`), `${i}\n`);
      await stopTaskAgents(call, t.workspaceId);
    }
    const failures: string[] = [];
    let polling = true;
    const poller = (async () => {
      while (polling) {
        for (const t of tasks) {
          for (const u of [`/api/tasks/${t.id}`, `/api/workspaces/${t.workspaceId}/changes`]) {
            const r = await call('GET', u);
            if (r.statusCode >= 500 || JSON.stringify(r.json).includes('index.lock')) failures.push(`${u} ${r.statusCode} ${JSON.stringify(r.json).slice(0, 120)}`);
          }
        }
        await sleep(100);
      }
    })();
    for (let i = 0; i < tasks.length; i += 5) {
      const res = await Promise.all(
        tasks.slice(i, i + 5).map(async (t) => {
          await call('POST', `/api/tasks/${t.id}/verify`, {});
          return call('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true });
        }),
      );
      for (const r of res) {
        if (r.statusCode !== 200 || JSON.stringify(r.json).includes('index.lock')) failures.push(`complete ${r.statusCode} ${JSON.stringify(r.json).slice(0, 120)}`);
      }
    }
    polling = false;
    await poller;
    expect(failures).toEqual([]);
  }, 240_000);
});
