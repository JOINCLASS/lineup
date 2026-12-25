// T3: extraPrompts は Terminal でのユーザーの Enter（空でない行）だけから数える。入力欄は画面から外す
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { createMcp } from '../src/mcp/server';
import { spawnPty } from '../src/server/pty';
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
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function start() {
  const token = 'tok-ep';
  const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-ep-'))), 'repo');
  mkdirSync(repo);
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  g('init', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hello\n');
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ agents: [{ id: 'claude', label: 'Fake', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate' }], allowCustomModel: true, verifyCommands: ['true'] }));
  g('add', '.');
  g('commit', '-m', 'init');
  const app = withDefaults(await buildApp({ repo, token }));
  await app.listen({ port: 0, host: '127.0.0.1' });
  const port = (app.server.address() as AddressInfo).port;
  const headers = { authorization: `Bearer ${token}` };
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never, headers });
  const t = (await call('POST', '/api/tasks', { title: 'T', prompt: 'start', kind: '調査', agentKind: 'claude', model: 'm1', baseBranch: 'main', verifyCommand: 'true' })).json();
  cleanups.push(async () => {
    await stopTaskAgents(async (m, u, b) => ({ json: (await call(m, u, b)).json() }), t.workspaceId);
    await app.close();
  });
  const count = async () => (await call('GET', `/api/tasks/${t.id}`)).json().extraPrompts ?? 0;
  const open = () =>
    new Promise<WebSocket>((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/agent/${t.agentId}`, { headers });
      ws.on('open', () => resolve(ws));
      ws.on('error', reject);
    });
  const type = async (ws: WebSocket, data: string) => {
    ws.send(JSON.stringify({ type: 'input', data }));
    await new Promise((r) => setTimeout(r, 300));
  };
  return { call, t, count, open, type, port, token };
}

describe('T3: extraPrompts の数え方', () => {
  ptyTest('Terminal で文字入力＋Enter すると 1 増える。空の Enter・起動時の指示では増えない', async () => {
    const { count, open, type } = await start();
    expect(await count()).toBe(0);
    const ws = await open();
    await type(ws, '\r');
    await type(ws, '  \r');
    expect(await count()).toBe(0);
    await type(ws, 'hello');
    expect(await count()).toBe(0);
    await type(ws, '\r');
    expect(await count()).toBe(1);
    await type(ws, 'abc\x7f\x7f\x7f\r');
    expect(await count()).toBe(1);
    await type(ws, 'one\rtwo\r');
    expect(await count()).toBe(3);
    ws.close();
  }, 30_000);

  ptyTest('POST /api/tasks/:id/message で増える', async () => {
    const { call, t, count } = await start();
    expect((await call('POST', `/api/tasks/${t.id}/message`, { message: 'もう一度' })).statusCode).toBe(200);
    expect(await count()).toBe(1);
  }, 30_000);

  ptyTest('MCP 経由の送信（task_send）で増える', async () => {
    const { t, count, port, token } = await start();
    const mcp = createMcp({ baseUrl: `http://127.0.0.1:${port}`, token });
    await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'task_send', arguments: { taskId: t.id, message: 'from mcp' } } });
    expect(await count()).toBe(1);
  }, 30_000);
});

describe('T3: 入力欄の削除', () => {
  test('タスク画面と Workspace に「Agent に追加の指示を送る」欄・form.composer.reply が無い', () => {
    for (const f of ['TaskView.tsx', 'WorkspaceView.tsx']) {
      let src = '';
      try {
        src = readFileSync(join(__dirname, '../src/web/components', f), 'utf8');
      } catch {
        continue;
      }
      expect(src).not.toContain('Agent に追加の指示を送る');
      expect(src).not.toContain('composer reply');
    }
  });
});
