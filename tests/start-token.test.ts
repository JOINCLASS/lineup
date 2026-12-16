// 起動時のトークン: dev でもランダム生成され、表示する URL（openUrl。main.ts がそのまま出力する）に付く。
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { startServer, type Started } from '../src/server/start';

const started: Started[] = [];
afterEach(async () => {
  while (started.length) await started.pop()!.close();
});

function makeRepo(): string {
  const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-tok-'))), 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hi\n');
  git('add', '.');
  git('commit', '-m', 'init');
  return repo;
}

async function boot(env: Record<string, string | undefined>) {
  if (!('WORKBENCH_CONFIG_DIR' in env)) env = { ...env, WORKBENCH_CONFIG_DIR: mkdtempSync(join(tmpdir(), 'wb-cfg-')) };
  const saved = { ...process.env };
  Object.assign(process.env, env);
  for (const k of Object.keys(env)) if (env[k] === undefined) delete process.env[k];
  try {
    const s = await startServer({ repo: makeRepo(), port: 0, dev: true });
    started.push(s);
    return s;
  } finally {
    process.env = saved;
  }
}

describe('dev サーバーの起動', () => {
  test('既定ではランダムなトークンを生成し、表示 URL に付ける。トークン無しは 401', async () => {
    const s = await boot({ WORKBENCH_TOKEN: undefined, WORKBENCH_DEV_NO_TOKEN: undefined });
    expect(s.token).toMatch(/^[0-9a-f]{32,}$/);
    expect(s.openUrl).toBe(`http://127.0.0.1:${s.port}/?token=${s.token}`);
    const headers = { host: `127.0.0.1:${s.port}` };
    expect((await s.app.inject({ url: '/api/repo', headers })).statusCode).toBe(401);
    expect((await s.app.inject({ url: `/api/repo?token=${s.token}`, headers })).statusCode).toBe(200);
  }, 30_000);

  test('WORKBENCH_TOKEN があればそれを使う', async () => {
    const s = await boot({ WORKBENCH_TOKEN: 'fixed-token', WORKBENCH_DEV_NO_TOKEN: undefined });
    expect(s.token).toBe('fixed-token');
    expect(s.openUrl).toContain('?token=fixed-token');
  }, 30_000);

  test('WORKBENCH_DEV_NO_TOKEN=1 のときだけトークン無し（URL にも付かない）', async () => {
    const s = await boot({ WORKBENCH_TOKEN: undefined, WORKBENCH_DEV_NO_TOKEN: '1' });
    expect(s.token).toBeUndefined();
    expect(s.openUrl).toBe(`http://127.0.0.1:${s.port}/`);
    const headers = { host: `127.0.0.1:${s.port}` };
    expect((await s.app.inject({ url: '/api/repo', headers })).statusCode).toBe(200);
    expect((await s.app.inject({ url: '/api/repo', headers: { host: 'evil.example:80' } })).statusCode).toBe(403);
  }, 30_000);
});

describe('トークンの永続化', () => {
  const NO = { WORKBENCH_TOKEN: undefined, WORKBENCH_DEV_NO_TOKEN: undefined };
  const newDir = () => join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-cfgd-'))), 'ai-workbench');
  const mode = (p: string) => statSync(p).mode & 0o777;

  test('初回起動でトークンファイルが 600（親ディレクトリ 700）で作られ、再起動後も同じトークン', async () => {
    const dir = newDir();
    const a = await boot({ ...NO, WORKBENCH_CONFIG_DIR: dir });
    const file = join(dir, 'token');
    expect(mode(file)).toBe(0o600);
    expect(mode(dir)).toBe(0o700);
    expect(readFileSync(file, 'utf8').trim()).toBe(a.token);
    await started.pop()!.close();
    const b = await boot({ ...NO, WORKBENCH_CONFIG_DIR: dir });
    expect(b.token).toBe(a.token);
  }, 60_000);

  test('保存しない設定では再起動でトークンが変わり、ファイルが削除される', async () => {
    const dir = newDir();
    const a = await boot({ ...NO, WORKBENCH_CONFIG_DIR: dir });
    expect(existsSync(join(dir, 'token'))).toBe(true);
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ persistToken: false }));
    await started.pop()!.close();
    const b = await boot({ ...NO, WORKBENCH_CONFIG_DIR: dir });
    expect(b.token).not.toBe(a.token);
    expect(existsSync(join(dir, 'token'))).toBe(false);
    await started.pop()!.close();
    const c = await boot({ ...NO, WORKBENCH_CONFIG_DIR: dir });
    expect(c.token).not.toBe(b.token);
    expect(existsSync(join(dir, 'token'))).toBe(false);
  }, 60_000);

  test('権限 644 のファイルは再生成され 600 で書き直される', async () => {
    const dir = newDir();
    mkdirSync(dir, { recursive: true });
    const file = join(dir, 'token');
    const old = 'a'.repeat(48);
    writeFileSync(file, old + '\n');
    chmodSync(file, 0o644);
    const s = await boot({ ...NO, WORKBENCH_CONFIG_DIR: dir });
    expect(s.token).not.toBe(old);
    expect(mode(file)).toBe(0o600);
    expect(readFileSync(file, 'utf8').trim()).toBe(s.token);
  }, 30_000);

  test.each([['空', ''], ['空白のみ', '  \n'], ['破損', 'not a token!!']])('%sのファイルは再生成される', async (_n, body) => {
    const dir = newDir();
    mkdirSync(dir, { recursive: true });
    const file = join(dir, 'token');
    writeFileSync(file, body, { mode: 0o600 });
    const s = await boot({ ...NO, WORKBENCH_CONFIG_DIR: dir });
    expect(s.token).toMatch(/^[0-9a-f]{32,}$/);
    expect(readFileSync(file, 'utf8').trim()).toBe(s.token);
    expect(mode(file)).toBe(0o600);
  }, 30_000);

  test('トークンはログにも API 応答にも出ない', async () => {
    const logs: string[] = [];
    const restore = (['log', 'info', 'warn', 'error'] as const).map((k) => {
      const orig = console[k];
      console[k] = (...a: unknown[]) => void logs.push(a.join(' '));
      return () => (console[k] = orig);
    });
    let s: Started;
    try {
      s = await boot(NO);
    } finally {
      restore.forEach((r) => r());
    }
    expect(logs.join('\n')).not.toContain(s.token!);
    const res = await s.app.inject({ url: `/api/repo?token=${s.token}`, headers: { host: `127.0.0.1:${s.port}` } });
    expect(res.body).not.toContain(s.token!);
    expect(JSON.stringify(res.headers)).not.toContain(s.token!);
  }, 30_000);
  test('「//」で始まるパスでもサーバが止まらず応答する（以前は URL の解釈で例外になり応答が返らなかった）', async () => {
    const s = await boot({ WORKBENCH_TOKEN: undefined, WORKBENCH_DEV_NO_TOKEN: undefined });
    const res = await fetch(`http://127.0.0.1:${s.port}//?token=${s.token}`, { signal: AbortSignal.timeout(5000) });
    expect(res.status).toBeLessThan(500);
  }, 30_000);
});
