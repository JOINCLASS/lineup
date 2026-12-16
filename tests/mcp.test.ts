// T9: MCP サーバー（稼働中サーバーの HTTP API を呼ぶ）と AGENTS.md
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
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
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ idleSeconds: 0.3, agents: [{ id: 'fake1', label: 'f1', command: 'sh', args: ['-c', 'exec cat'] }, { id: 'attn', label: 'attn', command: 'sh', args: ['-c', 'echo NEED-HUMAN; exec cat'], attentionPattern: 'NEED-HUMAN', attentionReason: '確認画面です。端末で判断してください' }] }));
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
    for (const n of ['list_workspaces', 'create_workspace', 'start_agent', 'wait_agent', 'get_agent_output', 'get_diff']) {
      expect(names).toContain(n);
    }
    for (const gone of ['create_run', 'get_run', 'adopt_run', 'verify_run', 'compare_run', 'diff_candidates']) {
      expect(names).not.toContain(gone);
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

  ptyTest('エージェント起動・待ち合わせ・出力取得ができる', async () => {
    const { tool } = await start();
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

  const NINE = ['send_input', 'stop_agent', 'read_file', 'write_file', 'stage_commit', 'merge', 'wait'];

  test('ツール一覧に9ツールすべてが出る', async () => {
    const { rpc } = await start();
    const res = (await rpc('tools/list')) as { result: { tools: Array<{ name: string }> } };
    const names = res.result.tools.map((t) => t.name);
    for (const n of NINE) expect(names).toContain(n);
  });

  test('各ツールが対応する既存APIを呼ぶ', async () => {
    const calls: Array<{ method: string; path: string; query: string; body: any }> = [];
    const fake = (async (url: URL, init: RequestInit) => {
      calls.push({ method: init.method!, path: url.pathname, query: url.search, body: init.body ? JSON.parse(String(init.body)) : undefined });
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;
    const mcp = createMcp({ baseUrl: 'http://x', token: 't' }, fake);
    let n = 0;
    const call = (name: string, args: Record<string, unknown>) => mcp.handle({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } });
    await call('send_input', { agentId: 'a1', data: 'hi' });
    await call('stop_agent', { agentId: 'a1' });
    await call('read_file', { workspaceId: 'w1', path: 'a.txt' });
    await call('write_file', { workspaceId: 'w1', path: 'a.txt', content: 'z' });
    await call('stage_commit', { workspaceId: 'w1', files: ['a.txt'], message: 'm' });
    await call('merge', { workspaceId: 'w1', mode: 'merge' });
    await call('wait', { agentId: 'a1', until: 'exited', timeout: 5 });
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'POST /api/agents/a1/input',
      'POST /api/agents/a1/stop',
      'GET /api/workspaces/w1/file',
      'PUT /api/workspaces/w1/file',
      'POST /api/workspaces/w1/stage',
      'POST /api/workspaces/w1/commit',
      'POST /api/workspaces/w1/merge',
      'GET /api/agents/a1/wait',
    ]);
    expect(calls[0].body).toEqual({ data: 'hi' });
    expect(calls[2].query).toBe('?path=a.txt');
    expect(calls[4].body).toEqual({ files: ['a.txt'] });
    expect(calls[5].body).toEqual({ message: 'm' });
  });

  test('read_file / write_file / stage_commit が実サーバーで動き、範囲外パスの write_file はエラーになる', async () => {
    const { tool, g } = await start();
    const ws = await tool('create_workspace', { branch: 'feat/rw' });
    expect((await tool('write_file', { workspaceId: ws.data.id, path: 'n.txt', content: 'hello\n' })).isError).toBe(false);
    expect((await tool('read_file', { workspaceId: ws.data.id, path: 'n.txt' })).data.content).toBe('hello\n');
    expect((await tool('write_file', { workspaceId: ws.data.id, path: '../escape.txt', content: 'x' })).isError).toBe(true);
    expect((await tool('write_file', { workspaceId: ws.data.id, path: '.git/config', content: 'x' })).isError).toBe(true);
    expect((await tool('write_file', { workspaceId: ws.data.id, path: '/etc/evil', content: 'x' })).isError).toBe(true);
    const sc = await tool('stage_commit', { workspaceId: ws.data.id, files: ['n.txt'], message: 'add n' });
    expect(sc.isError).toBe(false);
    expect(g('log', '--oneline', 'feat/rw')).toContain('add n');
  });

  test('wait: 上限を超える指定は上限に丸められる', async () => {
    let query = '';
    const fake = (async (url: URL) => {
      query = url.search;
      return new Response('{}');
    }) as unknown as typeof fetch;
    const mcp = createMcp({ baseUrl: 'http://x', token: 't' }, fake);
    await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'wait', arguments: { agentId: 'a', timeout: 99999 } } });
    expect(new URLSearchParams(query).get('timeout')).toBe('600');
    expect(new URLSearchParams(query).get('until')).toBe('idle');
  });

  test('wait: since が API クエリに渡る（now / 整数）', async () => {
    const queries: string[] = [];
    const fake = (async (url: URL) => {
      queries.push(url.search);
      return new Response('{}');
    }) as unknown as typeof fetch;
    const mcp = createMcp({ baseUrl: 'http://x', token: 't' }, fake);
    const call = (args: Record<string, unknown>) => mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'wait', arguments: args } });
    await call({ agentId: 'a', since: 'now' });
    await call({ agentId: 'a', since: 42 });
    await call({ agentId: 'a' });
    expect(new URLSearchParams(queries[0]).get('since')).toBe('now');
    expect(new URLSearchParams(queries[1]).get('since')).toBe('42');
    expect(new URLSearchParams(queries[2]).has('since')).toBe(false);
  });

  ptyTest('wait の since が実サーバーで動く（send_input の位置を渡す）', async () => {
    const { tool } = await start();
    const ws = await tool('create_workspace', { branch: 'feat/since' });
    const a = await tool('start_agent', { workspaceId: ws.data.id, kindId: 'fake1' });
    await tool('wait', { agentId: a.data.id, until: 'idle', timeout: 20 });
    const i1 = await tool('send_input', { agentId: a.data.id, data: 'old\r' });
    expect(Number.isInteger(i1.data.position)).toBe(true);
    await new Promise((r) => setTimeout(r, 1000)); // old の echo と cat 出力が出切るのを待つ
    const i2 = await tool('send_input', { agentId: a.data.id, data: 'new\r' });
    const w = await tool('wait', { agentId: a.data.id, until: 'idle', since: i2.data.position, timeout: 20 });
    expect(w.isError).toBe(false);
    expect(w.data.output ?? '').not.toContain('old');
    await new Promise((r) => setTimeout(r, 1000));
    const w2 =await tool('wait', { agentId: a.data.id, until: 'idle', since: 'now', timeout: 5 });
    expect(w2.data.output ?? '').not.toContain('new');
  }, 60_000);

  ptyTest('wait がタイムアウト・入力待ち・完了で返る', async () => {
    const { tool } = await start();
    const ws = await tool('create_workspace', { branch: 'feat/wait' });
    const a = await tool('start_agent', { workspaceId: ws.data.id, kindId: 'fake1' });
    const idle = await tool('wait', { agentId: a.data.id, until: 'idle', timeout: 20 });
    expect(idle.data.timedOut).toBe(false);
    expect(idle.data.status).toBe('idle');
    const to = await tool('wait', { agentId: a.data.id, until: 'exited', timeout: 0.3 });
    expect(to.isError).toBe(false);
    expect(to.data.timedOut).toBe(true);
    await tool('stop_agent', { agentId: a.data.id });
    const done = await tool('wait', { agentId: a.data.id, until: 'exited', timeout: 20 });
    expect(done.data.timedOut).toBe(false);
    expect(done.data.status).toBe('exited');
  }, 60_000);

  ptyTest('wait が needs-attention と理由を返し、それ以外では理由を含まない', async () => {
    const { tool } = await start();
    const ws = await tool('create_workspace', { branch: 'feat/attn' });
    const a = await tool('start_agent', { workspaceId: ws.data.id, kindId: 'attn' });
    const w = await tool('wait', { agentId: a.data.id, until: 'idle', timeout: 20 });
    expect(w.data.status).toBe('needs-attention');
    expect(w.data.attentionReason).toBe('確認画面です。端末で判断してください');
    expect(w.data.session.attentionReason).toBe('確認画面です。端末で判断してください');
    const b = await tool('start_agent', { workspaceId: ws.data.id, kindId: 'fake1' });
    const w2 = await tool('wait', { agentId: b.data.id, until: 'idle', timeout: 20 });
    expect(w2.data.status).not.toBe('needs-attention');
    expect('attentionReason' in w2.data).toBe(false);
    expect('attentionReason' in w2.data.session).toBe(false);
    await tool('stop_agent', { agentId: a.data.id });
    await tool('stop_agent', { agentId: b.data.id });
  }, 60_000);

  function tokenDir(content: string | null, mode = 0o600) {
    const dir = mkdtempSync(join(tmpdir(), 'wb-tokdir-'));
    if (content !== null) {
      writeFileSync(join(dir, 'token'), content, { mode });
      chmodSync(join(dir, 'token'), mode);
    }
    return dir;
  }

  test('トークンファイルだけを与えたMCPが認証に成功する', async () => {
    const token = 'ab'.repeat(24);
    const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-mcpf-'))), 'repo');
    mkdirSync(repo);
    const g = (...a: string[]) => execFileSync('git', a, { cwd: repo });
    g('init', '-q', '-b', 'main');
    g('config', 'user.email', 't@example.com');
    g('config', 'user.name', 't');
    g('config', 'commit.gpgsign', 'false');
    writeFileSync(join(repo, 'a.txt'), 'a\n');
    g('add', '.');
    g('commit', '-qm', 'init');
    const app = await buildApp({ repo, token });
    await app.listen({ port: 0, host: '127.0.0.1' });
    cleanups.push(() => app.close());
    const port = (app.server.address() as AddressInfo).port;
    const cfg = resolveMcpConfig({ WORKBENCH_CONFIG_DIR: tokenDir(token + '\n'), WORKBENCH_URL: `http://127.0.0.1:${port}` });
    expect(cfg.token).toBe(token);
    const list = { jsonrpc: '2.0' as const, id: 1, method: 'tools/call', params: { name: 'list_workspaces', arguments: {} } };
    const r = (await createMcp(cfg).handle(list)) as { result: { isError?: boolean } };
    expect(r.result.isError).toBeUndefined();
    const rb = (await createMcp({ ...cfg, token: 'wrong' }).handle(list)) as { result: { isError?: boolean } };
    expect(rb.result.isError).toBe(true);
  });

  test('環境変数のトークン指定がファイルより優先される', () => {
    const cfg = resolveMcpConfig({ WORKBENCH_TOKEN: 'from-env', WORKBENCH_CONFIG_DIR: tokenDir('cd'.repeat(24)) });
    expect(cfg.token).toBe('from-env');
  });

  test('トークンファイルが無い・権限過大・空の場合は原因を示すエラーで失敗する', () => {
    expect(() => resolveMcpConfig({ WORKBENCH_CONFIG_DIR: tokenDir(null) })).toThrow(/token.*がありません/);
    expect(() => resolveMcpConfig({ WORKBENCH_CONFIG_DIR: tokenDir('ab'.repeat(24), 0o644) })).toThrow(/権限/);
    expect(() => resolveMcpConfig({ WORKBENCH_CONFIG_DIR: tokenDir('\n') })).toThrow(/空/);
  });

  test('トークンが環境変数にもファイルにも無いと明確なエラーになる', () => {
    const empty = mkdtempSync(join(tmpdir(), 'wb-tok-'));
    expect(() => resolveMcpConfig({ WORKBENCH_CONFIG_DIR: empty })).toThrow(McpConfigError);
    expect(() => resolveMcpConfig({ WORKBENCH_CONFIG_DIR: empty })).toThrow(/トークンファイル.*がありません/);
    expect(resolveMcpConfig({ WORKBENCH_TOKEN: 't', WORKBENCH_URL: 'http://127.0.0.1:1' })).toEqual({ baseUrl: 'http://127.0.0.1:1', token: 't' });
  });

  test('agents_status / agents_rescan が REST と同じ結果を返す', async () => {
    // この Mac の本物の CLI ではなく、すぐ答える代わりのコマンドで検出させる（負荷が高いと本物の --version が 3 秒を超え、2回の検出で結果が揺れていた）
    const bin = realpathSync(mkdtempSync(join(tmpdir(), 'wb-mcp-bin-')));
    for (const c of ['claude', 'codex', 'gemini', 'aider', 'ollama']) {
      writeFileSync(join(bin, c), '#!/bin/sh\necho "' + c + ' 1.0.0"\nexit 0\n', { mode: 0o755 });
    }
    // 再検出はログインシェルから PATH を取り直す。この Mac のシェル設定を読まないよう、今の PATH をそのまま返す代わりのシェルにする
    writeFileSync(join(bin, 'login-shell'), '#!/bin/sh\nprintf %s "$PATH"\n', { mode: 0o755 });
    const prev = { PATH: process.env.PATH, SHELL: process.env.SHELL };
    process.env.PATH = `${bin}:/usr/bin:/bin`;
    process.env.SHELL = join(bin, 'login-shell');
    cleanups.push(async () => { process.env.PATH = prev.PATH; process.env.SHELL = prev.SHELL; });
    const { rpc, tool } = await start();
    const names = ((await rpc('tools/list')) as { result: { tools: Array<{ name: string }> } }).result.tools.map((t) => t.name);
    expect(names).toContain('agents_status');
    expect(names).toContain('agents_rescan');
    expect(names).toContain('list_workspaces');
    const st = await tool('agents_status');
    expect(st.isError).toBe(false);
    const rs = await tool('agents_rescan');
    expect(rs.isError).toBe(false);
    expect(rs.data).toEqual(st.data);
    expect(st.data.agents.map((a: { id: string }) => a.id)).toEqual(expect.arrayContaining(['claude', 'codex', 'gemini', 'aider', 'ollama']));
  }, 20000);

  test('AGENTS.md に新 API の curl 例が含まれる', () => {
    const md = readFileSync(join(__dirname, '..', 'AGENTS.md'), 'utf8');
    for (const p of ['api/workspaces', 'stage', 'commit', 'merge', 'push', '/pr', 'wait', 'npm run mcp']) expect(md).toContain(p);
    expect(md).toMatch(/curl[^\n]*api\/workspaces/);
    expect(md).not.toMatch(/api\/runs|api\/compare|run-completed/);
  });
});
