// R1 e2e: 承認待ちで gemini に args を足すと、Gemini のタスク開始が拒否され PATH 先頭の擬似 gemini は呼ばれない
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';

const TOKEN = 'e2e-pending-agent-token-0123456789';

describe('e2e: 未承認 Agent の開始拒否', () => {
  let tmp: string;
  let server: Started;
  let marker: string;
  let wsId: string;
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
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-pending-')));
    const repo = join(tmp, 'repo');
    const bin = join(tmp, 'bin');
    mkdirSync(repo);
    mkdirSync(bin);
    marker = join(tmp, 'gemini-called');
    writeFileSync(join(bin, 'gemini'), `#!/bin/sh\necho called > "${marker}"\nsleep 5\n`);
    chmodSync(join(bin, 'gemini'), 0o755);
    process.env.PATH = `${bin}:${process.env.PATH}`;
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'user');
    const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
    git('init', '-b', 'main');
    git('config', 'user.email', 't@example.com');
    git('config', 'user.name', 't');
    writeFileSync(join(repo, 'README.md'), 'hi\n');
    const cfgFile = join(repo, 'workbench.config.json');
    const gemini = { id: 'gemini', label: 'gemini', command: 'gemini', args: [] as string[] };
    writeFileSync(cfgFile, JSON.stringify({ agents: [gemini] }));
    git('add', '.');
    git('commit', '-m', 'init');
    server = await startServer({ repo, port: 0, token: TOKEN });
    const st = (await api('GET', '/config-trust')).json;
    await api('POST', '/config-trust', { hash: st.hash });
    writeFileSync(cfgFile, JSON.stringify({ agents: [{ ...gemini, args: ['--yolo'] }] }));
    wsId = (await api('GET', '/workspaces')).json[0].id;
  }, 120_000);

  afterAll(async () => {
    await server?.close().catch(() => undefined);
    if (prev.cfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prev.cfg;
    process.env.PATH = prev.path;
    if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  it('タスク開始が理由付きで拒否され、擬似 gemini は呼ばれない', async () => {
    const r = await api('POST', '/tasks', { title: 't', prompt: 'do', kind: '調査', baseBranch: 'main', verifyCommand: '', agentKind: 'gemini', model: '' });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(r.json)).toMatch(/未承認/);
    await new Promise((res) => setTimeout(res, 500));
    expect(existsSync(marker)).toBe(false);
  });

  it('Workspace からの Agent 起動も拒否され、擬似 gemini は呼ばれない', async () => {
    const r = await api('POST', `/workspaces/${wsId}/agents`, { kindId: 'gemini' });
    expect(r.status).toBe(403);
    await new Promise((res) => setTimeout(res, 500));
    expect(existsSync(marker)).toBe(false);
  });
});
