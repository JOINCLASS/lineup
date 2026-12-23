// T1: 使用量は 1 つの関数が 4 経路（一覧・詳細・作業中・確定）から同じ引数で数え、Codex・Gemini は起動時刻でセッションを割り当てる
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { spawnPty } from '../src/server/pty';
import { computeTaskUsage } from '../src/server/tokenUsage';
import { stopTaskAgents, withDefaults } from './helpers';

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
const oldHome = process.env.HOME;
let home: string;
beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), 'wb-live-home-')));
  process.env.HOME = home;
});
afterEach(async () => {
  process.env.HOME = oldHome;
  while (cleanups.length) await cleanups.pop()!();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const price = { input: 1_000_000, output: 1_000_000, currency: 'USD' };

async function start(kind: 'codex' | 'gemini') {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-live-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hello\n');
  writeFileSync(
    join(repo, 'workbench.config.json'),
    JSON.stringify({
      agents: [{ id: kind, label: 'Fake', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate' }],
      models: [{ agentKind: kind, model: 'm1', billing: 'api', price }],
      allowCustomModel: true,
      maxConcurrentTasks: 4,
      verifyCommands: ['true'],
    }),
  );
  git('add', '.');
  git('commit', '-m', 'init');
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-live-store-')));
  const app = withDefaults(await buildApp({ repo, taskStoreDir: dir }));
  cleanups.push(() => app.close());
  const call = async (method: 'GET' | 'POST', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never });
  const json = async (method: 'GET' | 'POST', url: string, payload?: unknown) => (await call(method, url, payload)).json();
  return { call, json };
}

/** 起動時刻 startMs のセッション記録を 1 件書く（Codex は pid 無し） */
function writeSession(kind: 'codex' | 'gemini', wsPath: string, name: string, startMs: number, input: number, output: number) {
  const ts = new Date(startMs).toISOString(); // 行の時刻は現在より後にしない（作業中の集計は「いま」までを数える）
  if (kind === 'codex') {
    const dir = join(home, '.codex', 'sessions', '2026', '12', '22');
    mkdirSync(dir, { recursive: true });
    const meta = JSON.stringify({ type: 'session_meta', timestamp: new Date(startMs).toISOString(), payload: { cwd: wsPath } });
    const ctx = JSON.stringify({ type: 'turn_context', timestamp: ts, payload: { cwd: wsPath, model: 'm1' } });
    const tc = JSON.stringify({ type: 'event_msg', timestamp: ts, payload: { type: 'token_count', info: { last_token_usage: { input_tokens: input, output_tokens: output } } } });
    writeFileSync(join(dir, name + '.jsonl'), [meta, ctx, tc].join('\n'));
  } else {
    const dir = join(home, '.gemini', 'tmp', createHash('sha256').update(wsPath).digest('hex'), 'chats');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, name + '.json'), JSON.stringify({ startTime: new Date(startMs).toISOString(), messages: [{ timestamp: ts, model: 'm1', tokens: { input, output, cached: 0 } }] }));
  }
}

async function scenario(kind: 'codex' | 'gemini') {
  const { call, json } = await start(kind);
  const t = await json('POST', '/api/tasks', { title: 'T', prompt: 'do', kind: '調査', agentKind: kind, model: 'm1', baseBranch: 'main', verifyCommand: 'true' });
  const ws = (await json('GET', '/api/workspaces')).find((w: { id: string }) => w.id === t.workspaceId);
  const first = (await json('GET', `/api/workspaces/${t.workspaceId}/agents`))[0].startedAt as number;
  writeSession(kind, ws.path, 'task-session', first + 1, 10, 5);
  await sleep(2300); // 起動時刻の許容のずれ（2 秒）より後に別の Agent を起動する
  const later = await json('POST', `/api/workspaces/${t.workspaceId}/agents`, { kindId: kind, model: 'm1' });
  writeSession(kind, ws.path, 'later-session', later.startedAt + 1, 1000, 1000);
  return { call, json, t };
}

describe('pid の無い Codex・後から起動した同モデルの Agent', () => {
  ptyTest('Codex: pid の無い記録でもタスクの Agent に割り当たった分だけ数える', async () => {
    const { json, t } = await scenario('codex');
    const d = await json('GET', `/api/tasks/${t.id}`);
    expect(d.tokens).toEqual({ input: 10, output: 5, cacheRead: 0, cacheWrite: 0 });
  });
  ptyTest('Gemini: 後から起動した Agent のセッションは数えない', async () => {
    const { json, t } = await scenario('gemini');
    const d = await json('GET', `/api/tasks/${t.id}`);
    expect(d.tokens).toEqual({ input: 10, output: 5, cacheRead: 0, cacheWrite: 0 });
  });
});

describe('4 経路が同じ値', () => {
  ptyTest('作業中の /api/tasks と /api/tasks/:id、確定後の値がタスクの Agent 分のみで一致する', async () => {
    const { call, json, t } = await scenario('gemini');
    const listed = (await json('GET', '/api/tasks')).find((x: { id: string }) => x.id === t.id);
    expect(listed.cost).toEqual({ amount: 15, currency: 'USD' }); // (10 + 5) トークン × 単価 1,000,000 / 百万トークン
    const d = await json('GET', `/api/tasks/${t.id}`);
    expect(d.tokens).toEqual({ input: 10, output: 5, cacheRead: 0, cacheWrite: 0 });
    expect(d.cost).toEqual(listed.cost);
    await stopTaskAgents(call as never, t.workspaceId);
    expect((await json('POST', `/api/tasks/${t.id}/verify`)).ok).toBe(true);
    expect((await call('POST', `/api/tasks/${t.id}/complete`)).statusCode).toBe(200);
    const done = await json('GET', `/api/tasks/${t.id}`);
    expect(done.metrics.tokens).toEqual(d.tokens);
    expect(done.cost).toEqual(listed.cost);
  });
});

describe('computeTaskUsage（単体）', () => {
  test('次に起動した Agent の起動以後に始まったセッションは数えない', async () => {
    const wsPath = realpathSync(mkdtempSync(join(tmpdir(), 'wb-live-ws-')));
    const L1 = 1_800_000_000_000;
    const L2 = L1 + 60_000;
    writeSession('codex', wsPath, 'a', L1 + 500, 10, 5);
    writeSession('codex', wsPath, 'b', L2 + 500, 1000, 1000);
    const o = { workdir: wsPath, startMs: L1 - 1000, endMs: L2 + 10_000, homeDir: home };
    const task = { agentKind: 'codex', model: 'm1', launchedAtMs: L1, launchRecord: { taskId: 't', agentKind: 'codex', launchedAtMs: L1, workdir: wsPath } };
    expect((await computeTaskUsage(task, { ...o, launchesMs: [L1, L2] })).tokens).toEqual({ input: 10, output: 5, cacheRead: 0, cacheWrite: 0 });
    expect((await computeTaskUsage(task, { ...o, launchesMs: [L1] })).tokens).toEqual({ input: 10, output: 5, cacheRead: 0, cacheWrite: 0 }); // 起動記録に無い手起動は、launchesMs が空（再起動後）でも数えない
  });
});
