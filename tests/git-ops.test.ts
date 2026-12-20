// T1: 作業場の git 操作（stage/unstage/commit/diff/merge）
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, test } from 'vitest';
import { commit, diff, diffStat, merge, stage, stagedFiles, unstage } from '../src/server/gitOps';

const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });
let repo: string;
beforeEach(() => {
  repo = realpathSync(mkdtempSync(join(tmpdir(), 'gitops-')));
  g(repo, 'init', '-q', '-b', 'main');
  g(repo, 'config', 'user.email', 't@example.com');
  g(repo, 'config', 'user.name', 't');
  g(repo, 'config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  g(repo, 'add', '.');
  g(repo, 'commit', '-qm', 'init');
});
const count = () => Number(g(repo, 'rev-list', '--count', 'HEAD').trim());

describe('stage / unstage / commit', () => {
  test('指定ファイルだけがインデックスに出入りする', async () => {
    writeFileSync(join(repo, 'x.txt'), 'x');
    writeFileSync(join(repo, 'y.txt'), 'y');
    await stage(repo, ['x.txt']);
    expect(await stagedFiles(repo)).toEqual(['x.txt']);
    await stage(repo, ['y.txt']);
    await unstage(repo, ['x.txt']);
    expect(await stagedFiles(repo)).toEqual(['y.txt']);
  });
  test('空メッセージの commit は拒否', async () => {
    writeFileSync(join(repo, 'x.txt'), 'x');
    await stage(repo, ['x.txt']);
    await expect(commit(repo, '  ')).rejects.toThrow();
    expect(count()).toBe(1);
  });
  test('commit で履歴が 1 件増える', async () => {
    writeFileSync(join(repo, 'x.txt'), 'x');
    await stage(repo, ['x.txt']);
    await commit(repo, 'add x');
    expect(count()).toBe(2);
  });
  test('複数行メッセージの改行（空行・本文）が保たれる', async () => {
    writeFileSync(join(repo, 'x.txt'), 'x');
    await stage(repo, ['x.txt']);
    await commit(repo, '件名\n\n本文 1 行目\n本文 2 行目');
    expect(g(repo, 'log', '-1', '--format=%B').trimEnd()).toBe('件名\n\n本文 1 行目\n本文 2 行目');
  });
  test('# で始まる行も落とさない', async () => {
    writeFileSync(join(repo, 'x.txt'), 'x');
    await stage(repo, ['x.txt']);
    await commit(repo, 'subj\n\n# heading');
    expect(g(repo, 'log', '-1', '--format=%B').trimEnd()).toBe('subj\n\n# heading');
  });
  test('リポジトリ外や .git 配下は拒否', async () => {
    await expect(stage(repo, ['../out.txt'])).rejects.toThrow();
    await expect(stage(repo, ['/etc/passwd'])).rejects.toThrow();
    await expect(stage(repo, ['.git/config'])).rejects.toThrow();
    await expect(unstage(repo, ['.git/HEAD'])).rejects.toThrow();
  });
});

describe('diff', () => {
  test('未コミット変更を含み、上限超過は省略を明示', async () => {
    writeFileSync(join(repo, 'a.txt'), 'a\nb\n');
    writeFileSync(join(repo, 'new.txt'), 'n\n');
    const d = await diff(repo);
    expect(d.text).toContain('+b');
    expect(d.text).toContain('new.txt');
    expect(d.truncated).toBe(false);
    writeFileSync(join(repo, 'a.txt'), Array.from({ length: 50 }, (_, i) => `l${i}`).join('\n'));
    const t = await diff(repo, { maxLines: 5 });
    expect(t.truncated).toBe(true);
    expect(t.text).toContain('省略');
  });
  test('base 指定で元ブランチとの差分を取れる', async () => {
    g(repo, 'checkout', '-qb', 'f');
    writeFileSync(join(repo, 'c.txt'), 'c\n');
    g(repo, 'add', '.');
    g(repo, 'commit', '-qm', 'c');
    writeFileSync(join(repo, 'u.txt'), 'u\n');
    const d = await diff(repo, { base: 'main' });
    expect(d.text).toContain('c.txt');
    expect(d.text).toContain('u.txt');
  });
});

describe('merge', () => {
  const feature = (file: string, body: string) => {
    g(repo, 'checkout', '-qb', 'feat');
    writeFileSync(join(repo, file), body);
    g(repo, 'add', '.');
    g(repo, 'commit', '-qm', 'feat');
    g(repo, 'checkout', '-q', 'main');
  };
  const mainCommit = (file: string, body: string) => {
    writeFileSync(join(repo, file), body);
    g(repo, 'add', '.');
    g(repo, 'commit', '-qm', 'm');
  };
  test('ff で merge できる', async () => {
    feature('f.txt', 'f\n');
    const r = await merge(repo, 'feat', 'ff');
    expect(r.ok).toBe(true);
    expect(g(repo, 'rev-list', '--merges', '--count', 'HEAD').trim()).toBe('0');
    expect(g(repo, 'log', '-1', '--format=%s').trim()).toBe('feat');
  });
  test('merge commit で merge できる', async () => {
    feature('f.txt', 'f\n');
    mainCommit('m.txt', 'm\n');
    const r = await merge(repo, 'feat', 'merge');
    expect(r.ok).toBe(true);
    expect(g(repo, 'rev-list', '--merges', '--count', 'HEAD').trim()).toBe('1');
  });
  test('ff 不可なら ff モードは失敗し clean のまま', async () => {
    feature('f.txt', 'f\n');
    mainCommit('m.txt', 'm\n');
    const r = await merge(repo, 'feat', 'ff');
    expect(r.ok).toBe(false);
    expect(g(repo, 'status', '--porcelain').trim()).toBe('');
  });
  test('衝突時は中止され衝突ファイルを返し clean に戻る', async () => {
    feature('a.txt', 'feat\n');
    mainCommit('a.txt', 'main\n');
    const r = await merge(repo, 'feat', 'merge');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.conflicts).toEqual(['a.txt']);
    expect(g(repo, 'status', '--porcelain').trim()).toBe('');
    expect(() => g(repo, 'rev-parse', '-q', '--verify', 'MERGE_HEAD')).toThrow();
  });
});

describe('--literal-pathspecs', () => {
  test('* を含む名前だけを stage でき、他は巻き込まれない', async () => {
    writeFileSync(join(repo, '*.txt'), 's');
    writeFileSync(join(repo, 'other.txt'), 'o');
    await stage(repo, ['*.txt']);
    expect(await stagedFiles(repo)).toEqual(['*.txt']);
  });
  test(':(top)x という名前のファイルだけを stage できる', async () => {
    writeFileSync(join(repo, ':(top)x'), 's');
    writeFileSync(join(repo, 'x'), 'o');
    await stage(repo, [':(top)x']);
    expect(await stagedFiles(repo)).toEqual([':(top)x']);
  });
  test('git add 系の呼び出しはすべて --literal-pathspecs を付ける', () => {
    const src = readFileSync(join(__dirname, '../src/server/gitOps.ts'), 'utf8');
    const adds = src.split('\n').filter((l) => l.includes("'add'"));
    expect(adds.length).toBeGreaterThan(0);
    for (const l of adds) expect(l).toContain('--literal-pathspecs');
  });
});

describe('diffStat（一覧の変更量）', () => {
  test('untracked ファイルも変更量に数える', async () => {
    writeFileSync(join(repo, 'new.txt'), '1\n2\n3\n');
    expect(await diffStat(repo, 'main')).toEqual({ files: 1, added: 3, deleted: 0 });
  });
  test('Base branch が進んでも Base 側の変更を削除として数えない', async () => {
    g(repo, 'switch', '-q', '-c', 'work');
    writeFileSync(join(repo, 'w.txt'), 'w\n');
    g(repo, 'add', '.');
    g(repo, 'commit', '-qm', 'work');
    g(repo, 'switch', '-q', 'main');
    writeFileSync(join(repo, 'b.txt'), '1\n2\n3\n4\n');
    g(repo, 'add', '.');
    g(repo, 'commit', '-qm', 'base advanced');
    g(repo, 'switch', '-q', 'work');
    expect(await diffStat(repo, 'main')).toEqual({ files: 1, added: 1, deleted: 0 });
  });
});
