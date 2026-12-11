// T9: MCP サーバー（稼働中サーバーの HTTP API を呼ぶ）と AGENTS.md
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { createMcp, McpConfigError, resolveMcpConfig } from '../src/mcp/server';
import { buildApp } from '../src/server/app';
import { spawnPty } from '../src/server/pty';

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
  const token = 'tok-mcp';
  const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-mcp-'))), 'repo');
  mkdirSync(repo);
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  g('config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ idleSeconds: 0.3, agents: [{ id: 'fake1', label: 'f1', command: 'sh', args: ['-c', 'exec cat'] }] }));
  g('add', '.');
  g('commit', '-qm', 'init');
  const app = await buildApp({ repo, token });
  await app.listen({ port: 0, host: '127.0.0.1' });
  cleanups.push(() => app.close());
  const port = (app.server.address() as AddressInfo).port;
  const mcp = createMcp({ baseUrl: `http://127.0.0.1:${port}`, token });
  let n = 0;
  const rpc = (method: string, params?: unknown) => mcp.handle({ jsonrpc: '2.0', id: ++n, method, params });
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const res = (await rpc('tools/call', { name, arguments: args })) as { result: { isError?: boolean; content: Array<{ text: string }> } };
    let data: any;
    try {
      data = JSON.parse(res.result.content[0].text);
    } catch {
      data = res.result.content[0].text;
    }
    return { isError: !!res.result.isError, data };
  };
  return { repo, g, rpc, tool };
}

describe('MCP', () => {
  test('tools/list が主要ツールを返す', async () => {
    const { rpc } = await start();
    const init = (await rpc('initialize', {})) as { result: { capabilities: { tools: object } } };
    expect(init.result.capabilities.tools).toBeDefined();
    const res = (await rpc('tools/list')) as { result: { tools: Array<{ name: string; inputSchema: object }> } };
    const names = res.result.tools.map((t) => t.name);
    for (const n of ['list_workspaces', 'create_workspace', 'start_agent', 'wait_agent', 'get_agent_output', 'create_run', 'get_diff']) {
      expect(names).toContain(n);
    }
    expect(res.result.tools.every((t) => t.inputSchema)).toBe(true);
  });

  test('作業場作成ツールが作業場を作る', async () => {
    const { tool } = await start();
    const created = await tool('create_workspace', { branch: 'feat/mcp' });
    expect(created.isError).toBe(false);
    expect(created.data.branch).toBe('feat/mcp');
    const list = await tool('list_workspaces');
    expect(list.data.map((w: { branch: string }) => w.branch)).toContain('feat/mcp');
  });

  ptyTest('並列で試すツールが runs を作り、エージェント起動・待ち合わせ・出力取得ができる', async () => {
    const { tool } = await start();
    const r = await tool('create_run', { instruction: 'hello', baseBranch: 'main', shortName: 'm1', kindIds: ['fake1'] });
    expect(r.isError).toBe(false);
    expect(r.data.run.items[0].branch).toBe('try/m1-fake1');
    const ws = await tool('create_workspace', { branch: 'feat/agent' });
    const a = await tool('start_agent', { workspaceId: ws.data.id, kindId: 'fake1', prompt: 'ping' });
    expect(a.isError).toBe(false);
    const w = await tool('wait_agent', { agentId: a.data.id, until: 'idle', timeout: 20 });
    expect(w.isError).toBe(false);
    expect(w.data.timedOut).toBe(false);
    let out = '';
    for (let i = 0; i < 50 && !out.includes('ping'); i++) {
      out = (await tool('get_agent_output', { agentId: a.data.id })).data.output;
      if (!out.includes('ping')) await new Promise((r) => setTimeout(r, 100));
    }
    expect(out).toContain('ping');
  }, 30_000);

  test('差分取得ツールが diff を返す', async () => {
    const { tool } = await start();
    const ws = await tool('create_workspace', { branch: 'feat/diff' });
    const path = (await tool('list_workspaces')).data.find((w: { id: string }) => w.id === ws.data.id).path;
    writeFileSync(join(path, 'new.txt'), 'x\n');
    const d = await tool('get_diff', { workspaceId: ws.data.id, base: 'main' });
    expect(d.isError).toBe(false);
    expect(JSON.stringify(d.data)).toContain('new.txt');
  });

  test('API エラーは isError で返る', async () => {
    const { tool } = await start();
    const r = await tool('get_diff', { workspaceId: 'nope' });
    expect(r.isError).toBe(true);
  });

  test('トークンが環境変数に無いと明確なエラーになる', () => {
    expect(() => resolveMcpConfig({})).toThrow(McpConfigError);
    expect(() => resolveMcpConfig({})).toThrow(/WORKBENCH_TOKEN/);
    expect(resolveMcpConfig({ WORKBENCH_TOKEN: 't', WORKBENCH_URL: 'http://127.0.0.1:1' })).toEqual({ baseUrl: 'http://127.0.0.1:1', token: 't' });
  });

  test('AGENTS.md に新 API の curl 例が含まれる', () => {
    const md = readFileSync(join(__dirname, '..', 'AGENTS.md'), 'utf8');
    for (const p of ['api/runs', 'stage', 'commit', 'merge', 'push', '/pr', 'wait', 'npm run mcp']) expect(md).toContain(p);
    expect(md).toMatch(/curl[^\n]*api\/runs/);
  });
});
