import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync,mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, test } from 'vitest';
import WebSocket from 'ws';
import { buildApp } from '../src/server/app';
import { resolveToken } from '../src/server/auth';
import { spawnPty } from '../src/server/pty';
import { withDefaults } from './helpers';

// PTY を確保できない環境（OS サンドボックス等）では PTY 依存のテストだけを skip する
const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch (e) {
    console.warn(`PTY を起動できないため PTY 依存のテストを skip: ${(e as Error).message}`);
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

function makeRepo(): string {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-api-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hello\n');
  writeFileSync(
    join(repo, 'workbench.config.json'),
    JSON.stringify({ agents: [{ id: 'cat', label: 'Cat', command: 'cat', args: [] }, { id: 'attn', label: 'Attn', command: 'sh', args: ['-c', 'echo NEED-HUMAN; exec cat'], attentionPattern: 'NEED-HUMAN', attentionReason: '確認画面です。端末で判断してください' }] }),
  );
  git('add', '.');
  git('commit', '-m', 'init');
  return repo;
}

async function start(opts: { token?: string } = {}) {
  const repo = makeRepo();
  const app = withDefaults(await buildApp({ repo, token: opts.token }));
  await app.listen({ port: 0, host: '127.0.0.1' });
  cleanups.push(() => app.close());
  const port = (app.server.address() as AddressInfo).port;
  return { app, repo, port };
}

function wsOutcome(url: string, headers: Record<string, string> = {}) {
  return new Promise<{ opened: boolean; ws?: WebSocket; status?: number }>((resolve) => {
    const ws = new WebSocket(url, { headers });
    ws.once('open', () => resolve({ opened: true, ws }));
    ws.once('unexpected-response', (_req, res) => resolve({ opened: false, status: res.statusCode }));
    ws.once('error', () => resolve({ opened: false }));
  });
}

describe('トークン認証', () => {
  test('本番モードではトークン無しの HTTP と WebSocket が拒否される', async () => {
    const { app, port } = await start({ token: 'secret' });
    expect((await app.inject('/api/repo')).statusCode).toBe(401);
    expect((await app.inject('/api')).statusCode).toBe(401);
    expect((await app.inject('/api/repo?token=wrong')).statusCode).toBe(401);
    expect((await app.inject('/api/repo?token=secret')).statusCode).toBe(200);
    expect(
      (await app.inject({ url: '/api/repo', headers: { authorization: 'Bearer secret' } })).statusCode,
    ).toBe(200);
    const ws = await wsOutcome(`ws://127.0.0.1:${port}/ws/terminal/xxx`);
    expect(ws.opened).toBe(false);
    expect(ws.status).toBe(401);
  });

  test('dev でもトークンは必須（ランダム生成）。WORKBENCH_DEV_NO_TOKEN=1 のときだけ外れる', async () => {
    expect(resolveToken({ dev: true, env: {} })).toMatch(/^[0-9a-f]{32,}$/);
    expect(resolveToken({ dev: true, env: { WORKBENCH_DEV_NO_TOKEN: '1' } })).toBeUndefined();
    // dev 以外では NO_TOKEN は効かない
    expect(resolveToken({ dev: false, env: { WORKBENCH_DEV_NO_TOKEN: '1' } })).toMatch(/^[0-9a-f]{32,}$/);
    expect(resolveToken({ dev: true, env: { WORKBENCH_TOKEN: 'abc' } })).toBe('abc');
    const a = resolveToken({ dev: false, env: {} });
    expect(a).toMatch(/^[0-9a-f]{32,}$/);
    expect(resolveToken({ dev: false, env: {} })).not.toBe(a);

    const open = await start();
    expect((await open.app.inject('/api/repo')).statusCode).toBe(200);
    const guarded = await start({ token: resolveToken({ dev: true, env: { WORKBENCH_TOKEN: 'abc' } }) });
    expect((await guarded.app.inject('/api/repo')).statusCode).toBe(401);
  });
});

describe('GET /api', () => {
  test('name が Lineup である', async () => {
    const { app } = await start();
    expect((await app.inject('/api')).json().name).toBe('Lineup');
  });
  test('全ルートのパス・メソッド・引数・説明を返す', async () => {
    const { app } = await start();
    const res = await app.inject('/api');
    expect(res.statusCode).toBe(200);
    const list = res.json().routes as Array<{ method: string; path: string; params: unknown; description: string }>;
    const has = (m: string, p: string) => list.some((r) => r.method === m && r.path === p);
    expect(has('GET', '/api')).toBe(true);
    expect(has('GET', '/api/repo')).toBe(true);
    expect(has('POST', '/api/workspaces')).toBe(true);
    expect(has('DELETE', '/api/workspaces/:id')).toBe(true);
    expect(has('PUT', '/api/workspaces/:id/file')).toBe(true);
    expect(has('POST', '/api/agents/:aid/input')).toBe(true);
    expect(has('GET', '/api/compare/file')).toBe(false);
    expect(has('WS', '/ws/terminal/:workspaceId')).toBe(true);
    expect(has('WS', '/ws/agent/:aid')).toBe(true);
    for (const r of list) {
      expect(r.description.length).toBeGreaterThan(0);
      expect(r.params).toBeTypeOf('object');
    }
    // 実装と乖離しない: 一覧の HTTP ルートは Fastify に実在する
    const tree = app.printRoutes({ commonPrefix: false });
    expect(tree).toContain('workspaces');
    const pw = list.find((r) => r.path === '/api/workspaces' && r.method === 'POST')!;
    expect(Object.keys(pw.params as object)).toContain('branch');
  });

  test('各 API の引数の JSON Schema（パス・クエリ・ボディ）を返し、既存項目も残る', async () => {
    const { app } = await start();
    const list = (await app.inject('/api')).json().routes as Array<Record<string, any>>;
    const pw = list.find((r) => r.path === '/api/workspaces' && r.method === 'POST')!;
    expect(pw.description.length).toBeGreaterThan(0);
    expect(pw.params.branch).toBeTypeOf('string');
    expect(pw.schema.body).toMatchObject({ type: 'object', required: ['branch'], properties: { branch: { type: 'string' } } });
    const file = list.find((r) => r.path === '/api/workspaces/:id/file' && r.method === 'GET')!;
    expect(file.schema.path).toMatchObject({ type: 'object', required: ['id'], properties: { id: { type: 'string' } } });
    expect(file.schema.query).toMatchObject({ type: 'object', required: ['path'] });
    const stage = list.find((r) => r.path === '/api/workspaces/:id/stage')!;
    expect(stage.schema.body.properties.files).toMatchObject({ type: 'array', items: { type: 'string' } });
  });

  test('不正なボディは Schema の必須・型違反と同じ理由で 400', async () => {
    const { app } = await start();
    const list = (await app.inject('/api')).json().routes as Array<Record<string, any>>;
    const body = list.find((r) => r.path === '/api/workspaces' && r.method === 'POST')!.schema.body;
    expect(body.required).toContain('branch');
    const missing = await app.inject({ method: 'POST', url: '/api/workspaces', payload: {} });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().error).toContain('branch');
    const wrong = await app.inject({ method: 'POST', url: '/api/workspaces', payload: { branch: 5 } });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error).toContain('branch');
    const arr = await app.inject({ method: 'POST', url: '/api/workspaces/x/stage', payload: { files: 'a' } });
    expect(arr.statusCode).toBe(400);
    expect(arr.json().error).toContain('files');
  });

  test('Schema と検証は同じ定義から生成される', async () => {
    const { toJsonSchema, validate, s } = await import('../src/server/schema');
    const def = s.object({ a: s.string(), b: s.optional(s.array(s.string())) });
    expect(toJsonSchema(def)).toEqual({ type: 'object', properties: { a: { type: 'string', minLength: 1 }, b: { type: 'array', items: { type: 'string', minLength: 1 } } }, required: ['a'] });
    expect(validate(def, { a: 'x' }, 'body')).toBeNull();
    expect(validate(def, {}, 'body')).toContain('a');
    expect(validate(def, { a: 'x', b: [1] }, 'body')).toContain('b');
  });
});

describe('API 経由の操作', () => {
  test('worktree 作成・ファイル読み書き・エージェント起動・入力・停止', async () => {
    const { app } = await start();
    const created = await app.inject({ method: 'POST', url: '/api/workspaces', payload: { branch: 'feat/x' } });
    expect(created.statusCode).toBe(200);
    const ws = created.json();
    expect(ws.branch).toBe('feat/x');
    const list = (await app.inject('/api/workspaces')).json();
    expect(list.map((w: { branch: string }) => w.branch).sort()).toEqual(['feat/x', 'main']);

    const put = await app.inject({
      method: 'PUT',
      url: `/api/workspaces/${ws.id}/file`,
      payload: { path: 'a.txt', content: 'hi' },
    });
    expect(put.statusCode).toBe(200);
    const got = await app.inject(`/api/workspaces/${ws.id}/file?path=a.txt`);
    expect(got.json().content).toBe('hi');
    expect((await app.inject(`/api/workspaces/${ws.id}/file?path=../../etc/passwd`)).statusCode).toBe(400);
    const changes = (await app.inject(`/api/workspaces/${ws.id}/changes`)).json();
    expect(changes.map((c: { path: string }) => c.path)).toContain('a.txt');

    const bad = await app.inject({ method: 'POST', url: `/api/workspaces/${ws.id}/agents`, payload: { kindId: 'nope' } });
    expect(bad.statusCode).toBe(400);
    const del = await app.inject({ method: 'DELETE', url: `/api/workspaces/${ws.id}` });
    expect(del.statusCode).toBe(400); // 未追跡ファイルがあるので断られる
  });

  test('feat/x の作業場を削除すると、空になった親ディレクトリ feat/ も消える', async () => {
    const { app, repo } = await start();
    const x = (await app.inject({ method: 'POST', url: '/api/workspaces', payload: { branch: 'feat/deep/x' } })).json();
    expect(existsSync(join(`${repo}.worktrees`, 'feat'))).toBe(true);
    expect((await app.inject({ method: 'DELETE', url: `/api/workspaces/${x.id}` })).statusCode).toBe(200);
    expect(existsSync(join(`${repo}.worktrees`, 'feat'))).toBe(false);
  });

  test('他の作業場が残る親ディレクトリは消さない', async () => {
    const { app, repo } = await start();
    const a = (await app.inject({ method: 'POST', url: '/api/workspaces', payload: { branch: 'feat/a' } })).json();
    await app.inject({ method: 'POST', url: '/api/workspaces', payload: { branch: 'feat/b' } });
    expect((await app.inject({ method: 'DELETE', url: `/api/workspaces/${a.id}` })).statusCode).toBe(200);
    expect(existsSync(join(`${repo}.worktrees`, 'feat', 'b'))).toBe(true);
  });

  ptyTest('エージェントの起動・入力・出力・停止', async () => {
    const { app } = await start();
    const ws = (await app.inject({ method: 'POST', url: '/api/workspaces', payload: { branch: 'agent-run' } })).json();
    const started = await app.inject({
      method: 'POST',
      url: `/api/workspaces/${ws.id}/agents`,
      payload: { kindId: 'cat' },
    });
    expect(started.statusCode).toBe(200);
    const aid = started.json().id as string;
    expect(
      (await app.inject({ method: 'POST', url: `/api/agents/${aid}/input`, payload: { data: 'ping-123\n' } })).statusCode,
    ).toBe(200);
    let out = '';
    for (let i = 0; i < 50 && !out.includes('ping-123'); i++) {
      await new Promise((r) => setTimeout(r, 100));
      out = (await app.inject(`/api/agents/${aid}/output?tail=2000`)).json().output;
    }
    expect(out).toContain('ping-123');
    expect((await app.inject({ method: 'POST', url: `/api/agents/${aid}/stop` })).statusCode).toBe(200);
    let status = '';
    for (let i = 0; i < 50 && status !== 'exited'; i++) {
      await new Promise((r) => setTimeout(r, 100));
      status = (await app.inject('/api/agents')).json().find((a: { id: string }) => a.id === aid).status;
    }
    expect(status).toBe('exited');
  });
});

describe('WebSocket', () => {
  test('不正な Origin は拒否され、正しい Origin は通る', async () => {
    const { app, port } = await start();
    const main = (await app.inject('/api/workspaces')).json()[0];
    const url = `ws://127.0.0.1:${port}/ws/terminal/${main.id}`;
    const evil = await wsOutcome(url, { Origin: 'http://evil.example' });
    expect(evil.opened).toBe(false);
    expect(evil.status).toBe(403);
    const ok = await wsOutcome(url, { Origin: `http://127.0.0.1:${port}` });
    expect(ok.opened).toBe(true);
    ok.ws!.close();
  });

  ptyTest('/ws/terminal/:id で pwd がその作業場のパスになる', async () => {
    const { app, port, repo } = await start();
    const ws = (await app.inject({ method: 'POST', url: '/api/workspaces', payload: { branch: 'pwdtest' } })).json();
    const r = await wsOutcome(`ws://127.0.0.1:${port}/ws/terminal/${ws.id}`);
    expect(r.opened).toBe(true);
    let buf = '';
    r.ws!.on('message', (d) => (buf += d.toString()));
    r.ws!.send(JSON.stringify({ type: 'input', data: 'echo PWD=$(pwd -P)\r' }));
    const expected = `PWD=${realpathSync(ws.path)}`;
    // 入力のエコーは `$(pwd -P)` のままなので、展開後の文字列が出れば実行された証拠
    for (let i = 0; i < 150 && !buf.includes(expected); i++) await new Promise((res) => setTimeout(res, 100));
    r.ws!.close();
    expect(ws.path).toContain(`${repo}.worktrees/pwdtest`);
    expect(buf).toContain(expected);
  }, 30_000);
});

describe('bind', () => {
  test('127.0.0.1 のみに bind される', async () => {
    const { app } = await start();
    expect((app.server.address() as AddressInfo).address).toBe('127.0.0.1');
  });
});

describe('削除済みの「並列で試す」「比較」API', () => {
  test('/api/runs と /api/runs/:id は 404', async () => {
    const { app } = await start();
    expect((await app.inject('/api/runs')).statusCode).toBe(404);
    expect((await app.inject('/api/runs/r1')).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/api/runs', payload: {} })).statusCode).toBe(404);
  });
  test('/api/compare と /api/compare/file は 404', async () => {
    const { app } = await start();
    expect((await app.inject('/api/compare?left=a&right=b')).statusCode).toBe(404);
    expect((await app.inject('/api/compare/file?left=a&right=b&path=x')).statusCode).toBe(404);
  });
  test('GET /api の一覧に runs・compare が無い', async () => {
    const { app } = await start();
    const list = (await app.inject('/api')).json() as Array<{ path: string }> | { routes: Array<{ path: string }> };
    const paths = (Array.isArray(list) ? list : list.routes).map((r) => r.path);
    expect(paths.length).toBeGreaterThan(5);
    expect(paths.filter((p) => /\/api\/(runs|compare)/.test(p))).toEqual([]);
  });
  test('作業場の作成後に .workbench/runs が作られない', async () => {
    const { app, repo } = await start();
    await app.inject({ method: 'POST', url: '/api/workspaces', payload: { branch: 'feat/z' } });
    expect(existsSync(join(repo, '.workbench', 'runs'))).toBe(false);
  });
});

describe('エージェント状態の attentionReason', () => {
  ptyTest('一覧と wait が needs-attention と理由を返し、それ以外では含まない', async () => {
    const { app } = await start();
    const ws = (await app.inject({ method: 'POST', url: '/api/workspaces', payload: { branch: 'feat/attn' } })).json();
    const mk = async (kindId: string) => (await app.inject({ method: 'POST', url: `/api/workspaces/${ws.id}/agents`, payload: { kindId } })).json();
    const a = await mk('attn');
    const w = (await app.inject(`/api/agents/${a.id}/wait?until=idle&timeout=20`)).json();
    expect(w.status).toBe('needs-attention');
    expect(w.attentionReason).toBe('確認画面です。端末で判断してください');
    const listed = (await app.inject(`/api/workspaces/${ws.id}/agents`)).json().find((x: { id: string }) => x.id === a.id);
    expect(listed.status).toBe('needs-attention');
    expect(listed.attentionReason).toBe('確認画面です。端末で判断してください');
    const b = await mk('cat');
    const w2 = (await app.inject(`/api/agents/${b.id}/wait?until=idle&timeout=20`)).json();
    expect('attentionReason' in w2).toBe(false);
    expect('attentionReason' in w2.session).toBe(false);
    for (const x of [a, b]) await app.inject({ method: 'POST', url: `/api/agents/${x.id}/stop` });
  }, 60_000);
});

describe('merge 先の検証（作業場の元ブランチ）', () => {
  const sh = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();
  const commitAll = (cwd: string) => sh(cwd, '-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-m', 'work');
  async function withCommit() {
    const { app, repo } = await start();
    const ws = (await app.inject({ method: 'POST', url: '/api/workspaces', payload: { branch: 'feat/m' } })).json();
    writeFileSync(join(ws.path, 'new.txt'), 'n\n');
    sh(ws.path, 'add', '.');
    commitAll(ws.path);
    return { app, repo, ws };
  }
  test('メイン作業場が元ブランチと違うと 409 で現在ブランチ名と元ブランチ名を返し何も変えない', async () => {
    const { app, repo, ws } = await withCommit();
    sh(repo, 'checkout', '-b', 'other');
    const before = sh(repo, 'rev-parse', 'HEAD');
    const res = await app.inject({ method: 'POST', url: `/api/workspaces/${ws.id}/merge`, payload: { mode: 'ff' } });
    expect(res.statusCode).toBe(409);
    const b = res.json();
    expect(b.error).toContain('other');
    expect(b.error).toContain('main');
    expect(b.currentBranch).toBe('other');
    expect(b.baseBranch).toBe('main');
    expect(sh(repo, 'rev-parse', 'HEAD')).toBe(before);
    expect(sh(repo, 'branch', '--show-current')).toBe('other');
    expect(existsSync(join(repo, 'new.txt'))).toBe(false);
  });
  test('元ブランチと一致する場合は従来どおり merge できる', async () => {
    const { app, repo, ws } = await withCommit();
    const res = await app.inject({ method: 'POST', url: `/api/workspaces/${ws.id}/merge`, payload: { mode: 'ff' } });
    expect(res.statusCode).toBe(200);
    expect(existsSync(join(repo, 'new.txt'))).toBe(true);
  });
  test('元ブランチ未記録の既存作業場は既定ブランチで代替して検証する', async () => {
    const { app, repo } = await start();
    const path = join(repo, '..', 'legacy-wt');
    sh(repo, 'worktree', 'add', '-b', 'legacy', path);
    writeFileSync(join(path, 'l.txt'), 'l\n');
    sh(path, 'add', '.');
    commitAll(path);
    const ws = (await app.inject('/api/workspaces')).json().find((w: { branch: string }) => w.branch === 'legacy');
    sh(repo, 'checkout', '-b', 'other');
    const res = await app.inject({ method: 'POST', url: `/api/workspaces/${ws.id}/merge`, payload: { mode: 'ff' } });
    expect(res.statusCode).toBe(409);
    expect(res.json().baseBranch).toBe('main');
    expect(res.json().currentBranch).toBe('other');
  });
});

describe('Agents 検出 API（FR-13）', () => {
  const origPath = process.env.PATH;
  const origHome = process.env.HOME;
  afterEach(() => {
    process.env.PATH = origPath;
    process.env.HOME = origHome;
  });

  function fakeBin(files: Record<string, string>): string {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-bin-')));
    for (const [name, body] of Object.entries(files)) {
      writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    }
    return dir;
  }
  const find = (body: { agents: Array<{ id: string }> }, id: string) => body.agents.find((a) => a.id === id) as any;

  test('PATH 上の Agent の場所・版・状態「使える」が返る', async () => {
    const dir = fakeBin({ claude: 'echo "1.2.3 (Claude Code)"' });
    process.env.PATH = `${dir}:${origPath}`;
    const { app } = await start();
    const res = await app.inject('/api/agents/status');
    expect(res.statusCode).toBe(200);
    const c = find(res.json(), 'claude');
    expect(c.path).toBe(join(dir, 'claude'));
    expect(c.version).toContain('1.2.3');
    expect(c.status).toBe('available');
    expect(c.statusLabel).toBe('使える');
  });

  test('PATH に無い Agent は「未導入」と導入コマンド例が返る', async () => {
    const dir = fakeBin({});
    process.env.PATH = `${dir}:/usr/bin:/bin`;
    const { app } = await start();
    const body = (await app.inject('/api/agents/status')).json();
    const a = find(body, 'aider');
    expect(a.status).toBe('not-installed');
    expect(a.statusLabel).toBe('未導入');
    expect(a.path).toBeNull();
    expect(a.installCommand).toBe('pipx install aider-chat');
    expect(find(body, 'ollama').installCommand).toBe('brew install ollama');
    expect(find(body, 'codex').installCommand).toBe('npm install -g @openai/codex');
  });

  test('--version が3秒で打ち切られ状態が不明になる', async () => {
    const dir = fakeBin({ claude: 'sleep 30' });
    process.env.PATH = `${dir}:${origPath}`;
    const { app } = await start();
    const t0 = Date.now();
    const c = find((await app.inject('/api/agents/status')).json(), 'claude');
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(c.status).toBe('unknown');
    expect(c.version).toBeNull();
    expect(c.path).toBe(join(dir, 'claude'));
  }, 15000);

  test('gemini は認証ファイル無しでログインが必要、有れば使える。判定できない CLI は不明', async () => {
    const home = realpathSync(mkdtempSync(join(tmpdir(), 'wb-home-')));
    process.env.HOME = home;
    const dir = fakeBin({ gemini: 'echo 0.9.0', codex: 'exit 3' });
    process.env.PATH = `${dir}:${origPath}`;
    const { app } = await start();
    const body = (await app.inject('/api/agents/status')).json();
    expect(find(body, 'gemini').status).toBe('login-required');
    expect(find(body, 'gemini').statusLabel).toBe('ログインが必要');
    expect(find(body, 'codex').status).toBe('unknown');
    mkdirSync(join(home, '.gemini'));
    writeFileSync(join(home, '.gemini', 'oauth_creds.json'), '{}');
    expect(find((await app.inject('/api/agents/status')).json(), 'gemini').status).toBe('available');
  });

  test('rescan 後に新しく入れた CLI が再起動なしで検出される', async () => {
    const dir = fakeBin({});
    process.env.PATH = `${dir}:/usr/bin:/bin`;
    const { app } = await start();
    expect(find((await app.inject('/api/agents/status')).json(), 'aider').status).toBe('not-installed');
    writeFileSync(join(dir, 'aider'), '#!/bin/sh\necho aider 0.1\n', { mode: 0o755 });
    const res = await app.inject({ method: 'POST', url: '/api/agents/rescan', payload: {} });
    expect(res.statusCode).toBe(200);
    const a = find(res.json(), 'aider');
    expect(a.status).toBe('available');
    expect(a.version).toContain('aider 0.1');
  }, 20000);
});
