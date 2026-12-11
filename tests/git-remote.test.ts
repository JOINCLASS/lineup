import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, test } from 'vitest';
import { capabilities, createPr, push } from '../src/server/gitRemote';

const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });
const tmp = (p: string) => realpathSync(mkdtempSync(join(tmpdir(), p)));
let repo: string;
beforeEach(() => {
  repo = tmp('gitremote-');
  g(repo, 'init', '-q', '-b', 'main');
  g(repo, 'config', 'user.email', 't@example.com');
  g(repo, 'config', 'user.name', 't');
  g(repo, 'config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  g(repo, 'add', '.');
  g(repo, 'commit', '-qm', 'init');
});

function fakeGh(): string {
  const dir = tmp('fakegh-');
  const p = join(dir, 'gh');
  writeFileSync(p, '#!/bin/sh\nif [ "$1" = "--version" ]; then echo gh; exit 0; fi\necho "ARGS:$*"\n');
  chmodSync(p, 0o755);
  return p;
}

describe('capabilities', () => {
  test('リモートが無いと remote は false', async () => {
    expect((await capabilities(repo, { ghCommand: fakeGh() })).remote).toBe(false);
  });
  test('gh が無いと gh は false', async () => {
    expect((await capabilities(repo, { ghCommand: '/nonexistent/gh-xyz' })).gh).toBe(false);
  });
  test('リモートと gh があれば両方 true', async () => {
    g(repo, 'remote', 'add', 'origin', tmp('bare-'));
    expect(await capabilities(repo, { ghCommand: fakeGh() })).toEqual({ remote: true, gh: true });
  });
});

describe('push', () => {
  test('confirm が true でない push は拒否される', async () => {
    const bare = tmp('bare-');
    g(bare, 'init', '-q', '--bare');
    g(repo, 'remote', 'add', 'origin', bare);
    await expect(push(repo, { confirm: undefined as unknown as boolean })).rejects.toThrow();
    await expect(push(repo, { confirm: 'true' as unknown as boolean })).rejects.toThrow();
    expect(g(bare, 'branch', '--list').trim()).toBe('');
  });
  test('設定されていないリモート（URL・パス）への push は拒否される', async () => {
    const other = tmp('bare-');
    g(other, 'init', '-q', '--bare');
    await expect(push(repo, { confirm: true, remote: other })).rejects.toThrow();
    await expect(push(repo, { confirm: true, remote: 'https://attacker.example/x.git' })).rejects.toThrow();
    expect(g(other, 'branch', '--list').trim()).toBe('');
  });
  test('ローカルの bare リポジトリへ push できる', async () => {
    const bare = tmp('bare-');
    g(bare, 'init', '-q', '--bare');
    g(repo, 'remote', 'add', 'origin', bare);
    await push(repo, { confirm: true });
    expect(g(bare, 'branch', '--list').trim()).toContain('main');
  });
});

describe('createPr', () => {
  const ok = { title: 't', body: 'b', base: 'main', confirm: true };
  test('confirm が true でない PR 作成は拒否される', async () => {
    await expect(createPr(repo, { ...ok, confirm: false }, { ghCommand: fakeGh() })).rejects.toThrow();
  });
  test('PR のタイトルが空なら拒否される', async () => {
    await expect(createPr(repo, { ...ok, title: '  ' }, { ghCommand: fakeGh() })).rejects.toThrow();
  });
  test('base は元ブランチ名で引数配列として gh に渡される', async () => {
    const out = await createPr(repo, ok, { ghCommand: fakeGh() });
    expect(out).toContain('ARGS:pr create --title t --body b --base main');
  });
});
