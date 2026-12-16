// FR-16: 複数 Agent・モデル・合格/不合格・Discard を含む実績データで Stats・Diff・競合・完了を、本物の配線（buildApp + 実 PTY + 実 git）で通す。
// 空きポート（listen port 0）・テストごとの一時フォルダ・WORKBENCH_CONFIG_DIR を毎回作って後始末し、他テストと共有しない。
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { buildApp } from '../../src/server/app';
import { spawnPty } from '../../src/server/pty';
import { stopTaskAgents, withDefaults } from '../helpers';

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

type Json = Record<string, any>;
const cleanups: Array<() => unknown> = [];
const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
beforeEach(() => {
  // グローバル状態（設定フォルダ）はテストごとに一時フォルダへ向ける
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-real-cfg-')));
  process.env.WORKBENCH_CONFIG_DIR = dir;
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
});
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
  if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
  else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
});

async function start() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-real-')));
  cleanups.push(() => rmSync(base, { recursive: true, force: true }));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'pipe' }).toString().trim();
  git(repo, 'init', '-b', 'main');
  git(repo, 'config', 'user.email', 't@example.com');
  git(repo, 'config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hello\n');
  writeFileSync(join(repo, 'shared.txt'), 'base\n');
  const fake = (id: string) => ({ id, label: id, command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate' });
  writeFileSync(
    join(repo, 'workbench.config.json'),
    JSON.stringify({ agents: [fake('claude'), fake('codex')], allowCustomModel: true, verifyCommands: ['true', 'false'] }),
  );
  git(repo, 'add', '.');
  git(repo, 'commit', '-m', 'init');
  const store = join(base, 'store');
  mkdirSync(store);
  const app = withDefaults(await buildApp({ repo, taskStoreDir: store }));
  // 空きポートで実際に待ち受ける
  await app.listen({ port: 0, host: '127.0.0.1' });
  cleanups.push(() => app.close());
  const call = async (method: 'GET' | 'POST', url: string, payload?: unknown) => {
    const r = await app.inject({ method, url, payload: payload as never });
    return { status: r.statusCode, json: (r.body ? r.json() : null) as Json };
  };
  const create = async (o: Json) =>
    (await call('POST', '/api/tasks', { title: 'T', prompt: 'do it', kind: '調査', agentKind: 'claude', baseBranch: 'main', model: 'sonnet', ...o })).json;
  const wsPath = async (t: Json) => ((await call('GET', '/api/workspaces')).json as unknown as Json[]).find((w) => w.id === t.workspaceId)!.path as string;
  /** 変更なし完了は集計の分子に入らないので、実際に変更を作ってから完了する */
  const change = async (t: Json, name: string) => writeFileSync(join(await wsPath(t), name), name + '\n');
  return { app, repo, git, call, create, wsPath, change };
}

describe('統合 e2e: 実績データ', () => {
  ptyTest('空きポートと一時フォルダがテストごとに別になる', async () => {
    const a = await start();
    const b = await start();
    expect(a.app.server.address()).not.toEqual(b.app.server.address());
    expect(a.repo).not.toBe(b.repo);
    expect(process.env.WORKBENCH_CONFIG_DIR).toContain('wb-real-cfg-');
  });

  ptyTest('複数 Agent・モデル・合格/不合格・Discard の実績から Stats が集計される', async () => {
    const { call, create, change } = await start();
    const pass1 = await create({ agentKind: 'claude', model: 'sonnet', verifyCommand: 'true' });
    const pass2 = await create({ agentKind: 'claude', model: 'sonnet', verifyCommand: 'true' });
    const fail = await create({ agentKind: 'codex', model: 'gpt-5', verifyCommand: 'false' });
    const gone = await create({ agentKind: 'codex', model: 'gpt-5' });
    for (const t of [pass1, pass2]) {
      await change(t, `f-${t.id}.txt`);
      expect((await call('POST', `/api/tasks/${t.id}/verify`)).json.ok).toBe(true);
      await stopTaskAgents(call, t.workspaceId);
      expect((await call('POST', `/api/tasks/${t.id}/complete`)).json.status).toBe('completed');
    }
    expect((await call('POST', `/api/tasks/${fail.id}/verify`)).json.ok).toBe(false);
    expect((await call('POST', `/api/tasks/${gone.id}/abort`)).json.status).toBe('discarded');

    const rows = (await call('GET', '/api/stats/models')).json as unknown as Json[];
    const by = (k: string, m: string) => rows.find((r) => r.agentKind === k && r.model === m)!;
    expect(by('claude', 'sonnet').count).toBe(2);
    expect(by('claude', 'sonnet').completionRate).toBe(1);
    // 検証不合格のままのタスクは未完了なので集計に入らず、Discard の 1 件だけが入る
    expect(by('codex', 'gpt-5').count).toBe(1);
    expect(by('codex', 'gpt-5').completionRate).toBe(0);
    // 期間指定でも集計できる
    expect(((await call('GET', '/api/stats/models?days=7')).json as unknown as Json[]).length).toBe(rows.length);
  });

  ptyTest('Diff が merge-base 基準で出る（Base が進んでも自分の変更だけ）', async () => {
    const { call, create, wsPath, repo, git } = await start();
    const t = await create({});
    const ws = await wsPath(t);
    writeFileSync(join(ws, 'mine.txt'), 'mine\n');
    git(ws, 'add', 'mine.txt');
    git(ws, 'commit', '-m', 'mine');
    // Base 側だけが進む
    writeFileSync(join(repo, 'other.txt'), 'other\n');
    git(repo, 'add', 'other.txt');
    git(repo, 'commit', '-m', 'other');
    const d = await call('GET', `/api/workspaces/${t.workspaceId}/diff?base=main`);
    const text = typeof d.json === 'string' ? d.json : JSON.stringify(d.json);
    expect(text).toContain('mine.txt');
    expect(text).not.toContain('other.txt');
  });

  ptyTest('競合が検出され、修復して完了できる', async () => {
    const { call, create, wsPath, repo, git } = await start();
    const t = await create({});
    const ws = await wsPath(t);
    writeFileSync(join(ws, 'shared.txt'), 'task side\n');
    git(ws, 'commit', '-am', 'task');
    writeFileSync(join(repo, 'shared.txt'), 'base side\n');
    git(repo, 'commit', '-am', 'base');
    await stopTaskAgents(call, t.workspaceId);
    const c = await call('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true });
    expect(c.status).toBe(409);
    const p = await call('POST', `/api/tasks/${t.id}/conflict/prepare`);
    expect(p.status).toBe(200);
    expect(JSON.stringify(p.json)).toContain('shared.txt');
    // 競合を解消して commit する
    writeFileSync(join(ws, 'shared.txt'), 'resolved\n');
    git(ws, 'add', 'shared.txt');
    git(ws, 'commit', '-m', 'resolve');
    const done = await call('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true });
    expect(done.status).toBe(200);
    expect(done.json.status).toBe('completed');
    expect(git(repo, 'show', 'HEAD:shared.txt')).toBe('resolved');
  });

  ptyTest('作成→検証合格→完了まで通り、Stats に反映される', async () => {
    const { call, create, change } = await start();
    const t = await create({ verifyCommand: 'true' });
    await change(t, 'done.txt');
    expect((await call('POST', `/api/tasks/${t.id}/verify`)).json.ok).toBe(true);
    await stopTaskAgents(call, t.workspaceId);
    expect((await call('POST', `/api/tasks/${t.id}/complete`)).json.status).toBe('completed');
    expect(((await call('GET', '/api/stats/models')).json as unknown as Json[])[0].completionRate).toBe(1);
  });
});
