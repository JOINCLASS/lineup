// FR-8 / FR-2: イベント SSE とファイル監視
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';

const cleanups: Array<() => Promise<unknown> | unknown> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

function makeRepo(): string {
  const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-ev-'))), 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hello\n');
  mkdirSync(join(repo, 'node_modules'));
  git('add', '.');
  git('commit', '-m', 'init');
  return repo;
}

async function start() {
  const repo = makeRepo();
  const app = await buildApp({ repo, token: 'tok' });
  await app.listen({ port: 0, host: '127.0.0.1' });
  cleanups.push(() => app.close());
  const port = (app.server.address() as AddressInfo).port;
  const headers = { host: '127.0.0.1:' + port, 'x-workbench': '1' };
  return { app, repo, port, headers };
}

interface Ev {
  event: string;
  data: any;
}
function sse(port: number, path: string, headers: Record<string, string>) {
  const events: Ev[] = [];
  return new Promise<{ status: number; events: Ev[]; close: () => void }>((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path, headers }, (res) => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (c: string) => {
        buf += c;
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const ev = /^event: (.*)$/m.exec(block)?.[1];
          const data = /^data: (.*)$/m.exec(block)?.[1];
          if (ev) events.push({ event: ev, data: data ? JSON.parse(data) : null });
        }
      });
      const close = () => req.destroy();
      cleanups.push(close);
      if (res.statusCode !== 200) res.resume();
      resolve({ status: res.statusCode ?? 0, events, close });
    });
    req.on('error', () => undefined);
  });
}

const until = async (fn: () => boolean, ms = 4000) => {
  const t = Date.now();
  while (!fn()) {
    if (Date.now() - t > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 25));
  }
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('GET /api/events', () => {
  test('SSE のイベント種別に run-completed が含まれない', () => {
    expect(readFileSync(join(__dirname, '../src/server/events.ts'), 'utf8')).not.toContain('run-completed');
  });

  test('トークン無しは拒否される', async () => {
    const { port, headers } = await start();
    expect((await sse(port, '/api/events', headers)).status).toBe(401);
    expect((await sse(port, '/api/events?token=bad', headers)).status).toBe(401);
    expect((await sse(port, '/api/events?token=tok', { ...headers, host: 'evil.example:80' })).status).toBe(403);
  });

  test('ファイル変更で files-changed が届く', async () => {
    const { repo, port, headers } = await start();
    const s = await sse(port, '/api/events?token=tok', headers);
    expect(s.status).toBe(200);
    await sleep(200);
    // 高負荷時は監視の準備が遅れて最初の書き込みを取りこぼすため、届くまで書き直す
    let n = 0;
    await until(() => {
      if (!s.events.some((e) => e.event === 'files-changed')) writeFileSync(join(repo, 'a.txt'), 'x' + n++);
      return s.events.some((e) => e.event === 'files-changed');
    }, 10000);
    const ev = s.events.find((e) => e.event === 'files-changed')!;
    expect(ev.data.workspaceId).toBeTruthy();
    expect(ev.data.paths).toContain('a.txt');
  });

  test('node_modules と .git の変更は通知されない', async () => {
    const { repo, port, headers } = await start();
    const s = await sse(port, '/api/events?token=tok', headers);
    await sleep(200);
    writeFileSync(join(repo, 'node_modules', 'x.js'), '1');
    writeFileSync(join(repo, '.git', 'zzz'), '1');
    await sleep(800);
    expect(s.events.filter((e) => e.event === 'files-changed')).toEqual([]);
  });

  test('連続変更が debounce でまとめられる', async () => {
    const { repo, port, headers } = await start();
    const s = await sse(port, '/api/events?token=tok', headers);
    await sleep(200);
    for (let i = 0; i < 10; i++) writeFileSync(join(repo, 'f' + i + '.txt'), String(i));
    await until(() => s.events.some((e) => e.event === 'files-changed'));
    await sleep(600);
    const evs = s.events.filter((e) => e.event === 'files-changed');
    expect(evs.length).toBeLessThanOrEqual(2);
    const paths = new Set(evs.flatMap((e) => e.data.paths));
    expect(paths.size).toBe(10);
  });

  test('切断でリスナーが解放される', async () => {
    const { app, port, headers } = await start();
    expect(app.events.listenerCount()).toBe(0);
    const s = await sse(port, '/api/events?token=tok', headers);
    await until(() => app.events.listenerCount() === 1);
    s.close();
    await until(() => app.events.listenerCount() === 0);
  });

  test('作業場の追加・削除で workspace-added/removed が流れ、監視も増減する', async () => {
    const { app, port, headers } = await start();
    const s = await sse(port, '/api/events?token=tok', headers);
    await until(() => app.events.watchedCount() === 1);
    const h = { ...headers, 'content-type': 'application/json' };
    const created = await app.inject({ method: 'POST', url: '/api/workspaces?token=tok', headers: h, payload: { branch: 'feat/x' } });
    expect(created.statusCode).toBe(200);
    const id = created.json().id;
    await until(() => s.events.some((e) => e.event === 'workspace-added' && e.data.id === id));
    expect(app.events.watchedCount()).toBe(2);
    const del = await app.inject({ method: 'DELETE', url: '/api/workspaces/' + id + '?token=tok', headers });
    expect(del.statusCode).toBe(200);
    await until(() => s.events.some((e) => e.event === 'workspace-removed' && e.data.id === id));
    expect(app.events.watchedCount()).toBe(1);
  });

  test('アプリを閉じると監視が全て解放される', async () => {
    const { app, port, headers } = await start();
    const s = await sse(port, '/api/events?token=tok', headers); // 画面購読があるときだけ監視される
    await until(() => app.events.watchedCount() === 1);
    s.close();
    await app.close();
    expect(app.events.watchedCount()).toBe(0);
  });
});
