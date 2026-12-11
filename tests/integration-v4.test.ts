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

describe('統合: 並列で試す→比較→検証→採用', () => {
  ptyTest('Claude×2・Gemini×1 で 3 候補が作られ、検証結果が候補ごとに出て、採用の印が残る', async () => {
    const { call } = await boot();
    const started = await call('POST', '/api/runs', {
      instruction: 'do it',
      baseBranch: 'main',
      shortName: 'it',
      agents: [{ kind: 'claude', count: 2 }, { kind: 'gemini', count: 1 }],
    });
    expect(started.status).toBe(200);
    expect(started.json.failures).toEqual([]);
    const cands = started.json.candidates as Array<{ id: string; kind: string; branch: string }>;
    expect(cands.map((c) => c.kind).sort()).toEqual(['claude', 'claude', 'gemini']);
    expect(new Set(cands.map((c) => c.branch)).size).toBe(3);
    const runId = started.json.runId as string;

    // 比較: 3 候補が並び、検証は未実行
    const cmp1 = await call('GET', '/api/runs/' + runId + '/compare');
    expect(cmp1.status).toBe(200);
    expect(cmp1.json.candidates).toHaveLength(3);
    for (const c of cmp1.json.candidates) expect(c.verify.state).toBe('not-run');

    // 検証: 候補ごとの作業場で実行され、結果が候補ごとに出る
    const ver = await call('POST', '/api/runs/' + runId + '/verify', { command: 'test -f nonexistent-file' });
    expect(ver.status).toBe(200);
    expect(Object.keys(ver.json.results)).toHaveLength(3);
    const cmp2 = await call('GET', '/api/runs/' + runId + '/compare');
    for (const c of cmp2.json.candidates) expect(c.verify.state).toBe('failed');
    const ok = await call('POST', '/api/runs/' + runId + '/verify', { command: 'test -f a.txt' });
    expect(ok.status).toBe(200);
    const cmp2b = await call('GET', '/api/runs/' + runId + '/compare');
    for (const c of cmp2b.json.candidates) expect(c.verify.state).toBe('passed');

    // 採用 → 印が付き、取得し直しても残る。2 回目は 409
    const target = cands[0].id;
    // エージェントがファイルを書くまで待つ（変更が無いと採用する内容が無い）
    for (let i = 0; i < 100; i++) {
      const st = await call('GET', '/api/runs/' + runId);
      if (st.json.items.find((x: any) => x.workspaceId === target)?.changedFiles >= 1) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    const adopted = await call('POST', '/api/runs/' + runId + '/adopt', { workspaceId: target });
    expect(adopted.status).toBe(200);
    const cmp3 = await call('GET', '/api/runs/' + runId + '/compare');
    expect(cmp3.json.adopted?.workspaceId).toBe(target);
    const again = await call('POST', '/api/runs/' + runId + '/adopt', { workspaceId: cands[1].id });
    expect(again.status).toBe(409);
  }, 60_000);

  ptyTest('全種別が起動失敗なら 4xx で残骸が無く、同名接頭辞の 2 回目は連番になる', async () => {
    const { call, g } = await boot();
    const bad = await call('POST', '/api/runs', { instruction: 'x', baseBranch: 'main', agents: [{ kind: 'nope', count: 1 }] });
    expect(bad.status).toBeGreaterThanOrEqual(400);
    expect(bad.status).toBeLessThan(500);
    expect(g('branch', '--list', 'try/*').trim()).toBe('');
    const body = { instruction: 'x', baseBranch: 'main', shortName: 'dup', agents: [{ kind: 'claude', count: 1 }] };
    const r1 = await call('POST', '/api/runs', body);
    const r2 = await call('POST', '/api/runs', body);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r2.json.candidates[0].branch).not.toBe(r1.json.candidates[0].branch);
    expect(r2.json.candidates[0].branch).toMatch(/-2/);
  }, 60_000);
});

describe('統合: トークン永続化と MCP', () => {
  ptyTest('トークンファイルだけを与えた MCP が実サーバーに認証し get_run が返る', async () => {
    const { s, cfgDir, call } = await boot();
    const file = join(cfgDir, 'token');
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readFileSync(file, 'utf8').trim()).toBe(s.token);
    const run = await call('POST', '/api/runs', { instruction: 'x', baseBranch: 'main', shortName: 'mcp', agents: [{ kind: 'claude', count: 1 }] });
    expect(run.status).toBe(200);

    // 環境変数のトークンは与えず、ファイルだけで認証する
    const cfg = resolveMcpConfig({ WORKBENCH_CONFIG_DIR: cfgDir, WORKBENCH_URL: s.url });
    expect(cfg.token).toBe(s.token);
    const mcp = createMcp(cfg);
    const list = (await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' })) as { result: { tools: Array<{ name: string }> } };
    const names = list.result.tools.map((t) => t.name);
    for (const n of ['send_input', 'stop_agent', 'get_run', 'adopt_run', 'read_file', 'write_file', 'stage_commit', 'merge', 'wait']) expect(names).toContain(n);
    const res = (await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'get_run', arguments: { runId: run.json.runId } } })) as {
      result: { isError?: boolean; content: Array<{ text: string }> };
    };
    expect(res.result.isError).toBeFalsy();
    expect(JSON.parse(res.result.content[0].text).id).toBe(run.json.runId);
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
