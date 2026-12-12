// T1: hunk 単位の stage / unstage API
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { repoKey, withRepoLock } from '../src/server/repoMutex';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

const lines = (n: number, edit: Record<number, string> = {}) =>
  Array.from({ length: n }, (_, i) => edit[i + 1] ?? 'line' + (i + 1)).join('\n') + '\n';

async function start() {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wb-hunk-')));
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' });
  g('init', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  writeFileSync(join(repo, 'a.txt'), lines(40));
  writeFileSync(join(repo, 'b.txt'), 'b\n');
  writeFileSync(join(repo, 'bin.dat'), Buffer.from([0, 1, 2, 3]));
  g('add', '.');
  g('commit', '-m', 'init');
  const app = await buildApp({ repo });
  await app.listen({ port: 0, host: '127.0.0.1' });
  cleanups.push(() => app.close());
  const port = (app.server.address() as AddressInfo).port;
  const headers = { host: '127.0.0.1:' + port, 'x-workbench': '1' };
  const id = (await app.inject({ url: '/api/workspaces', headers })).json()[0].id as string;
  const url = '/api/workspaces/' + id + '/hunk';
  const post = (payload: unknown, h: Record<string, string> = headers) => app.inject({ method: 'POST', url, headers: h, payload: payload as object });
  /** 差分 API の出力から 1 ファイル分を取り、ヘッダー + hunk ごとのパッチ本文に分割する */
  const hunks = async (path: string) => {
    const text = (await app.inject({ url: '/api/workspaces/' + id + '/diff', headers })).json().text as string;
    const d = text.split(/^(?=diff --git )/m).find((s) => s.includes(' b/' + path + '\n')) ?? '';
    const [head, ...rest] = d.split(/^(?=@@ )/m);
    return rest.map((h) => head + h);
  };
  return { repo, g, post, hunks, headers };
}

describe('hunk 単位の stage / unstage', () => {
  test('複数 hunk のうち 1 つだけ stage でき、unstage で戻る', async () => {
    const t = await start();
    writeFileSync(join(t.repo, 'a.txt'), lines(40, { 2: 'X2', 38: 'X38' }));
    const hs = await t.hunks('a.txt');
    expect(hs.length).toBe(2);
    const r = await t.post({ path: 'a.txt', patch: hs[0], op: 'stage' });
    expect(r.statusCode).toBe(200);
    const cached = t.g('diff', '--cached');
    expect(cached).toContain('+X2');
    expect(cached).not.toContain('+X38');
    expect(t.g('diff')).toContain('+X38');
    // stage 済みの hunk を unstage（index の差分をそのままパッチとして渡す）
    const patch = t.g('diff', '--cached', '--no-color');
    expect((await t.post({ path: 'a.txt', patch, op: 'unstage' })).statusCode).toBe(200);
    expect(t.g('diff', '--cached')).toBe('');
    expect(t.g('diff')).toContain('+X2');
  });

  test('本文が `-- ` / `++ ` で始まる行（SQL コメント等）の hunk も stage できる', async () => {
    const t = await start();
    writeFileSync(join(t.repo, 'q.sql'), '-- old comment\nselect 1;\n');
    t.g('add', 'q.sql');
    t.g('commit', '-m', 'sql');
    writeFileSync(join(t.repo, 'q.sql'), '++ new\nselect 1;\n');
    const hs = await t.hunks('q.sql');
    expect(hs.length).toBe(1);
    expect(hs[0]).toContain('\n--- old comment');
    expect(hs[0]).toContain('\n+++ new');
    expect((await t.post({ path: 'q.sql', patch: hs[0], op: 'stage' })).statusCode).toBe(200);
    expect(t.g('diff', '--cached')).toContain('+++ new');
  });

  test('他ファイルを含むパッチは拒否される', async () => {
    const t = await start();
    writeFileSync(join(t.repo, 'a.txt'), lines(40, { 2: 'X2' }));
    writeFileSync(join(t.repo, 'b.txt'), 'bb\n');
    const pa = (await t.hunks('a.txt'))[0];
    const pb = (await t.hunks('b.txt'))[0];
    expect((await t.post({ path: 'a.txt', patch: pa + pb, op: 'stage' })).statusCode).toBe(400);
    expect((await t.post({ path: 'a.txt', patch: pb, op: 'stage' })).statusCode).toBe(400);
    expect(t.g('diff', '--cached')).toBe('');
  });

  test('リポジトリ外パスと .git 配下は拒否される', async () => {
    const t = await start();
    for (const path of ['../out.txt', '/etc/passwd', '.git/config']) {
      const p = 'diff --git a/' + path + ' b/' + path + '\n--- a/' + path + '\n+++ b/' + path + '\n@@ -1 +1 @@\n-a\n+b\n';
      const r = await t.post({ path, patch: p, op: 'stage' });
      expect(r.statusCode, path).toBeGreaterThanOrEqual(400);
      expect(r.statusCode, path).toBeLessThan(500);
    }
  });

  test('untracked ファイルとバイナリは対象外', async () => {
    const t = await start();
    writeFileSync(join(t.repo, 'new.txt'), 'n\n');
    const np = 'diff --git a/new.txt b/new.txt\nnew file mode 100644\n--- /dev/null\n+++ b/new.txt\n@@ -0,0 +1 @@\n+n\n';
    expect((await t.post({ path: 'new.txt', patch: np, op: 'stage' })).statusCode).toBe(409);
    writeFileSync(join(t.repo, 'bin.dat'), Buffer.from([0, 9, 9, 9]));
    const bp = 'diff --git a/bin.dat b/bin.dat\nindex 1..2 100644\nBinary files a/bin.dat and b/bin.dat differ\n';
    expect((await t.post({ path: 'bin.dat', patch: bp, op: 'stage' })).statusCode).toBe(400);
    expect(t.g('diff', '--cached')).toBe('');
  });

  test('作業ツリーに無い内容の hunk を stage に送ると 409 で index は変わらない', async () => {
    const t = await start();
    writeFileSync(join(t.repo, 'a.txt'), lines(40, { 2: 'X2' }));
    const [hunk] = await t.hunks('a.txt');
    const forged = hunk.replace('+X2', '+FORGED');
    const r = await t.post({ path: 'a.txt', patch: forged, op: 'stage' });
    expect(r.statusCode).toBe(409);
    expect(typeof (r.json().reason ?? r.json().error)).toBe('string');
    expect(t.g('diff', '--cached')).toBe('');
  });

  test('index に無い内容の hunk を unstage に送ると 409', async () => {
    const t = await start();
    writeFileSync(join(t.repo, 'a.txt'), lines(40, { 2: 'X2' }));
    const [hunk] = await t.hunks('a.txt');
    // 未 stage の hunk を unstage に送る
    const r = await t.post({ path: 'a.txt', patch: hunk, op: 'unstage' });
    expect(r.statusCode).toBe(409);
    expect(t.g('diff', '--cached')).toBe('');
  });

  test('old mode / new mode を含むパッチは 409 で拒否されモードは変わらない', async () => {
    const t = await start();
    writeFileSync(join(t.repo, 'a.txt'), lines(40, { 2: 'X2' }));
    const [hunk] = await t.hunks('a.txt');
    const p = hunk.replace('index ', 'old mode 100644\nnew mode 100755\nindex ');
    expect(p).toContain('new mode 100755');
    const r = await t.post({ path: 'a.txt', patch: p, op: 'stage' });
    expect(r.statusCode).toBe(409);
    expect(t.g('diff', '--cached')).toBe('');
    expect(t.g('ls-files', '-s', 'a.txt')).toContain('100644');
  });

  test.each(['new file mode 100644', 'deleted file mode 100644', 'rename from a.txt', 'rename to c.txt', 'copy from a.txt', 'similarity index 90%', 'GIT binary patch'])(
    '同種のヘッダ「%s」も 409 で拒否される',
    async (header) => {
      const t = await start();
      writeFileSync(join(t.repo, 'a.txt'), lines(40, { 2: 'X2' }));
      const [hunk] = await t.hunks('a.txt');
      const p = hunk.replace('index ', header + '\nindex ');
      expect((await t.post({ path: 'a.txt', patch: p, op: 'stage' })).statusCode).toBe(409);
      expect(t.g('diff', '--cached')).toBe('');
    },
  );

  test('リポジトリ単位のミューテックスを通る', async () => {
    const t = await start();
    writeFileSync(join(t.repo, 'a.txt'), lines(40, { 2: 'X2' }));
    const patch = (await t.hunks('a.txt'))[0];
    let release!: () => void;
    const held = withRepoLock(await repoKey(t.repo), () => new Promise<void>((r) => (release = r)));
    let done = false;
    const p = t.post({ path: 'a.txt', patch, op: 'stage' }).then((r) => ((done = true), r));
    await new Promise((r) => setTimeout(r, 300));
    expect(done).toBe(false);
    expect(t.g('diff', '--cached')).toBe('');
    release();
    await held;
    expect((await p).statusCode).toBe(200);
    expect(t.g('diff', '--cached')).toContain('+X2');
  });

  test('X-Workbench なしの要求は拒否される', async () => {
    const t = await start();
    writeFileSync(join(t.repo, 'a.txt'), lines(40, { 2: 'X2' }));
    const patch = (await t.hunks('a.txt'))[0];
    const r = await t.post({ path: 'a.txt', patch, op: 'stage' }, { host: t.headers.host });
    expect(r.statusCode).toBe(403);
    expect(t.g('diff', '--cached')).toBe('');
  });
});
