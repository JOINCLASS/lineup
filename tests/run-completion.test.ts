// T5: 完了イベント・所要時間・トークン/費用
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { spawnPty } from '../src/server/pty';
import { parseUsage, registerUsageParser } from '../src/server/usageParsers';
import type { RunCompletedData } from '../src/shared/runCompletion';

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

registerUsageParser('usagekind', (out) => {
  const t = /tokens: (\d+)/.exec(out);
  const c = /cost: \$([\d.]+)/.exec(out);
  return { tokens: t ? Number(t[1]) : null, costUsd: c ? Number(c[1]) : null };
});

const cleanups: Array<() => Promise<unknown> | unknown> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function start() {
  const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-rc-'))), 'repo');
  mkdirSync(repo);
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  g('config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'a.txt'), 'a\n');
  writeFileSync(
    join(repo, 'workbench.config.json'),
    JSON.stringify({
      agents: [
        { id: 'usagekind', label: 'U', command: 'sh', args: ['-c', 'echo tokens: 1234; echo cost: \\$0.05; sleep 0.2'] },
        { id: 'nousage', label: 'N', command: 'sh', args: ['-c', 'echo hello; sleep 0.2'] },
      ],
    }),
  );
  g('add', '.');
  g('commit', '-qm', 'init');
  const app = await buildApp({ repo });
  await app.listen({ port: 0, host: '127.0.0.1' });
  cleanups.push(() => app.close());
  const port = (app.server.address() as AddressInfo).port;
  const headers = { host: `127.0.0.1:${port}`, 'x-workbench': '1' };
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown) =>
    app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload: payload as object }) });
  return { app, port, headers, call };
}

function sse(port: number, headers: Record<string, string>) {
  const events: Array<{ event: string; data: any }> = [];
  return new Promise<{ events: typeof events }>((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/api/events', headers }, (res) => {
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
      resolve({ events });
    });
    req.on('error', () => undefined);
    cleanups.push(() => req.destroy());
  });
}
const until = async (fn: () => boolean, ms = 8000) => {
  const t = Date.now();
  while (!fn()) {
    if (Date.now() - t > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 25));
  }
};

describe('parseUsage', () => {
  test('パーサのある種別は数値、無い種別は null（0 にならない）', () => {
    expect(parseUsage('usagekind', 'tokens: 10\ncost: $0.5')).toEqual({ tokens: 10, costUsd: 0.5 });
    expect(parseUsage('nousage', 'tokens: 10')).toEqual({ tokens: null, costUsd: null });
    expect(parseUsage('usagekind', 'nothing')).toEqual({ tokens: null, costUsd: null });
  });
});

describe('完了イベントと候補の使用量', () => {
  ptyTest('複数候補で候補ごとに完了イベントが流れ、durationMs・tokens・costUsd が API に出る', async () => {
    const { port, headers, call } = await start();
    const s = await sse(port, headers);
    const res = await call('POST', '/api/runs', { instruction: 'hi', baseBranch: 'main', shortName: 'rc', kindIds: ['usagekind', 'nousage'] });
    expect(res.statusCode).toBe(200);
    const runId = res.json().run.id as string;
    await until(() => s.events.filter((e) => e.event === 'run-completed').length === 2);
    const done = s.events.filter((e) => e.event === 'run-completed').map((e) => e.data as RunCompletedData);
    expect(done.map((d) => d.kind).sort()).toEqual(['nousage', 'usagekind']);
    for (const d of done) {
      expect(d.runId).toBe(runId);
      expect(d.workspaceId).toBeTruthy();
      expect(d.state).toBe('exited');
      expect(d.durationMs).toBeGreaterThan(0);
    }
    const st = (await call('GET', `/api/runs/${runId}`)).json();
    const u = st.items.find((i: any) => i.kind === 'usagekind');
    const n = st.items.find((i: any) => i.kind === 'nousage');
    expect(u.durationMs).toBeGreaterThan(0);
    expect(u.tokens).toBe(1234);
    expect(u.costUsd).toBe(0.05);
    expect(n.durationMs).toBeGreaterThan(0);
    expect(n.tokens).toBeNull();
    expect(n.costUsd).toBeNull();
  }, 30000);
});
