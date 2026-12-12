// T10: 本物の配線（startServer・実 git・擬似エージェント sh）で、採用・比較・rename・wait・CSP・設定承認の流れを通す
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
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

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function boot(extraConfig: Record<string, unknown> = {}) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-it6-')));
  const repo = join(tmp, 'repo');
  mkdirSync(repo);
  process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'cfg');
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  g('config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'a.txt'), 'base\n');
  // 擬似エージェント: 自分の名前のファイルを作り、その後は入力を echo する
  const kind = (id: string) => ({ id, label: id, command: 'sh', args: ['-c', `echo made-by-${id} > ${id}.txt; echo before-input; exec cat`] });
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ agents: [kind('claude'), kind('gemini')], ...extraConfig }));
  g('add', '.');
  g('commit', '-qm', 'init');
  g('checkout', '-q', '-b', 'dev');
  writeFileSync(join(repo, 'dev.txt'), 'dev\n');
  g('add', '.');
  g('commit', '-qm', 'dev');
  g('checkout', '-q', 'main');
  const s = await startServer({ repo, port: 0, webRoot: join(tmp, 'noweb') });
  cleanups.push(() => s.close());
  const raw = (method: string, path: string, body?: unknown, auth = true) =>
    fetch(s.url.replace(/\/$/, '') + path, {
      method,
      headers: { 'x-workbench': '1', ...(auth ? { authorization: 'Bearer ' + s.token } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await raw(method, path, body);
    const text = await res.text();
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
    return { status: res.status, json };
  };
  const approve = async () => {
    const t = await call('GET', '/api/config-trust');
    expect((await call('POST', '/api/config-trust', { hash: t.json.hash })).status).toBe(200);
  };
  await approve();
  const startRun = async (baseBranch: string, agents: Array<{ kind: string; count: number }>) => {
    const r = await call('POST', '/api/runs', { instruction: 'do it', baseBranch, shortName: 'it', agents });
    expect(r.status).toBe(200);
    const cands = r.json.candidates as Array<{ id: string; kind: string; branch: string }>;
    const all = (await call('GET', '/api/workspaces')).json as Array<{ id: string; path: string }>;
    const paths = cands.map((c) => all.find((w) => w.id === c.id)!.path);
    for (let i = 0; i < 100 && !paths.every((p, k) => existsSync(join(p, `${cands[k].kind}.txt`))); i++) await sleep(100);
    return { runId: r.json.runId as string, cands, paths };
  };
  return { repo, g, s, call, raw, approve, startRun };
}

describe('統合 v6: 採用', () => {
  ptyTest('3候補の同時採用は1件成功・2件409で、メイン作業場がきれい', async () => {
    const { g, call, startRun } = await boot();
    const { runId, cands } = await startRun('main', [
      { kind: 'claude', count: 2 },
      { kind: 'gemini', count: 1 },
    ]);
    const results = await Promise.all(cands.map((c) => call('POST', `/api/runs/${runId}/adopt`, { workspaceId: c.id })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    for (const r of results.filter((r) => r.status === 409)) expect(String(r.json.reason ?? '')).not.toBe('');
    expect(g('status', '--porcelain').trim()).toBe('');
  }, 60_000);

  ptyTest('dev から作った作業場は dev に採用され、main には入らない', async () => {
    const { g, call, startRun } = await boot();
    g('checkout', '-q', 'dev'); // 採用はメイン作業場で行うので、元ブランチを開いておく
    const { runId, cands } = await startRun('dev', [{ kind: 'claude', count: 1 }]);
    expect((await call('POST', `/api/runs/${runId}/adopt`, { workspaceId: cands[0].id })).status).toBe(200);
    expect(g('show', 'dev:claude.txt')).toContain('made-by-claude');
    expect(() => g('show', 'main:claude.txt')).toThrow();
    expect(g('status', '--porcelain').trim()).toBe('');
  }, 60_000);

  ptyTest('採用後の比較の数字が元ブランチとの差分と一致する', async () => {
    const { call, startRun } = await boot();
    const { runId, cands, paths } = await startRun('main', [
      { kind: 'claude', count: 1 },
      { kind: 'gemini', count: 1 },
    ]);
    // 未コミットの変更を足す（比較は未コミットを含む）
    writeFileSync(join(paths[1], 'a.txt'), 'base\nextra1\nextra2\n');
    expect((await call('POST', `/api/runs/${runId}/adopt`, { workspaceId: cands[0].id })).status).toBe(200);
    const cmp = (await call('GET', `/api/runs/${runId}/compare`)).json;
    const other = cmp.candidates.find((c: { id: string }) => c.id === cands[1].id);
    // 元ブランチ（採用後の main）との差分を git で直接数える（untracked は intent-to-add で含める）
    execFileSync('git', ['add', '-N', '.'], { cwd: paths[1] });
    const mb = execFileSync('git', ['merge-base', 'main', 'HEAD'], { cwd: paths[1], encoding: 'utf8' }).trim();
    const num = execFileSync('git', ['diff', '--numstat', mb], { cwd: paths[1], encoding: 'utf8' })
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((l) => l.split('\t'));
    expect(other.changedFiles).toBe(num.length);
    expect(other.additions).toBe(num.reduce((n, r) => n + Number(r[0]), 0));
    expect(other.deletions).toBe(num.reduce((n, r) => n + Number(r[1]), 0));
    expect(cmp.adopted?.workspaceId).toBe(cands[0].id);
  }, 60_000);
});

describe('統合 v6: rename・フォルダ', () => {
  test('setup.txt を Setup.txt に変更でき、フォルダを確認つきで削除できる', async () => {
    const { call } = await boot();
    const ws = (await call('POST', '/api/workspaces', { branch: 'feat/ren' })).json;
    const f = `/api/workspaces/${ws.id}/file`;
    expect((await call('POST', f + '/create', { path: 'setup.txt', content: 's' })).status).toBe(200);
    expect((await call('POST', f + '/rename', { from: 'setup.txt', to: 'Setup.txt' })).status).toBe(200);
    expect(readdirSync(ws.path)).toContain('Setup.txt');
    expect(readdirSync(ws.path)).not.toContain('setup.txt');
    expect((await call('POST', f + '/rename', { from: 'nothing.txt', to: 'x.txt' })).status).toBeGreaterThanOrEqual(400);
    expect((await call('POST', f + '/rename', { from: 'Setup.txt', to: 'a.txt' })).status).toBe(409);

    await call('POST', f + '/create', { path: 'dir/one.txt', content: '1' });
    await call('POST', f + '/create', { path: 'dir/sub/two.txt', content: '2' });
    const folder = `/api/workspaces/${ws.id}/folder`;
    const info = await call('GET', folder + '?path=dir');
    expect(info.json).toMatchObject({ files: 2, folders: 1 });
    expect((await call('POST', f + '/rename', { from: 'dir', to: 'dir2' })).status).toBe(200);
    expect(existsSync(join(ws.path, 'dir2/sub/two.txt'))).toBe(true);
    expect((await call('DELETE', folder + '?path=dir2')).status).toBe(200);
    expect(existsSync(join(ws.path, 'dir2'))).toBe(false);
  });
});

describe('統合 v6: wait', () => {
  ptyTest('since=now は入力後の出力のみ返し、input の position も使える', async () => {
    const { call } = await boot();
    const ws = (await call('POST', '/api/workspaces', { branch: 'feat/wait' })).json;
    const agent = (await call('POST', `/api/workspaces/${ws.id}/agents`, { kindId: 'claude' })).json;
    const aid = agent.id as string;
    const seen = await call('GET', `/api/agents/${aid}/wait?until=pattern&re=before-input&timeout=10`);
    expect(seen.json.timedOut).toBe(false);

    const nowWait = call('GET', `/api/agents/${aid}/wait?until=pattern&re=after-now&since=now&timeout=10`);
    await sleep(200);
    await call('POST', `/api/agents/${aid}/input`, { data: 'after-now\n' });
    const r = (await nowWait).json;
    expect(r.timedOut).toBe(false);
    expect(r.output).toContain('after-now');
    expect(r.output).not.toContain('before-input');

    const inp = await call('POST', `/api/agents/${aid}/input`, { data: 'second-line\n' });
    expect(typeof inp.json.position).toBe('number');
    const r2 = (await call('GET', `/api/agents/${aid}/wait?until=pattern&re=second-line&since=${inp.json.position}&timeout=10`)).json;
    expect(r2.output).toContain('second-line');
    expect(r2.output).not.toContain('after-now');
  }, 60_000);
});

describe('統合 v6: 安全', () => {
  test('全応答に CSP と X-Frame-Options が付き、エラー本文に絶対パスが無い', async () => {
    const { repo, raw, call } = await boot();
    const ws = (await call('POST', '/api/workspaces', { branch: 'feat/csp' })).json;
    const reqs = [
      raw('GET', '/api/repo'),
      raw('GET', '/api/nope'),
      raw('GET', '/api/repo', undefined, false),
      raw('GET', `/api/workspaces/${ws.id}/file?path=missing.txt`),
      raw('GET', `/api/workspaces/${ws.id}/file?path=${encodeURIComponent('../../../etc/passwd')}`),
      raw('POST', `/api/workspaces/${ws.id}/file/rename`, { from: 'missing.txt', to: 'b.txt' }),
      raw('GET', '/'),
    ];
    for (const res of await Promise.all(reqs)) {
      const csp = res.headers.get('content-security-policy') ?? '';
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain('worker-src');
      expect(csp).toContain('blob:');
      expect(res.headers.get('x-frame-options')).toBe('DENY');
      const body = await res.text();
      if (res.status < 400) continue; // 正常応答の path は仕様どおり（エラー本文だけが対象）
      expect(body).not.toContain(repo);
      expect(body).not.toContain(ws.path);
      expect(body).not.toMatch(/\/(?:private\/)?var\/folders/);
    }
  });

  ptyTest('未承認の設定では verify が使われず、承認後に使われる', async () => {
    const { repo, call, approve, startRun } = await boot({ verify: 'test -f a.txt' });
    const { runId } = await startRun('main', [{ kind: 'claude', count: 1 }]);
    // 承認後に内容を変える → 未承認に戻る
    writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ verify: 'test -f a.txt', agents: [], note: 'changed' }));
    expect((await call('GET', '/api/config-trust')).json.approved).toBe(false);
    expect((await call('POST', `/api/runs/${runId}/verify`, {})).json.state).toBe('not-run');
    await approve();
    const after = (await call('POST', `/api/runs/${runId}/verify`, {})).json;
    expect(after.state).toBe('done');
    expect(after.command).toBe('test -f a.txt');
  }, 60_000);
});
