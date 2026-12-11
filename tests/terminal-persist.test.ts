// FR-4: 端末の永続化・再接続・バッファ上限
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { PtyGroup, spawnPty } from '../src/server/pty';
import { RingBuffer, Terminals } from '../src/server/terminals';
import { withDefaults } from './helpers';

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

const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@e.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@e.com' };
const gitIn = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, env: ENV, stdio: 'pipe' }).toString().trim();

async function start() {
  const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-term-'))), 'repo');
  mkdirSync(repo);
  gitIn(repo, 'init', '-b', 'main');
  writeFileSync(join(repo, 'README.md'), 'hi\n');
  gitIn(repo, 'add', '.');
  gitIn(repo, 'commit', '-m', 'init');
  const ptys = new PtyGroup();
  const app = withDefaults(await buildApp({ repo, ptys }));
  cleanups.push(() => app.close());
  const ws = (await app.inject({ method: 'POST', url: '/api/workspaces', payload: { branch: 'feat/t' } })).json();
  return { app, ptys, ws };
}
type App = Awaited<ReturnType<typeof start>>['app'];
const until = async (fn: () => boolean | Promise<boolean>, ms = 5000) => {
  const t = Date.now();
  while (!(await fn())) {
    if (Date.now() - t > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 20));
  }
};
const base = (id: string) => '/api/workspaces/' + id + '/terminals';
const add = (app: App, id: string) => app.inject({ method: 'POST', url: base(id) });
const list = async (app: App, id: string) => (await app.inject(base(id))).json() as Array<{ id: string }>;

describe('端末の永続化 (FR-4)', () => {
  ptyTest('端末を追加すると作業場の一覧に載る', async () => {
    const { app, ws } = await start();
    expect(await list(app, ws.id)).toEqual([]);
    const a = (await add(app, ws.id)).json();
    const b = (await add(app, ws.id)).json();
    expect((await list(app, ws.id)).map((t) => t.id)).toEqual([a.id, b.id]);
  });

  ptyTest('再接続で直前の出力がバッファから再送される', async () => {
    const group = new PtyGroup();
    const terms = new Terminals(group);
    cleanups.push(() => group.closeAll());
    const t = terms.create('w1', tmpdir(), '/bin/sh');
    let first = '';
    const c1 = terms.attach('w1', t.id, (d) => (first += d))!;
    c1.write('echo persisted-$((20+22))\n');
    await until(() => first.includes('persisted-42'));
    c1.detach(); // 切断しても端末は残る
    expect(terms.list('w1')).toHaveLength(1);
    const c2 = terms.attach('w1', t.id, () => {})!;
    expect(c2.buffer).toContain('persisted-42');
    c2.detach();
  });

  test('バッファが上限を超えると古い分が捨てられる', () => {
    const buf = new RingBuffer(10);
    buf.push('abcdef');
    buf.push('ghijkl');
    expect(buf.toString()).toBe('cdefghijkl');
    buf.push('x'.repeat(50));
    expect(buf.size).toBe(10);
    expect(buf.toString()).toBe('x'.repeat(10));
    expect(new RingBuffer().limit).toBe(1024 * 1024);
  });

  ptyTest('個別に閉じると他の端末は残る', async () => {
    const { app, ws } = await start();
    const a = (await add(app, ws.id)).json();
    const b = (await add(app, ws.id)).json();
    const res = await app.inject({ method: 'DELETE', url: base(ws.id) + '/' + a.id });
    expect(res.statusCode).toBe(200);
    await until(async () => (await list(app, ws.id)).length === 1);
    expect((await list(app, ws.id)).map((t) => t.id)).toEqual([b.id]);
    expect((await app.inject({ method: 'DELETE', url: base(ws.id) + '/nope' })).statusCode).toBe(404);
  });

  ptyTest('作業場削除（force=stop）で全端末が止まる', async () => {
    const { app, ws, ptys } = await start();
    await add(app, ws.id);
    await add(app, ws.id);
    const pids = ptys.liveOf(ws.id).map((p) => p.pid);
    expect(pids).toHaveLength(2);
    expect((await app.inject({ method: 'DELETE', url: '/api/workspaces/' + ws.id })).statusCode).toBe(409);
    expect((await app.inject({ method: 'DELETE', url: '/api/workspaces/' + ws.id + '?force=stop' })).statusCode).toBe(200);
    expect(ptys.liveOf(ws.id)).toEqual([]);
    for (const pid of pids) expect(() => process.kill(pid, 0)).toThrow();
  });
});
