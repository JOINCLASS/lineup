// T10: 第2版の一気通貫フロー（本物の配線）。作業場作成→編集と衝突→SSE→idle 待ち→plain→停止削除→ログ
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { PtyGroup, spawnPty } from '../src/server/pty';

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

const cleanups: Array<() => Promise<unknown> | unknown> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (fn: () => boolean, ms = 5000) => {
  const t = Date.now();
  while (!fn()) {
    if (Date.now() - t > ms) throw new Error('timeout');
    await sleep(25);
  }
};
const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const TOKEN = 'tok';
const script = String.raw`printf '\033[31mhello\033[0m\nREADY> '; exec cat`;
const config = {
  idleSeconds: 60,
  agents: [{ id: 'fake', label: 'fake', command: 'sh', args: ['-c', script], idlePattern: 'READY> $' }],
};

async function start() {
  const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-it2-'))), 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'a.txt'), 'one\n');
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify(config));
  git('add', '.');
  git('commit', '-m', 'init');
  const ptys = new PtyGroup();
  const app = await buildApp({ repo, token: TOKEN, ptys });
  await app.listen({ port: 0, host: '127.0.0.1' });
  cleanups.push(() => app.close());
  const port = (app.server.address() as AddressInfo).port;
  const headers = { host: '127.0.0.1:' + port, 'x-workbench': '1' };
  const api = (method: string, path: string, payload?: unknown) =>
    app.inject({
      method: method as 'GET',
      url: path + (path.includes('?') ? '&' : '?') + 'token=' + TOKEN,
      headers,
      payload: payload as object | undefined,
    });
  return { app, repo, ptys, port, headers, api };
}

interface Ev {
  event: string;
  data: any;
}
function sse(port: number, path: string, headers: Record<string, string>) {
  const events: Ev[] = [];
  return new Promise<{ status: number; events: Ev[] }>((resolve) => {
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
      cleanups.push(() => req.destroy());
      if (res.statusCode !== 200) res.resume();
      resolve({ status: res.statusCode ?? 0, events });
    });
    req.on('error', () => undefined);
  });
}

describe('第2版 一気通貫', () => {
  test('トークン無しの events・wait が拒否される', async () => {
    const { app, port, headers } = await start();
    expect((await sse(port, '/api/events', headers)).status).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/agents/x/wait?until=idle', headers })).statusCode).toBe(401);
  });

  test('作業場作成→workspace-added、外部変更→files-changed、古い版の PUT は 409', async () => {
    const { port, headers, api } = await start();
    const s = await sse(port, '/api/events?token=' + TOKEN, headers);
    expect(s.status).toBe(200);
    await sleep(200);
    const ws = (await api('POST', '/api/workspaces', { branch: 'feat/flow' })).json();
    await until(() => s.events.some((e) => e.event === 'workspace-added' && e.data.id === ws.id));

    const url = `/api/workspaces/${ws.id}/file`;
    const v1 = (await api('GET', `${url}?path=a.txt`)).json().version;
    await sleep(300);
    writeFileSync(join(ws.path, 'a.txt'), 'external change\n');
    await until(() => s.events.some((e) => e.event === 'files-changed' && e.data.workspaceId === ws.id && e.data.paths?.includes('a.txt')));

    const res = await api('PUT', url, { path: 'a.txt', content: 'mine\n', baseVersion: v1 });
    expect(res.statusCode).toBe(409);
    expect(res.json().content).toBe('external change\n');
    expect(readFileSync(join(ws.path, 'a.txt'), 'utf8')).toBe('external change\n');
    const ok = await api('PUT', url, { path: 'a.txt', content: 'mine\n', baseVersion: res.json().version });
    expect(ok.statusCode).toBe(200);
  });

  ptyTest('擬似エージェント: idle 待ち・plain 出力・稼働中削除 409・force=stop・ログ位置', async () => {
    const { repo, ptys, api } = await start();
    const ws = (await api('POST', '/api/workspaces', { branch: 'feat/agent' })).json();
    const ag = (await api('POST', `/api/workspaces/${ws.id}/agents`, { kindId: 'fake' })).json();

    const w = (await api('GET', `/api/agents/${ag.id}/wait?until=idle&timeout=10`)).json();
    expect(w.timedOut).toBeFalsy();
    const plain = (await api('GET', `/api/agents/${ag.id}/output?plain=1`)).json().output as string;
    expect(plain).toContain('hello');
    expect(plain).not.toMatch(/[\x00-\x08\x0b-\x1f\x7f]/);

    const pids = ptys.liveOf(ws.id).map((p) => p.pid);
    expect(pids.length).toBe(1);
    const conflict = await api('DELETE', `/api/workspaces/${ws.id}`);
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().running.agents.map((a: { id: string }) => a.id)).toEqual([ag.id]);

    const del = await api('DELETE', `/api/workspaces/${ws.id}?force=stop`);
    expect(del.statusCode).toBe(200);
    await until(() => !isAlive(pids[0]));
    expect(ptys.liveOf(ws.id)).toEqual([]);

    const common = realpathSync(join(repo, execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: repo }).toString().trim()));
    expect(existsSync(join(repo, '.workbench'))).toBe(false);
    expect(existsSync(join(ws.path, '.workbench'))).toBe(false);
    const dir = join(common, 'workbench', 'logs');
    expect(readdirSync(dir, { recursive: true }).some((f) => String(f).endsWith('.log'))).toBe(true);
  });
});
