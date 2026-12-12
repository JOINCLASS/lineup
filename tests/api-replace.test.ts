// T2: 一括置換のプレビュー API と適用 API
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function start(setup?: (repo: string) => void) {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-replace-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  g('init', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  writeFileSync(join(repo, 'a.txt'), 'foo one\nbar\nfoo two foo\n');
  writeFileSync(join(repo, 'b.txt'), 'foo b\n');
  writeFileSync(join(repo, 'c.txt'), 'foo c\n');
  setup?.(repo);
  g('add', '.');
  g('commit', '-m', 'init');
  const app = await buildApp({ repo });
  await app.listen({ port: 0, host: '127.0.0.1' });
  cleanups.push(() => app.close());
  const port = (app.server.address() as AddressInfo).port;
  const headers = { host: '127.0.0.1:' + port, 'x-workbench': '1' };
  const id = (await app.inject({ url: '/api/workspaces', headers })).json()[0].id as string;
  const post = async (path: string, body: unknown) => {
    const r = await app.inject({ method: 'POST', url: `/api/workspaces/${id}/replace/${path}`, headers, payload: body as object });
    return { status: r.statusCode, body: r.json() };
  };
  const read = (f: string) => readFileSync(join(repo, f), 'utf8');
  return { repo, post, read };
}

const preview = (t: Awaited<ReturnType<typeof start>>) => t.post('preview', { q: 'foo', replace: 'baz' });

describe('一括置換', () => {
  test('プレビューはファイルを変更せず置換前後の行と版を返す', async () => {
    const t = await start();
    const r = await preview(t);
    expect(r.status).toBe(200);
    expect(r.body.truncated).toBe(false);
    const a = r.body.files.find((f: { file: string }) => f.file === 'a.txt');
    expect(a.version).toMatch(/^[0-9a-f]{40}$/);
    expect(a.matches).toEqual([
      { line: 1, before: 'foo one', after: 'baz one' },
      { line: 3, before: 'foo two foo', after: 'baz two baz' },
    ]);
    expect(t.read('a.txt')).toBe('foo one\nbar\nfoo two foo\n');
    expect(t.read('b.txt')).toBe('foo b\n');
  });

  test('プレビューは既存検索の上限を超えると切り詰めを明示する', async () => {
    const t = await start((repo) => writeFileSync(join(repo, 'big.txt'), 'foo\n'.repeat(600)));
    const r = await preview(t);
    expect(r.body.truncated).toBe(true);
  });

  test('版が一致するファイルは書き換わり、不一致は 409 で書き換わらない（部分成功）', async () => {
    const t = await start();
    const p = await preview(t);
    const ver = (f: string) => p.body.files.find((x: { file: string }) => x.file === f).version;
    writeFileSync(join(t.repo, 'b.txt'), 'foo b changed\n');
    const r = await t.post('apply', {
      q: 'foo',
      replace: 'baz',
      files: [
        { path: 'a.txt', version: ver('a.txt') },
        { path: 'b.txt', version: ver('b.txt') },
      ],
    });
    expect(r.status).toBe(200);
    const by = Object.fromEntries(r.body.results.map((x: { path: string }) => [x.path, x]));
    expect(by['a.txt'].status).toBe(200);
    expect(by['b.txt'].status).toBe(409);
    expect(t.read('a.txt')).toBe('baz one\nbar\nbaz two baz\n');
    expect(t.read('b.txt')).toBe('foo b changed\n');
  });

  test('全ファイルが版不一致なら HTTP も 409', async () => {
    const t = await start();
    const r = await t.post('apply', { q: 'foo', replace: 'baz', files: [{ path: 'b.txt', version: 'stale' }] });
    expect(r.status).toBe(409);
    expect(t.read('b.txt')).toBe('foo b\n');
  });

  test('選ばれなかった対象は変更されない', async () => {
    const t = await start();
    const p = await preview(t);
    const v = p.body.files.find((x: { file: string }) => x.file === 'a.txt').version;
    await t.post('apply', { q: 'foo', replace: 'baz', files: [{ path: 'a.txt', version: v }] });
    expect(t.read('b.txt')).toBe('foo b\n');
    expect(t.read('c.txt')).toBe('foo c\n');
  });

  test('一致箇所（行）単位の選択で選んだ箇所だけが置換される', async () => {
    const t = await start();
    const p = await preview(t);
    const v = p.body.files.find((x: { file: string }) => x.file === 'a.txt').version;
    const r = await t.post('apply', { q: 'foo', replace: 'baz', files: [{ path: 'a.txt', version: v, lines: [3] }] });
    expect(r.body.results[0].replaced).toBe(1);
    expect(t.read('a.txt')).toBe('foo one\nbar\nbaz two baz\n');
  });

  test('リポジトリ外パスと .git 配下は拒否され何も書かれない', async () => {
    const t = await start();
    const p = await preview(t);
    const v = p.body.files.find((x: { file: string }) => x.file === 'a.txt').version;
    for (const bad of ['../outside.txt', '.git/config', '/etc/passwd']) {
      const r = await t.post('apply', { q: 'foo', replace: 'baz', files: [{ path: 'a.txt', version: v }, { path: bad, version: 'x' }] });
      expect(r.status, bad).toBeGreaterThanOrEqual(400);
      expect(r.status, bad).not.toBe(409);
      expect(t.read('a.txt'), bad).toBe('foo one\nbar\nfoo two foo\n');
    }
  });
});
