// T10: 本物の配線（startServer・実 git・擬似エージェント）で、指示の受け渡し（arg/ready）と MCP 経由の操作を通す
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { createMcp, LATEST_PROTOCOL_VERSION } from '../src/mcp/server';
import { spawnPty } from '../src/server/pty';
import { startServer } from '../src/server/start';

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

const cleanups: Array<() => Promise<unknown> | void> = [];
const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
  if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
  else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
});

async function boot(agents: unknown[]) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-it7-')));
  const repo = join(tmp, 'repo');
  mkdirSync(repo);
  process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'cfg');
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  g('config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'a.txt'), 'needle base\n');
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ agents }));
  g('add', '.');
  g('commit', '-qm', 'init');
  const s = await startServer({ repo, port: 0, webRoot: join(tmp, 'noweb') });
  cleanups.push(() => s.close());
  const base = s.url.replace(/\/$/, '');
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'x-workbench': '1', authorization: 'Bearer ' + s.token, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, json, text };
  };
  const t = await call('GET', '/api/config-trust');
  if (agents.length) expect((await call('POST', '/api/config-trust', { hash: t.json.hash })).status).toBe(200);
  const mcp = createMcp({ baseUrl: base, token: s.token! });
  let n = 0;
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const res = (await mcp.handle({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } })) as {
      result: { isError?: boolean; content: Array<{ text: string }> };
    };
    return { isError: !!res.result.isError, text: res.result.content[0].text };
  };
  const wsId = ((await call('GET', '/api/workspaces')).json as Array<{ id: string }>)[0].id;
  return { repo, call, tool, mcp, wsId };
}
type H = Awaited<ReturnType<typeof boot>>;

const waitFor = async (h: H, aid: string, re: string) =>
  (await h.call('GET', `/api/agents/${aid}/wait?until=pattern&re=${encodeURIComponent(re)}&timeout=10`)).json;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('指示の受け渡し（実配線）', () => {
  ptyTest('承認済み設定の上書き → ready モードで起動 → readyPattern 後に指示が書き込まれる', async () => {
    const h = await boot([{ id: 'claude', command: 'sh', args: ['-c', 'sleep 1; echo READY-NOW; exec cat'], promptMode: 'ready', readyPattern: 'READY-NOW' }]);
    const agent = (await h.call('POST', `/api/workspaces/${h.wsId}/agents`, { kindId: 'claude', prompt: 'HELLO-READY' })).json;
    await sleep(300);
    const early = await h.call('GET', `/api/agents/${agent.id}/output`);
    expect(early.text).not.toContain('HELLO-READY');
    const r = await waitFor(h, agent.id, 'HELLO-READY');
    expect(r.timedOut).toBe(false);
    const out = (await h.call('GET', `/api/agents/${agent.id}/output`)).text;
    expect(out.indexOf('READY-NOW')).toBeLessThan(out.indexOf('HELLO-READY'));
  });

  ptyTest('arg モードの指示文が引数配列で渡り、シェルが実行されない', async () => {
    const h = await boot([{ id: 'claude', command: 'sh', args: ['-c', 'for a in "$@"; do echo "ARG<$a>"; done; exec cat', 'sh'], promptMode: 'arg' }]);
    const marker = join(h.repo, 'pwned');
    const prompt = 'x $(touch ' + marker + '); `touch ' + marker + '` "q"';
    const agent = (await h.call('POST', `/api/workspaces/${h.wsId}/agents`, { kindId: 'claude', prompt })).json;
    const r = await waitFor(h, agent.id, 'ARG<x \\$\\(touch');
    expect(r.timedOut).toBe(false);
    await sleep(200);
    expect(existsSync(marker)).toBe(false);
  });
});

describe('MCP 経由の操作（実配線）', () => {
  test('initialize → フォルダ作成・名前変更・削除 → search が一貫する', async () => {
    const h = await boot([]);
    const init = (await h.mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: LATEST_PROTOCOL_VERSION } })) as any;
    expect(init.result.protocolVersion).toBe(LATEST_PROTOCOL_VERSION);
    const w = h.wsId;
    const search = async () => (await h.tool('search', { workspaceId: w, q: 'zebra' })).text;
    expect((await h.tool('create_file', { workspaceId: w, path: 'dir/n.txt', content: 'zebra token\n' })).isError).toBe(false);
    expect(await search()).toContain('dir/n.txt');
    expect((await h.tool('rename_file', { workspaceId: w, from: 'dir', to: 'dir2' })).isError).toBe(false);
    const after = await search();
    expect(after).toContain('dir2/n.txt');
    expect(after).not.toContain('dir/n.txt');
    expect((await h.tool('delete_folder', { workspaceId: w, path: 'dir2' })).isError).toBe(false);
    expect(existsSync(join(h.repo, 'dir2'))).toBe(false);
    expect(await search()).not.toContain('n.txt');
  });

  ptyTest('verify・compare が HTTP と同じ結果になる', async () => {
    const h = await boot([{ id: 'fake1', label: 'f1', command: 'sh', args: ['-c', 'exec cat'], promptMode: 'immediate' }]);
    const created = (await h.call('POST', '/api/runs', { instruction: 'x', baseBranch: 'main', shortName: 'm1', kindIds: ['fake1'] })).json;
    const runId = created.run.id as string;
    const strip = (t: string) => JSON.parse(t, (k, v) => (k === 'durationMs' || k === 'elapsedMs' ? 0 : v));
    const mv = await h.tool('verify_run', { runId, command: 'echo hi' });
    const hv = await h.call('POST', `/api/runs/${runId}/verify`, { command: 'echo hi' });
    expect(mv.isError).toBe(false);
    expect(strip(mv.text)).toEqual(strip(hv.text));
    const mc = await h.tool('compare_run', { runId });
    const hc = await h.call('GET', `/api/runs/${runId}/compare`);
    expect(strip(mc.text)).toEqual(strip(hc.text));
  });

  test('リポジトリ外・.git を指す MCP 呼び出しが拒否される', async () => {
    const h = await boot([]);
    for (const p of ['../x.txt', '.git/config']) {
      const c = await h.tool('create_file', { workspaceId: h.wsId, path: p, content: 'x' });
      expect(c.isError, p).toBe(true);
      const http = await h.call('POST', `/api/workspaces/${h.wsId}/file/create`, { path: p, content: 'x' });
      expect(http.status).toBeGreaterThanOrEqual(400);
      expect(c.text).toBe(http.text);
      expect((await h.tool('delete_file', { workspaceId: h.wsId, path: p })).isError).toBe(true);
      expect((await h.tool('rename_file', { workspaceId: h.wsId, from: 'a.txt', to: p })).isError).toBe(true);
    }
    expect(existsSync(join(h.repo, '..', 'x.txt'))).toBe(false);
  });
});
