import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { repoKey, withRepoLock } from '../src/server/repoMutex';
import { Workspaces } from '../src/server/workspaces';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('リポジトリ単位のミューテックス', () => {
  test('同一リポジトリの操作は重ならず順番に実行される', async () => {
    const log: string[] = [];
    const op = (name: string, ms: number) =>
      withRepoLock('/repo/a', async () => {
        log.push('start ' + name);
        await sleep(ms);
        log.push('end ' + name);
      });
    await Promise.all([op('1', 30), op('2', 5), op('3', 1)]);
    expect(log).toEqual(['start 1', 'end 1', 'start 2', 'end 2', 'start 3', 'end 3']);
  });

  test('別リポジトリの操作は並行して進む', async () => {
    const log: string[] = [];
    const op = (key: string, ms: number) =>
      withRepoLock(key, async () => {
        log.push('start ' + key);
        await sleep(ms);
        log.push('end ' + key);
      });
    await Promise.all([op('/repo/a', 30), op('/repo/b', 5)]);
    expect(log).toEqual(['start /repo/a', 'start /repo/b', 'end /repo/b', 'end /repo/a']);
  });

  test('例外が起きてもロックが解放され次の操作が実行できる', async () => {
    await expect(
      withRepoLock('/repo/c', async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    await expect(withRepoLock('/repo/c', async () => 'ok')).resolves.toBe('ok');
  });

  test('待機がタイムアウトするとエラーになり、その操作は実行されない', async () => {
    let ran = false;
    const slow = withRepoLock('/repo/d', () => sleep(100));
    await expect(
      withRepoLock(
        '/repo/d',
        async () => {
          ran = true;
        },
        { timeoutMs: 20 },
      ),
    ).rejects.toThrow(/タイムアウト/);
    await slow;
    expect(ran).toBe(false);
    await expect(withRepoLock('/repo/d', async () => 'next')).resolves.toBe('next');
  });

  test('タイムアウトした操作の後ろの操作は、実行中の先行操作の完了を待つ', async () => {
    const log: string[] = [];
    const first = withRepoLock('/repo/e', async () => {
      log.push('start 1');
      await sleep(100);
      log.push('end 1');
    });
    const second = withRepoLock('/repo/e', async () => void log.push('run 2'), { timeoutMs: 20 });
    const third = withRepoLock('/repo/e', async () => void log.push('run 3'), { timeoutMs: 1000 });
    await expect(second).rejects.toThrow(/タイムアウト/);
    await Promise.all([first, third]);
    expect(log).toEqual(['start 1', 'end 1', 'run 3']);
  });

  test('タイムアウトが連続しても、後続は先行操作の完了後にだけ走る', async () => {
    const log: string[] = [];
    const first = withRepoLock('/repo/f', async () => {
      await sleep(120);
      log.push('end 1');
    });
    const t2 = withRepoLock('/repo/f', async () => void log.push('run 2'), { timeoutMs: 20 });
    const t3 = withRepoLock('/repo/f', async () => void log.push('run 3'), { timeoutMs: 40 });
    const t4 = withRepoLock('/repo/f', async () => void log.push('run 4'), { timeoutMs: 1000 });
    await expect(t2).rejects.toThrow(/タイムアウト/);
    await expect(t3).rejects.toThrow(/タイムアウト/);
    await Promise.all([first, t4]);
    expect(log).toEqual(['end 1', 'run 4']);
  });
});

describe('同名作業場の同時作成（採番）', () => {
  function mkRepo() {
    const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-mutex-')));
    const repo = join(base, 'repo');
    mkdirSync(repo);
    const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
    git('init', '-b', 'main');
    git('config', 'user.email', 't@example.com');
    git('config', 'user.name', 't');
    writeFileSync(join(repo, 'a.txt'), 'x\n');
    git('add', '.');
    git('commit', '-m', 'init');
    return new Workspaces(repo);
  }

  test('同じ短い名前で N 件を並行作成すると全件成功し、ブランチ名・パスがすべて異なる', async () => {
    const wss = mkRepo();
    const N = 6;
    const results = await Promise.all(Array.from({ length: N }, () => wss.createNumbered('feat')));
    expect(results).toHaveLength(N);
    expect(new Set(results.map((w) => w.branch)).size).toBe(N);
    expect(new Set(results.map((w) => w.path)).size).toBe(N);
    expect(results.every((w) => w.branch === 'feat' || w.branch.startsWith('feat-'))).toBe(true);
  });

  test('異なるリポジトリの作成は互いに待たない', async () => {
    const a = mkRepo();
    const b = mkRepo();
    const slow = withRepoLock(await repoKey(a.repo), () => sleep(3000));
    const t0 = Date.now();
    await b.createNumbered('feat');
    expect(Date.now() - t0).toBeLessThan(2500);
    await slow;
  });

  test('ロック内で clone やインストールなど長い処理をしない', () => {
    const src = readFileSync(join(__dirname, '../src/server/workspaces.ts'), 'utf8');
    expect(src).not.toMatch(/\b(clone|npm|install)\b/);
  });
});
