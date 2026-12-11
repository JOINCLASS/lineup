// T6: 検索 API とファイル一覧 API
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { ripgrepAvailable, setRipgrepForTest } from '../src/server/search';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  setRipgrepForTest(undefined);
  while (cleanups.length) await cleanups.pop()!();
});

async function start(extra?: (repo: string) => void) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-search-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  g('init', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  writeFileSync(join(repo, '.gitignore'), 'ignored.txt\n');
  writeFileSync(join(repo, 'a.txt'), 'hello World\nsecond line\n');
  mkdirSync(join(repo, 'src'));
  writeFileSync(join(repo, 'src', 'b.ts'), 'const x = "world";\n');
  extra?.(repo);
  g('add', '.');
  g('commit', '-m', 'init');
  writeFileSync(join(repo, 'ignored.txt'), 'world ignored\n');
  const app = await buildApp({ repo });
  await app.listen({ port: 0, host: '127.0.0.1' });
  cleanups.push(() => app.close());
  const port = (app.server.address() as AddressInfo).port;
  const headers = { host: '127.0.0.1:' + port, 'x-workbench': '1' };
  const id = (await app.inject({ url: '/api/workspaces', headers })).json()[0].id as string;
  const search = async (q: string, c?: string) => {
    const url = '/api/workspaces/' + id + '/search?q=' + encodeURIComponent(q) + (c ? '&case=' + c : '');
    const r = await app.inject({ url, headers });
    return { status: r.statusCode, body: r.json() };
  };
  const files = async () => (await app.inject({ url: '/api/workspaces/' + id + '/files', headers })).json();
  return { repo, search, files };
}

describe('検索 API', () => {
  test('ripgrep ありで ファイル・行・該当行が返る', async () => {
    if (!(await ripgrepAvailable())) return; // rg が無い環境では git grep のテストが担う
    const { search } = await start();
    const { body } = await search('second');
    expect(body.engine).toBe('ripgrep');
    expect(body.results).toEqual([{ file: 'a.txt', line: 2, text: 'second line' }]);
  });

  test('ripgrep なしでは git grep にフォールバックする', async () => {
    setRipgrepForTest(false);
    const { search } = await start();
    const { body } = await search('second');
    expect(body.engine).toBe('git-grep');
    expect(body.results).toEqual([{ file: 'a.txt', line: 2, text: 'second line' }]);
  });

  for (const rg of [true, false]) {
    test('case パラメータで大文字小文字の区別が切り替わる (rg=' + rg + ')', async () => {
      if (rg && !(await ripgrepAvailable())) return;
      setRipgrepForTest(rg);
      const { search } = await start();
      const names = async (c?: string) => (await search('world', c)).body.results.map((r: { file: string }) => r.file).sort();
      expect(await names()).toEqual(['a.txt', 'src/b.ts']); // 既定は区別しない
      expect(await names('false')).toEqual(['a.txt', 'src/b.ts']);
      expect(await names('true')).toEqual(['src/b.ts']);
    });
  }

  test('500 件超で truncated が true になる', async () => {
    setRipgrepForTest(false);
    const { search } = await start((repo) => writeFileSync(join(repo, 'big.txt'), 'needle\n'.repeat(700)));
    const { body } = await search('needle');
    expect(body.results).toHaveLength(500);
    expect(body.truncated).toBe(true);
    expect((await search('second')).body.truncated).toBe(false);
  });

  test('クエリはシェル展開されない', async () => {
    const { repo, search } = await start();
    for (const q of ['; touch pwned', '$(touch pwned)', '`touch pwned`', '-e', '--files']) {
      const r = await search(q);
      expect(r.status).toBe(200);
      expect(r.body.results).toEqual([]);
    }
    expect(existsSync(join(repo, 'pwned'))).toBe(false);
  });

  test('空クエリは 400', async () => {
    const { search } = await start();
    expect((await search('')).status).toBe(400);
  });
});

describe('ファイル一覧 API', () => {
  test('.git 配下と git 管理外の無視対象を含まない', async () => {
    const { files } = await start();
    const list: string[] = (await files()).files;
    expect(list).toContain('a.txt');
    expect(list).toContain('src/b.ts');
    expect(list.some((f) => f === '.git' || f.startsWith('.git/'))).toBe(false);
    expect(list).not.toContain('ignored.txt');
  });
});
