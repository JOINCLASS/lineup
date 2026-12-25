// T7: 第5版W4 の主要な流れ（設定なし起動 → Terminal 入力 → 費用表示 → Workspace で競合解消 → Merge）を、実際の配線（buildApp + 実 git + 擬似 Agent）で通す
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { spawnPty } from '../src/server/pty';
import { claudeProjectDirName } from '../src/server/tokenUsage';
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
const TOKEN = 'tok-w4';

type Kind = 'claude' | 'codex' | 'gemini';
const CASES: Array<{ kind: Kind; model: string; expected: number }> = [
  { kind: 'claude', model: 'sonnet', expected: 3 + 1.5 },
  { kind: 'codex', model: 'gpt-5', expected: 1.25 + 1 },
  { kind: 'gemini', model: 'gemini-2.5-flash', expected: 0.3 + 0.25 },
];

describe.skipIf(!ptyAvailable)('統合: 設定なし起動 → Terminal 入力 → 費用 → 競合解消 → Merge', () => {
  let base: string;
  let home: string;
  let repo: string;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let port: number;
  const old = { HOME: process.env.HOME, PATH: process.env.PATH, cfg: process.env.WORKBENCH_CONFIG_DIR };
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown) =>
    app.inject({ method, url, payload: payload as never, headers: { authorization: `Bearer ${TOKEN}` } });
  const json = async (method: 'GET' | 'POST', url: string, payload?: unknown) => (await call(method, url, payload)).json();
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const stop = (wsId: string) => stopTaskAgents(async (m, u, b) => ({ json: (await call(m, u, b)).json() }), wsId);

  beforeAll(async () => {
    base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-w4-')));
    home = join(base, 'home');
    repo = join(base, 'repo');
    const bin = join(base, 'bin');
    for (const d of [home, bin, repo, join(base, 'cfg'), join(base, 'store')]) mkdirSync(d, { recursive: true });
    for (const k of ['claude', 'codex', 'gemini']) {
      writeFileSync(join(bin, k), '#!/bin/sh\nexec cat\n'); // 本物の Agent は起動しない
      chmodSync(join(bin, k), 0o755);
    }
    process.env.HOME = home;
    process.env.PATH = `${bin}:${old.PATH ?? ''}`;
    process.env.WORKBENCH_CONFIG_DIR = join(base, 'cfg');
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'user.email', 't@example.com');
    git(repo, 'config', 'user.name', 't');
    git(repo, 'config', 'commit.gpgsign', 'false');
    writeFileSync(join(repo, 'f.txt'), 'one\ntwo\nthree\n'); // workbench.config.json は置かない
    git(repo, 'add', '.');
    git(repo, 'commit', '-m', 'init');
    app = withDefaults(await buildApp({ repo, token: TOKEN, taskStoreDir: join(base, 'store') }));
    await app.listen({ port: 0, host: '127.0.0.1' });
    port = (app.server.address() as AddressInfo).port;
  }, 60_000);

  afterAll(async () => {
    await app?.close().catch(() => undefined);
    process.env.HOME = old.HOME;
    process.env.PATH = old.PATH;
    if (old.cfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = old.cfg;
    if (base) rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  function writeUsage(kind: Kind, wsPath: string, startMs: number, model: string, sessionId?: string) {
    const ts = new Date(startMs).toISOString();
    const [input, output] = [1_000_000, 100_000];
    if (kind === 'claude') {
      const dir = join(home, '.claude', 'projects', claudeProjectDirName(wsPath));
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, `${sessionId}.jsonl`), JSON.stringify({ timestamp: ts, message: { model: `claude-${model}-4-5`, usage: { input_tokens: input, output_tokens: output } } }) + '\n');
    } else if (kind === 'codex') {
      const dir = join(home, '.codex', 'sessions', '2026', '12', '25');
      mkdirSync(dir, { recursive: true });
      const rows = [
        { type: 'session_meta', timestamp: ts, payload: { cwd: wsPath } },
        { type: 'turn_context', timestamp: ts, payload: { cwd: wsPath, model } },
        { type: 'event_msg', timestamp: ts, payload: { type: 'token_count', info: { last_token_usage: { input_tokens: input, output_tokens: output } } } },
      ];
      writeFileSync(join(dir, 'task.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n'));
    } else {
      const dir = join(home, '.gemini', 'tmp', createHash('sha256').update(wsPath).digest('hex'), 'chats');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'task.json'), JSON.stringify({ startTime: ts, messages: [{ timestamp: ts, model, tokens: { input, output, cached: 0 } }] }));
    }
  }

  for (const c of CASES) {
    ptyTest(`設定なし起動: ${c.kind}（${c.model}）の費用が数字で出る`, async () => {
      expect(existsSync(join(repo, 'workbench.config.json'))).toBe(false);
      const t = await json('POST', '/api/tasks', { title: `T ${c.kind}`, prompt: 'do', kind: '調査', agentKind: c.kind, model: c.model, baseBranch: 'main' });
      expect(t.id, JSON.stringify(t)).toBeTruthy();
      const ws = (await json('GET', '/api/workspaces')).find((w: { id: string }) => w.id === t.workspaceId);
      const started = (await json('GET', `/api/workspaces/${t.workspaceId}/agents`))[0].startedAt as number;
      writeUsage(c.kind, ws.path, started + 1, c.model, (await json('GET', `/api/tasks/${t.id}`)).sessionId);
      const listed = (await json('GET', '/api/tasks')).find((x: { id: string }) => x.id === t.id);
      expect(listed.costSource).toBe('default');
      expect(typeof listed.cost.amount).toBe('number');
      expect(listed.cost.amount).toBeCloseTo(c.expected, 6);
      await stop(t.workspaceId);
    }, 60_000);
  }

  ptyTest('Terminal で入力して Enter すると extraPrompts が増える（空の Enter・起動時の指示では増えない）', async () => {
    const t = await json('POST', '/api/tasks', { title: 'T term', prompt: 'start', kind: '調査', agentKind: 'claude', model: 'sonnet', baseBranch: 'main' });
    const count = async () => (await json('GET', `/api/tasks/${t.id}`)).extraPrompts ?? 0;
    const ws = await new Promise<WebSocket>((resolve, reject) => {
      const s = new WebSocket(`ws://127.0.0.1:${port}/ws/agent/${t.agentId}`, { headers: { authorization: `Bearer ${TOKEN}` } });
      s.on('open', () => resolve(s));
      s.on('error', reject);
    });
    const type = async (data: string) => {
      ws.send(JSON.stringify({ type: 'input', data }));
      await new Promise((r) => setTimeout(r, 300));
    };
    expect(await count()).toBe(0);
    await type('\r');
    expect(await count()).toBe(0);
    await type('hello\r');
    expect(await count()).toBe(1);
    ws.close();
    await stop(t.workspaceId);
  }, 60_000);

  ptyTest('タスクの競合を Workspace の操作（印を消す → Stage → Commit）で解消し、merge を確定できる', async () => {
    const t = await json('POST', '/api/tasks', { title: 'T conflict', prompt: 'x', kind: '調査', agentKind: 'claude', model: 'sonnet', baseBranch: 'main' });
    const wsPath = (await json('GET', '/api/workspaces')).find((w: { id: string }) => w.id === t.workspaceId).path as string;
    writeFileSync(join(wsPath, 'f.txt'), 'one\ntask-line\nthree\n');
    writeFileSync(join(repo, 'f.txt'), 'one\nmain-line\nthree\n');
    git(repo, 'commit', '-am', 'main side');
    await stop(t.workspaceId);
    const first = await call('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true });
    expect(first.statusCode).toBe(409);
    expect((await json('POST', `/api/tasks/${t.id}/conflict/prepare`)).files).toEqual(['f.txt']);
    expect(readFileSync(join(wsPath, 'f.txt'), 'utf8')).toMatch(/^>>>>>>> main$/m);
    // 印が残るうちは確定できない
    expect((await call('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true })).statusCode).toBe(409);
    // Workspace で直す: 両方を残して印を消し、Stage して Commit（merge の確定）
    writeFileSync(join(wsPath, 'f.txt'), 'one\nmain-line\ntask-line\nthree\n');
    expect((await call('POST', `/api/workspaces/${t.workspaceId}/stage`, { files: ['f.txt'] })).statusCode).toBe(200);
    expect((await call('POST', `/api/workspaces/${t.workspaceId}/commit`, { message: 'Merge main' })).statusCode).toBe(200);
    const done = await call('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true });
    expect(done.statusCode, done.body).toBe(200);
    expect(readFileSync(join(repo, 'f.txt'), 'utf8')).toBe('one\nmain-line\ntask-line\nthree\n');
    expect((await json('GET', `/api/tasks/${t.id}`)).status).toBe('completed');
  }, 90_000);
});
