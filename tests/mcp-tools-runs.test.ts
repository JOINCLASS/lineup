// T7: MCP の verify・compare・2候補 diff・config-trust 状態が HTTP と同じ結果・同じエラーになる
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { createMcp } from '../src/mcp/server';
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
  const token = 'tok-runs';
  const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-mcpr-'))), 'repo');
  mkdirSync(repo);
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  g('config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ agents: [{ id: 'fake1', label: 'f1', command: 'sh', args: ['-c', 'exec cat'] }] }));
  g('add', '.');
  g('commit', '-qm', 'init');
  const app = await buildApp({ repo, token });
  await app.listen({ port: 0, host: '127.0.0.1' });
  cleanups.push(() => app.close());
  const port = (app.server.address() as AddressInfo).port;
  const headers = { host: '127.0.0.1:' + port, 'x-workbench': '1', authorization: 'Bearer ' + token };
  const mcp = createMcp({ baseUrl: `http://127.0.0.1:${port}`, token });
  let n = 0;
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const res = (await mcp.handle({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } })) as {
      result: { isError?: boolean; content: Array<{ text: string }> };
    };
    return { isError: !!res.result.isError, text: res.result.content[0].text };
  };
  const http = async (method: 'GET' | 'POST', url: string, payload?: unknown) => {
    const r = await app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as object }) });
    return { isError: r.statusCode >= 400, text: r.body };
  };
  return { repo, tool, http };
}

async function makeRun(h: Awaited<ReturnType<typeof start>>) {
  const created = JSON.parse((await h.http('POST', '/api/runs', { instruction: 'x', baseBranch: 'main', shortName: 'm1', kindIds: ['fake1'] })).text);
  const run = created.run;
  const ids: string[] = run.items.map((i: { workspaceId: string }) => i.workspaceId);
  const list = JSON.parse((await h.http('GET', '/api/workspaces')).text) as Array<{ id: string; path: string }>;
  writeFileSync(join(list.find((w) => w.id === ids[0])!.path, 'b.txt'), 'b\n');
  return { runId: run.id as string, ids };
}

describe('MCP verify・compare・config-trust', () => {
  ptyTest('verify が HTTP と同じ結果を返す', async () => {
    const h = await start();
    const { runId } = await makeRun(h);
    const m = await h.tool('verify_run', { runId, command: 'echo hi' });
    const r = await h.http('POST', `/api/runs/${runId}/verify`, { command: 'echo hi' });
    expect(m.isError).toBe(false);
    const strip = (t: string) => JSON.parse(t, (k, v) => (k === 'durationMs' ? 0 : v));
    expect(strip(m.text)).toEqual(strip(r.text));
    expect(JSON.parse(m.text).state).toBe('done');
  });

  ptyTest('compare が runs/:id/compare と同じ結果を返す', async () => {
    const h = await start();
    const { runId } = await makeRun(h);
    const m = await h.tool('compare_run', { runId });
    const r = await h.http('GET', `/api/runs/${runId}/compare`);
    expect(m.isError).toBe(false);
    const strip = (t: string) => JSON.parse(t, (k, v) => (k === 'elapsedMs' ? 0 : v));
    expect(strip(m.text)).toEqual(strip(r.text));
    expect(JSON.parse(m.text).candidates[0].changedFiles).toBe(1);
  });

  ptyTest('2 候補 diff が HTTP と同じ結果を返す', async () => {
    const h = await start();
    const { runId, ids } = await makeRun(h);
    const m = await h.tool('diff_candidates', { runId, file: 'b.txt', a: ids[0], b: ids[0] });
    const r = await h.http('GET', `/api/runs/${runId}/diff?file=b.txt&a=${ids[0]}&b=${ids[0]}`);
    expect(m.isError).toBe(false);
    expect(m.text).toBe(r.text);
  });

  test('config-trust 状態が HTTP と同じ結果を返す', async () => {
    const h = await start();
    const m = await h.tool('get_config_trust');
    const r = await h.http('GET', '/api/config-trust');
    expect(m.isError).toBe(false);
    expect(m.text).toBe(r.text);
  });

  test('存在しない run ID・不正な引数が HTTP と同じエラーになる', async () => {
    const h = await start();
    const cases: Array<[string, Record<string, unknown>, 'GET' | 'POST', string, unknown?]> = [
      ['compare_run', { runId: 'nope' }, 'GET', '/api/runs/nope/compare'],
      ['verify_run', { runId: 'nope', command: 'true' }, 'POST', '/api/runs/nope/verify', { command: 'true' }],
      ['diff_candidates', { runId: 'nope', file: 'a.txt', a: 'x', b: 'y' }, 'GET', '/api/runs/nope/diff?file=a.txt&a=x&b=y'],
      ['diff_candidates', { runId: 'nope', file: '../x', a: 'x', b: 'y' }, 'GET', '/api/runs/nope/diff?file=..%2Fx&a=x&b=y'],
      ['diff_candidates', { runId: 'nope', a: 'x', b: 'y' }, 'GET', '/api/runs/nope/diff?a=x&b=y'],
    ];
    for (const [name, args, method, url, body] of cases) {
      const m = await h.tool(name, args);
      const r = await h.http(method, url, body);
      expect(r.isError).toBe(true);
      expect(m.isError).toBe(true);
      expect(m.text).toBe(r.text);
    }
  });
});
