// FR-5: ファイル監視の購読制と gitignore 尊重
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { WatchManager, listWatchTargets } from '../src/server/watch';

const managers: WatchManager[] = [];
afterEach(() => {
  while (managers.length) managers.pop()!.close();
});
const mk = () => {
  const m = new WatchManager(() => {});
  managers.push(m);
  return m;
};
const tmp = () => realpathSync(mkdtempSync(join(tmpdir(), 'wb-watch-')));

function gitRepo(): string {
  const repo = tmp();
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  writeFileSync(join(repo, '.gitignore'), 'ignored/\n');
  writeFileSync(join(repo, 'a.txt'), 'a');
  writeFileSync(join(repo, 'b.txt'), 'b');
  git('add', '.');
  return repo;
}

describe('監視対象の列挙', () => {
  test('gitignore 対象 2 万ファイルを置いても追跡対象のみになる', async () => {
    const repo = gitRepo();
    mkdirSync(join(repo, 'ignored'));
    for (let i = 0; i < 20000; i++) writeFileSync(join(repo, 'ignored', `f${i}`), '');
    const t = await listWatchTargets(repo);
    expect(t.sort()).toEqual(['.gitignore', 'a.txt', 'b.txt']);
  }, 60_000);

  test('非 git ディレクトリでは node_modules と .git を除外して監視する', async () => {
    const dir = tmp();
    mkdirSync(join(dir, 'node_modules'));
    mkdirSync(join(dir, '.git'));
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'node_modules', 'x.js'), '');
    writeFileSync(join(dir, '.git', 'HEAD'), '');
    writeFileSync(join(dir, 'src', 'm.ts'), '');
    writeFileSync(join(dir, 'top.txt'), '');
    expect((await listWatchTargets(dir)).sort()).toEqual(['src/m.ts', 'top.txt']);
  });
});

describe('購読カウント', () => {
  test('画面もプロセスも無い作業場は監視されない', () => {
    const m = mk();
    expect(m.watchedCount()).toBe(0);
    expect(m.isWatching('w1')).toBe(false);
  });

  test('画面購読またはプロセス起動で監視が始まる', async () => {
    const repo = gitRepo();
    const m = mk();
    await m.acquire('w1', repo);
    expect(m.isWatching('w1')).toBe(true);
    await m.acquire('w2', repo);
    expect(m.watchedCount()).toBe(2);
  });

  test('購読がすべて無くなると監視が止まる', async () => {
    const repo = gitRepo();
    const m = mk();
    await m.acquire('w1', repo);
    await m.acquire('w1', repo);
    m.release('w1');
    expect(m.isWatching('w1')).toBe(true);
    m.release('w1');
    expect(m.isWatching('w1')).toBe(false);
    expect(m.watchedCount()).toBe(0);
  });

  test('変更が通知される', async () => {
    const repo = gitRepo();
    const got: string[] = [];
    const m = new WatchManager((_id, paths) => got.push(...paths));
    managers.push(m);
    await m.acquire('w1', repo);
    await new Promise((r) => setTimeout(r, 100));
    writeFileSync(join(repo, 'a.txt'), 'changed!');
    const t = Date.now();
    while (!got.includes('a.txt') && Date.now() - t < 4000) await new Promise((r) => setTimeout(r, 25));
    expect(got).toContain('a.txt');
  });
});
