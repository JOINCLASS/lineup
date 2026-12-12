import { describe, expect, test } from 'vitest';
import { withRepoLock } from '../src/server/repoMutex';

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
