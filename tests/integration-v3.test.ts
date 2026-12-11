// T10: 並列で試す→比較→採用→片付け の一気通貫（本物の配線・実 git リポジトリ・sh/cat 擬似エージェント）
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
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
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const TOKEN = 'tok-v3';
type Item = { workspaceId: string; branch: string };

async function start() {
  const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-it3-'))), 'repo');
  mkdirSync(repo);
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  g('config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'a.txt'), 'base\n');
  writeFileSync(
    join(repo, 'workbench.config.json'),
    JSON.stringify({
      agents: [
        { id: 'fakea', label: 'A', command: 'sh', args: ['-c', 'exec cat'] },
        { id: 'fakeb', label: 'B', command: 'sh', args: ['-c', 'exec cat'] },
      ],
    }),
  );
  g('add', '.');
  g('commit', '-qm', 'init');
  const app = await buildApp({ repo, token: TOKEN });
  await app.listen({ port: 0, host: '127.0.0.1' });
  cleanups.push(() => app.close());
  const port = (app.server.address() as AddressInfo).port;
  const headers = { host: '127.0.0.1:' + port, 'x-workbench': '1', authorization: 'Bearer ' + TOKEN };
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown) =>
    app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as object }) });
  const wsList = async () => (await call('GET', '/api/workspaces')).json() as Array<{ id: string; path: string; branch: string; isMain?: boolean }>;
  const create = async (shortName: string, instruction = 'do the thing') => {
    const res = await call('POST', '/api/runs', { instruction, baseBranch: 'main', shortName, kindIds: ['fakea', 'fakeb'] });
    expect(res.statusCode).toBe(200);
    const { run, failures } = res.json();
    expect(failures).toEqual([]);
    const all = await wsList();
    const paths: Record<string, string> = {};
    for (const i of run.items as Item[]) paths[i.workspaceId] = all.find((w) => w.id === i.workspaceId)!.path;
    return { run, paths };
  };
  return { repo, g, port, call, wsList, create };
}

describe('integration v3', () => {
  ptyTest('2 種別で run を作成し、各端末に指示が届く。変更後に変更数と差分行数が更新される', async () => {
    const { call, create } = await start();
    const { run, paths } = await create('it1', 'hello-instruction');
    expect((run.items as Item[]).map((i) => i.branch).sort()).toEqual(['try/it1-fakea', 'try/it1-fakeb']);
    for (const item of run.items as Item[]) {
      const [agent] = (await call('GET', '/api/workspaces/' + item.workspaceId + '/agents')).json();
      let out = '';
      for (let i = 0; i < 80 && !out.includes('hello-instruction'); i++) {
        out = (await call('GET', '/api/agents/' + agent.id + '/output?plain=1')).json().output;
        if (!out.includes('hello-instruction')) await sleep(100);
      }
      expect(out).toContain('hello-instruction');
    }
    const before = (await call('GET', '/api/runs/' + run.id)).json();
    expect(before.items.every((i: { changedFiles: number }) => i.changedFiles === 0)).toBe(true);
    const first = run.items[0].workspaceId;
    writeFileSync(join(paths[first], 'n.txt'), '1\n2\n3\n');
    const after = (await call('GET', '/api/runs/' + run.id)).json();
    const it = after.items.find((i: Item) => i.workspaceId === first);
    expect(it.changedFiles).toBe(1);
    expect(it.diffLines).toBeGreaterThanOrEqual(3);
  }, 30_000);

  ptyTest('比較 API: 2 作業場、元ブランチ対 1 作業場（未コミット含む）', async () => {
    const { call, create, wsList } = await start();
    const { run, paths } = await create('it2');
    const [a, b] = (run.items as Item[]).map((i) => i.workspaceId);
    writeFileSync(join(paths[a], 'fa.txt'), 'a\n');
    writeFileSync(join(paths[b], 'fb.txt'), 'b\n');
    // 未コミットを含む差分（元ブランチ対 1 作業場）
    const d = (await call('GET', '/api/workspaces/' + a + '/diff?base=main')).json();
    expect(d.text).toContain('fa.txt');
    expect(d.text).not.toContain('fb.txt');
    // commit すると 2 作業場の比較に出る
    for (const [id, f] of [[a, 'fa.txt'], [b, 'fb.txt']]) {
      await call('POST', '/api/workspaces/' + id + '/stage', { files: [f] });
      expect((await call('POST', '/api/workspaces/' + id + '/commit', { message: 'add ' + f })).statusCode).toBe(200);
    }
    const paths2 = (x: { path: string }[]) => x.map((e) => e.path);
    const cmp = (await call('GET', '/api/compare?left=' + a + '&right=' + b)).json();
    expect(paths2(cmp.left)).toEqual(['fa.txt']);
    expect(paths2(cmp.right)).toEqual(['fb.txt']);
    const main = (await wsList()).find((w) => w.isMain)!;
    const vsBase = (await call('GET', '/api/compare?left=' + main.id + '&right=' + a)).json();
    expect(paths2(vsBase.right)).toEqual(['fa.txt']);
    expect(vsBase.left).toEqual([]);
  }, 30_000);

  ptyTest('採用で commit・merge され、片付け指定なら残りが削除され、指定なしなら残る', async () => {
    const { call, create, wsList, g } = await start();
    const x = await create('it3');
    const [a, b] = (x.run.items as Item[]).map((i) => i.workspaceId);
    writeFileSync(join(x.paths[a], 'adopted.txt'), 'yes\n');
    const r = await call('POST', '/api/runs/' + x.run.id + '/adopt', { workspaceId: a, cleanup: true });
    expect(r.statusCode).toBe(200);
    expect(r.json().committed).toBe(true);
    expect(r.json().removed).toEqual([b]);
    expect(g('ls-files')).toContain('adopted.txt');
    const ids = (await wsList()).map((w) => w.id);
    expect(ids).toContain(a);
    expect(ids).not.toContain(b);
    expect(existsSync(x.paths[b])).toBe(false);

    const y = await create('it3b');
    const [c, d] = (y.run.items as Item[]).map((i) => i.workspaceId);
    writeFileSync(join(y.paths[c], 'kept.txt'), 'k\n');
    expect((await call('POST', '/api/runs/' + y.run.id + '/adopt', { workspaceId: c })).statusCode).toBe(200);
    expect((await wsList()).map((w) => w.id)).toContain(d);
  }, 40_000);

  ptyTest('衝突する採用は中止され、作業ツリーが clean に戻る', async () => {
    const { call, create, g, repo } = await start();
    const x = await create('it4');
    const a = x.run.items[0].workspaceId;
    writeFileSync(join(x.paths[a], 'a.txt'), 'from-branch\n');
    writeFileSync(join(repo, 'a.txt'), 'from-main\n');
    g('commit', '-qam', 'main change');
    const r = await call('POST', '/api/runs/' + x.run.id + '/adopt', { workspaceId: a });
    expect(r.statusCode).toBe(409);
    expect(JSON.stringify(r.json())).toContain('a.txt');
    expect(g('status', '--porcelain').trim()).toBe('');
    expect(existsSync(join(repo, '.git', 'MERGE_HEAD'))).toBe(false);
    expect(g('show', 'HEAD:a.txt')).toBe('from-main\n');
  }, 30_000);

  ptyTest('MCP 経由の並列で試すが API と同じ結果になる', async () => {
    const { call, port } = await start();
    const mcp = createMcp({ baseUrl: 'http://127.0.0.1:' + port, token: TOKEN });
    const res = (await mcp.handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'create_run', arguments: { instruction: 'via mcp', baseBranch: 'main', shortName: 'it5', kindIds: ['fakea', 'fakeb'] } },
    })) as { result: { isError?: boolean; content: Array<{ text: string }> } };
    expect(res.result.isError).toBeFalsy();
    const viaMcp = JSON.parse(res.result.content[0].text);
    expect(viaMcp.failures).toEqual([]);
    const viaApi = (await call('GET', '/api/runs/' + viaMcp.run.id)).json();
    const branches = (viaApi.items as Item[]).map((i) => i.branch).sort();
    expect(branches).toEqual((viaMcp.run.items as Item[]).map((i) => i.branch).sort());
    expect(branches).toEqual(['try/it5-fakea', 'try/it5-fakeb']);
  }, 30_000);
});
