// T3: haiku のタスクを「起動し直す」と、指示が haiku の擬似 Agent に届き sonnet に届かない
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';

const TOKEN = 'e2e-task-restart-token-0123456789';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('e2e: 起動し直しはタスクのモデルで起動する', () => {
  let tmp: string;
  let repo: string;
  let server: Started;
  let log: string;
  const prev = { cfg: process.env.WORKBENCH_CONFIG_DIR, path: process.env.PATH };
  const api = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${server.url}api${path}`, {
      method,
      headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, json: (await r.json().catch(() => ({}))) as any };
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-restart-')));
    repo = join(tmp, 'repo');
    const bin = join(tmp, 'bin');
    mkdirSync(repo);
    mkdirSync(bin);
    log = join(tmp, 'agent.log');
    // 擬似 claude: 引数からモデルを取り、起動と受け取った指示をモデル名つきで記録する
    writeFileSync(join(bin, 'claude'), [
      '#!/bin/sh',
      'M=none',
      'while [ $# -gt 0 ]; do if [ "$1" = "--model" ]; then M="$2"; fi; shift; done',
      `echo "START $M" >> "${log}"`,
      `while IFS= read -r l; do echo "GOT $M $l" >> "${log}"; done`,
      '',
    ].join('\n'));
    chmodSync(join(bin, 'claude'), 0o755);
    process.env.PATH = `${bin}:${process.env.PATH}`;
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'user');
    const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
    git('init', '-b', 'main');
    git('config', 'user.email', 't@example.com');
    git('config', 'user.name', 't');
    writeFileSync(join(repo, 'README.md'), 'hi\n');
    git('add', '.');
    git('commit', '-m', 'init');
    server = await startServer({ repo, port: 0, token: TOKEN });
  }, 120_000);

  afterAll(async () => {
    await server?.close().catch(() => undefined);
    if (prev.cfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prev.cfg;
    process.env.PATH = prev.path;
    if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  const lines = () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []);
  const until = async (pred: () => boolean) => { for (let i = 0; i < 80 && !pred(); i++) await wait(100); };
  const count = (l: string) => lines().filter((x) => x === l).length;

  it('haiku のタスクの指示が haiku に届き、sonnet に届かない', async () => {
    const c = await api('POST', '/tasks', { title: 't', prompt: 'do', kind: '調査', baseBranch: 'main', verifyCommand: '', agentKind: 'claude', model: 'haiku' });
    expect(c.status).toBeLessThan(300);
    const id = c.json.id as string;
    await until(() => count('START haiku') >= 1);
    // 元の Agent が止まり、同じ Workspace で sonnet の Agent が手で起動された状態
    await api('POST', `/agents/${c.json.agentId}/stop`);
    await api('POST', `/workspaces/${c.json.workspaceId}/agents`, { kindId: 'claude', model: 'sonnet' });
    await until(() => count('START sonnet') >= 1);
    const r = await api('POST', `/tasks/${id}/restart`);
    expect(r.status).toBeLessThan(300);
    await until(() => count('START haiku') >= 2);
    const s = await api('POST', `/tasks/${id}/message`, { message: 'MORE-INFO' });
    expect(s.status).toBeLessThan(300);
    await until(() => lines().some((l) => l.endsWith('MORE-INFO')));
    const got = lines().filter((l) => l.startsWith('GOT'));
    expect(got).toContain('GOT haiku MORE-INFO');
    expect(got.some((l) => l.includes('sonnet'))).toBe(false);
  }, 60_000);
});
