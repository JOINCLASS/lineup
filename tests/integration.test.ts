// 統合確認: 実際の配線（buildApp）と実 git リポジトリで主要な流れを通す
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { spawnPty } from '../src/server/pty';
import { withDefaults } from './helpers';

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

function makeRepo(): string {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-int-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, '.gitignore'), '.workbench/\n');
  writeFileSync(join(repo, 'README.md'), 'hello\n');
  writeFileSync(
    join(repo, 'workbench.config.json'),
    JSON.stringify({
      agents: [
        { id: 'cat', label: 'Cat', command: 'cat', args: [] },
        { id: 'sh', label: 'Sh', command: 'sh', args: [] },
      ],
    }),
  );
  git('add', '.');
  git('commit', '-m', 'init');
  return repo;
}

async function start(token?: string) {
  const repo = makeRepo();
  const app = withDefaults(await buildApp({ repo, token }));
  cleanups.push(() => app.close());
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  return { app, repo, post };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until<T>(fn: () => Promise<T> | T, ok: (v: T) => boolean): Promise<T> {
  let v = await fn();
  for (let i = 0; i < 60 && !ok(v); i++) {
    await sleep(100);
    v = await fn();
  }
  return v;
}

function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });
}

describe('統合', () => {
  test('作業場作成 → ファイル保存 → 変更一覧と差分に現れる', async () => {
    const { app, post } = await start();
    const ws = (await post('/api/workspaces', { branch: 'feat/one' })).json();
    const put = await app.inject({
      method: 'PUT',
      url: `/api/workspaces/${ws.id}/file`,
      payload: { path: 'README.md', content: 'changed\n' },
    });
    expect(put.statusCode).toBe(200);
    const changes = (await app.inject(`/api/workspaces/${ws.id}/changes`)).json();
    expect(changes.map((c: { path: string }) => c.path)).toContain('README.md');
    const diff = (await app.inject(`/api/workspaces/${ws.id}/diff?path=README.md`)).json();
    expect(JSON.stringify(diff)).toContain('hello');
    expect(JSON.stringify(diff)).toContain('changed');
    const list = (await app.inject('/api/workspaces')).json();
    expect(list.find((w: { id: string }) => w.id === ws.id).changedCount).toBe(1);
  });

  ptyTest('作業場を2つ作り別種別のエージェントを起動 → ダッシュボード API に状態が出る', async () => {
    const { app, post } = await start();
    const a = (await post('/api/workspaces', { branch: 'a' })).json();
    const b = (await post('/api/workspaces', { branch: 'b' })).json();
    const sa = (await post(`/api/workspaces/${a.id}/agents`, { kindId: 'cat' })).json();
    const sb = (await post(`/api/workspaces/${b.id}/agents`, { kindId: 'sh' })).json();
    const all = (await app.inject('/api/agents')).json() as Array<{ id: string; workspaceId: string; kindId: string; status: string }>;
    expect(all.find((x) => x.id === sa.id)).toMatchObject({ workspaceId: a.id, kindId: 'cat' });
    expect(all.find((x) => x.id === sb.id)).toMatchObject({ workspaceId: b.id, kindId: 'sh' });
    expect(['running', 'idle']).toContain(all.find((x) => x.id === sa.id)!.status);
    await post(`/api/agents/${sa.id}/stop`, {});
    await post(`/api/agents/${sb.id}/stop`, {});
  });

  ptyTest('エージェント出力がログファイルに残る', async () => {
    const { app, repo, post } = await start();
    const ws = (await post('/api/workspaces', { branch: 'logs' })).json();
    const s = (await post(`/api/workspaces/${ws.id}/agents`, { kindId: 'cat' })).json();
    await post(`/api/agents/${s.id}/input`, { data: 'log-marker-42\n' });
    const has = () => listFiles(join(repo, '.git', 'workbench', 'logs')).filter((f) => f.endsWith('.log') && readFileSync(f, 'utf8').includes('log-marker-42'));
    const found = await until(has, (l) => l.length > 0);
    expect(found.length).toBeGreaterThan(0);
    await app.inject({ method: 'POST', url: `/api/agents/${s.id}/stop` });
  });

  test('2作業場の比較 API が差分を返す', async () => {
    const { app, post } = await start();
    const a = (await post('/api/workspaces', { branch: 'cmp-a' })).json();
    const b = (await post('/api/workspaces', { branch: 'cmp-b' })).json();
    for (const [ws, file] of [
      [a, 'only-a.txt'],
      [b, 'only-b.txt'],
    ] as const) {
      writeFileSync(join(ws.path, file), `${file}\n`);
      execFileSync('git', ['add', '.'], { cwd: ws.path });
      execFileSync('git', ['commit', '-m', file], { cwd: ws.path, stdio: 'ignore' });
    }
    const cmp = (await app.inject(`/api/compare?left=${a.id}&right=${b.id}`)).json();
    expect(cmp.left.map((f: { path: string }) => f.path)).toEqual(['only-a.txt']);
    expect(cmp.right.map((f: { path: string }) => f.path)).toEqual(['only-b.txt']);
    const file = await app.inject(`/api/compare/file?left=${a.id}&right=${b.id}&path=only-a.txt`);
    expect(file.statusCode).toBe(200);
    expect(JSON.stringify(file.json())).toContain('only-a.txt');
  });

  test('比較: ブランチ名と同名のファイルがあっても ref として扱う', async () => {
    const { app, post } = await start();
    const a = (await post('/api/workspaces', { branch: 'same' })).json();
    const b = (await post('/api/workspaces', { branch: 'other' })).json();
    // 'same' というファイルと 'other' というファイルを両方に置く（ref と path が曖昧になる）
    for (const ws of [a, b]) {
      writeFileSync(join(ws.path, 'same'), `${ws.id}\n`);
      writeFileSync(join(ws.path, 'other'), `${ws.id}\n`);
      execFileSync('git', ['add', '.'], { cwd: ws.path });
      execFileSync('git', ['commit', '-m', 'x'], { cwd: ws.path, stdio: 'ignore' });
    }
    const res = await app.inject(`/api/compare?left=${a.id}&right=${b.id}`);
    expect(res.statusCode).toBe(200);
    expect(res.json().left.map((f: { path: string }) => f.path)).toEqual(['other', 'same']);
    const file = await app.inject(`/api/compare/file?left=${a.id}&right=${b.id}&path=same`);
    expect(file.statusCode).toBe(200);
    expect(file.json().left).toBe(`${a.id}\n`);
  });

  test('比較: - で始まる名前の ref がオプションとして解釈されない', async () => {
    const { app, post } = await start();
    const a = (await post('/api/workspaces', { branch: 'dash-a' })).json();
    const b = (await post('/api/workspaces', { branch: 'dash-b' })).json();
    // git branch では作れない "-x" ブランチを a の作業場に向ける
    execFileSync('git', ['update-ref', 'refs/heads/-x', 'HEAD'], { cwd: a.path });
    execFileSync('git', ['symbolic-ref', 'HEAD', 'refs/heads/-x'], { cwd: a.path });
    writeFileSync(join(a.path, 'dash.txt'), 'dash\n');
    execFileSync('git', ['add', '.'], { cwd: a.path });
    execFileSync('git', ['commit', '-m', 'dash'], { cwd: a.path, stdio: 'ignore' });
    const res = await app.inject(`/api/compare?left=${a.id}&right=${b.id}`);
    expect(res.statusCode).toBe(200);
    expect(res.json().left.map((f: { path: string }) => f.path)).toEqual(['dash.txt']);
    const file = await app.inject(`/api/compare/file?left=${a.id}&right=${b.id}&path=dash.txt`);
    expect(file.statusCode).toBe(200);
    expect(file.json().left).toBe('dash\n');
  });

  test('本番モードでトークン無しは拒否される', async () => {
    const { app } = await start('tok');
    expect((await app.inject('/api/workspaces')).statusCode).toBe(401);
    expect((await app.inject('/api/workspaces?token=tok')).statusCode).toBe(200);
    // URL エンコードした経路でも回避できない
    expect((await app.inject('/%61pi/workspaces')).statusCode).toBe(401);
    expect((await app.inject('/%77s/terminal/x')).statusCode).toBe(401);
    expect((await app.inject('/api%2Fworkspaces')).statusCode).not.toBe(200);
  });
});
