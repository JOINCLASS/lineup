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
});
