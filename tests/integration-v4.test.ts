// T9: 本物の配線（startServer・実 git・擬似エージェント sh・MCP・トークンファイル）での主要な流れ
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { createMcp, resolveMcpConfig } from '../src/mcp/server';
import { spawnPty } from '../src/server/pty';
import { startServer, type Started } from '../src/server/start';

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

async function boot() {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-it4-')));
  const repo = join(tmp, 'repo');
  const cfgDir = join(tmp, 'cfg');
  mkdirSync(repo);
  process.env.WORKBENCH_CONFIG_DIR = cfgDir;
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  g('config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'a.txt'), 'base\n');
  const kind = (id: string) => ({ id, label: id, command: 'sh', args: ['-c', 'echo made-by-' + id + ' > ' + id + '.txt; exec cat'] });
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ agents: [kind('claude'), kind('gemini')] }));
  g('add', '.');
  g('commit', '-qm', 'init');
  const webRoot = join(tmp, 'noweb');
  const s: Started = await startServer({ repo, port: 0, webRoot });
  cleanups.push(() => s.close());
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(s.url.replace(/\/$/, '') + path, {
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
    return { status: res.status, json };
  };
  // 設定の承認（未承認だと種別が使えない）
  const trust = await call('GET', '/api/config-trust');
  if (trust.json.required && !trust.json.approved) expect((await call('POST', '/api/config-trust', { hash: trust.json.hash })).status).toBe(200);
  return { s, repo, cfgDir, webRoot, g, call };
}

describe('統合: トークン永続化と MCP', () => {
  ptyTest('トークンファイルだけを与えた MCP が実サーバーに認証し list_workspaces が返る', async () => {
    const { s, cfgDir } = await boot();
    const file = join(cfgDir, 'token');
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readFileSync(file, 'utf8').trim()).toBe(s.token);

    // 環境変数のトークンは与えず、ファイルだけで認証する
    const cfg = resolveMcpConfig({ WORKBENCH_CONFIG_DIR: cfgDir, WORKBENCH_URL: s.url });
    expect(cfg.token).toBe(s.token);
    const mcp = createMcp(cfg);
    const list = (await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' })) as { result: { tools: Array<{ name: string }> } };
    const names = list.result.tools.map((t) => t.name);
    for (const n of ['send_input', 'stop_agent', 'read_file', 'write_file', 'stage_commit', 'merge', 'wait']) expect(names).toContain(n);
    const res = (await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_workspaces', arguments: {} } })) as {
      result: { isError?: boolean; content: Array<{ text: string }> };
    };
    expect(res.result.isError).toBeFalsy();
    expect(Array.isArray(JSON.parse(res.result.content[0].text))).toBe(true);
  }, 60_000);

  test('再起動後も同じトークン。保存しない設定では変わりファイルが消える', async () => {
    const first = await boot();
    const t1 = first.s.token;
    await first.s.close();
    cleanups.length = 0;
    const second = await startServer({ repo: first.repo, port: 0, webRoot: first.webRoot });
    cleanups.push(() => second.close());
    expect(second.token).toBe(t1);
    await second.close();
    cleanups.length = 0;
    writeFileSync(join(first.cfgDir, 'settings.json'), JSON.stringify({ persistToken: false }));
    const third = await startServer({ repo: first.repo, port: 0, webRoot: first.webRoot });
    cleanups.push(() => third.close());
    expect(third.token).not.toBe(t1);
    expect(() => statSync(join(first.cfgDir, 'token'))).toThrow();
  }, 60_000);
});
