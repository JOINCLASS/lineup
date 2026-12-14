// T10: LINEUP_DEMO 見本データ（開発モード限定）と、主要な流れの統合確認（本物の配線: buildApp + 実 git）
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { demoEnabled, loadLineupDemo } from '../src/server/lineupDemo';
import { spawnPty } from '../src/server/pty';
import { DEFAULT_TASK_KINDS } from '../src/server/taskConfig';
import { aggregateOverall } from '../src/server/statsAggregate';
import { TaskStore } from '../src/server/taskStore';
import { withDefaults } from './helpers';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});
const tmp = (p: string) => realpathSync(mkdtempSync(join(tmpdir(), p)));
const ON = { LINEUP_DEMO: '1' };

describe('LINEUP_DEMO 見本データ', () => {
  test('開発モード + LINEUP_DEMO=1 のときだけ有効', () => {
    expect(demoEnabled(ON, true)).toBe(true);
    expect(demoEnabled(ON, false)).toBe(false);
    expect(demoEnabled({}, true)).toBe(false);
    expect(demoEnabled({ LINEUP_DEMO: '0' }, true)).toBe(false);
  });

  test('約10件で、全状態を含む', () => {
    const d = loadLineupDemo({ env: ON, dev: true, baseDir: tmp('wb-demo-') })!;
    expect(d.tasks.length).toBeGreaterThanOrEqual(9);
    expect(d.tasks.length).toBeLessThanOrEqual(12);
    const states = new Set(d.tasks.map((t) => d.stateOf(t.id)));
    for (const s of ['attention', 'waiting', 'working', 'stopped', 'done', 'discarded', 'conflict']) expect(states.has(s as never)).toBe(true);
    expect(new TaskStore(d.repo, d.configDir).list()).toHaveLength(d.tasks.length);
  });

  test('見本データの種類はすべて既定の taskKinds に含まれる（リファクタリング等の別名は無い）', () => {
    const d = loadLineupDemo({ env: ON, dev: true, baseDir: tmp('wb-demo-') })!;
    for (const t of d.tasks) expect(DEFAULT_TASK_KINDS, t.kind).toContain(t.kind);
    expect(d.tasks.some((t) => t.kind === 'リファクタ')).toBe(true);
    expect(d.tasks.map((t) => t.kind)).not.toContain('リファクタリング');
  });

  test('要対応・作業中（入力待ち含む）のタスクは擬似の Agent 出力と変更を持つ', () => {
    const d = loadLineupDemo({ env: ON, dev: true, baseDir: tmp('wb-demo-') })!;
    const live = d.tasks.filter((t) => ['attention', 'waiting', 'working'].includes(d.stateOf(t.id)));
    expect(live.length).toBeGreaterThanOrEqual(3);
    for (const t of live) {
      expect(t.demoOutput?.length, t.title).toBeGreaterThan(0);
      expect(t.lastDiff?.files.length, t.title).toBeGreaterThan(0);
    }
  });

  test('上限到達状態を含まない（実行中の数が上限未満）', () => {
    const d = loadLineupDemo({ env: ON, dev: true, baseDir: tmp('wb-demo-') })!;
    const running = d.tasks.filter((t) => ['attention', 'waiting', 'working'].includes(d.stateOf(t.id))).length;
    expect(running).toBeLessThan(4);
  });

  test('Terminal の PS1 は "$ " でホスト名・ユーザー名が出ない', () => {
    const d = loadLineupDemo({ env: ON, dev: true, baseDir: tmp('wb-demo-') })!;
    expect(d.terminalEnv.PS1).toBe('$ ');
    expect(d.terminalEnv.PS1).not.toMatch(/\\[uh]|%n|%m|@/);
  });

  test('本番モードまたは未設定では読み込まれない', () => {
    const base = tmp('wb-demo-');
    expect(loadLineupDemo({ env: ON, dev: false, baseDir: base })).toBeNull();
    expect(loadLineupDemo({ env: {}, dev: true, baseDir: base })).toBeNull();
    expect(readdirSync(base)).toEqual([]);
  });

  test('費用合計は各タスク費用の和と一致する', () => {
    const d = loadLineupDemo({ env: ON, dev: true, baseDir: tmp('wb-demo-') })!;
    const sum = d.tasks.flatMap((t) => (t.metrics?.cost ? [t.metrics.cost.amount] : [])).reduce((a, b) => a + b, 0);
    expect(sum).toBeGreaterThan(0);
    expect(aggregateOverall(d.tasks).totalCost!.amount).toBeCloseTo(sum, 10);
  });

  test('実リポジトリ・実設定に書き込まない', () => {
    const real = tmp('wb-real-');
    const before = readdirSync(real);
    const base = tmp('wb-demo-');
    const d = loadLineupDemo({ env: ON, dev: true, baseDir: base })!;
    expect(d.repo.startsWith(base)).toBe(true);
    expect(d.configDir.startsWith(base)).toBe(true);
    expect(readdirSync(real)).toEqual(before);
  });

  test('見本データで API が応答する（タスク一覧・全体費用）', async () => {
    const d = loadLineupDemo({ env: ON, dev: true, baseDir: tmp('wb-demo-') })!;
    const app = withDefaults(await buildApp({ repo: d.repo, taskStoreDir: d.configDir }));
    cleanups.push(() => app.close());
    const list = await app.inject({ method: 'GET', url: '/api/tasks' });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(d.tasks.length);
    const states = (list.json() as Array<{ state: string }>).map((t) => t.state);
    for (const s of ['attention', 'waiting', 'working', 'stopped', 'done']) expect(states).toContain(s);
    const stats = await app.inject({ method: 'GET', url: '/api/stats/models' });
    expect(stats.statusCode).toBe(200);
    expect((stats.json() as unknown[]).length).toBeGreaterThan(0);
  });
});

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

async function startRepo() {
  const base = tmp('wb-t10i-');
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', ['-c', 'user.email=t@e.com', '-c', 'user.name=t', ...a], { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  writeFileSync(join(repo, 'a.txt'), 'base\n');
  writeFileSync(
    join(repo, 'workbench.config.json'),
    JSON.stringify({ agents: [{ id: 'claude', label: 'Fake', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate' }], allowCustomModel: true, verifyCommands: ['true'] }),
  );
  git('add', '.');
  git('commit', '-m', 'init');
  const app = withDefaults(await buildApp({ repo, taskStoreDir: tmp('wb-t10i-store-') }));
  cleanups.push(() => app.close());
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never });
  const wsPathOf = async (workspaceId: string) => ((await call('GET', '/api/workspaces')).json() as Array<{ id: string; path: string }>).find((w) => w.id === workspaceId)!.path;
  return { repo, git, call, wsPathOf };
}
const body = { title: 'T', prompt: 'do it', kind: '調査', agentKind: 'claude', baseBranch: 'main' };

describe('統合: 主要な流れ', () => {
  ptyTest('作成 → Merge 成功 → 後始末 → 変更量が Merge 前後で同一', async () => {
    const { repo, call, wsPathOf } = await startRepo();
    const created = (await call('POST', '/api/tasks', body)).json();
    const id = created.id as string;
    const wsPath = await wsPathOf(created.workspaceId);
    writeFileSync(join(wsPath, 'b.txt'), 'new\n');
    execFileSync('git', ['add', '.'], { cwd: wsPath });
    execFileSync('git', ['-c', 'user.email=t@e.com', '-c', 'user.name=t', 'commit', '-m', 'work'], { cwd: wsPath });
    const done = await call('POST', `/api/tasks/${id}/complete`, { acknowledgeUnverified: true });
    expect(done.statusCode).toBe(200);
    const after = (await call('GET', `/api/tasks/${id}`)).json();
    expect(JSON.stringify(after)).toContain('b.txt');
    expect(existsSync(wsPath)).toBe(false);
    expect(execFileSync('git', ['branch', '--list'], { cwd: repo, encoding: 'utf8' }).trim().split('\n')).toHaveLength(1);
    expect(JSON.stringify((await call('GET', '/api/tasks')).json())).toContain('b.txt');
  });

  ptyTest('競合 → conflict → 解消手順 → Discard で discarded', async () => {
    const { git, repo, call, wsPathOf } = await startRepo();
    const created = (await call('POST', '/api/tasks', body)).json();
    const id = created.id as string;
    const wsPath = await wsPathOf(created.workspaceId);
    writeFileSync(join(wsPath, 'a.txt'), 'task side\n');
    execFileSync('git', ['-c', 'user.email=t@e.com', '-c', 'user.name=t', 'commit', '-am', 'task'], { cwd: wsPath, stdio: 'ignore' });
    writeFileSync(join(repo, 'a.txt'), 'main side\n');
    git('commit', '-am', 'main');
    const r = await call('POST', `/api/tasks/${id}/complete`, { acknowledgeUnverified: true });
    expect(r.statusCode).toBe(409);
    expect(JSON.stringify(r.json())).toContain('conflict');
    expect(JSON.stringify(r.json())).toContain('Discard');
    expect(existsSync(wsPath)).toBe(true);
    const d = await call('POST', `/api/tasks/${id}/abort`, { confirmDiscardDirty: true });
    expect(d.statusCode).toBe(200);
    expect(JSON.stringify((await call('GET', `/api/tasks/${id}`)).json())).toContain('discarded');
  });

  test('/api/agents/status と rescan が実配線で応答する', async () => {
    const { call } = await startRepo();
    const s = await call('GET', '/api/agents/status');
    expect(s.statusCode).toBe(200);
    expect(JSON.stringify(s.json())).toContain('claude');
    expect((await call('POST', '/api/agents/rescan')).statusCode).toBe(200);
  });
});
