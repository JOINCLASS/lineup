// Workspace 画面の e2e 共通の準備（main + タスク Workspace 1 件）
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { rm as fsRm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

export const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

export interface WsFixture {
  tmp: string;
  server: Started;
  ctx: BrowserContext;
  page: Page;
  wsId: string;
  wsPath: string;
  prevCfg?: string;
}

export function setup(token: string, name: string): WsFixture {
  const s = {} as WsFixture;
  const api = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${s.server.url}${path.slice(1)}`, { method, headers: { 'x-workbench': '1', authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return (await r.json()) as any;
  };
  beforeAll(async () => {
    s.prevCfg = process.env.WORKBENCH_CONFIG_DIR;
    s.tmp = realpathSync(mkdtempSync(join(tmpdir(), `wb-e2e-${name}-`)));
    const repo = join(s.tmp, 'repo');
    mkdirSync(repo);
    const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
    git('init', '-b', 'main');
    git('config', 'user.email', 't@example.com');
    git('config', 'user.name', 't');
    writeFileSync(join(repo, 'README.md'), 'hi\n');
    writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ agents: [{ id: 'gemini', label: 'Fake', command: 'sh', args: ['-c', 'cat'], promptMode: 'immediate' }], allowCustomModel: true }));
    git('add', '.');
    git('commit', '-m', 'init');
    process.env.WORKBENCH_CONFIG_DIR = join(s.tmp, 'user');
    const webRoot = join(s.tmp, 'web');
    await buildWeb(webRoot);
    s.server = await startServer({ repo, port: 0, token, webRoot });
    const st = await api('GET', '/api/config-trust');
    if (st.required && !st.approved) await api('POST', '/api/config-trust', { hash: st.hash });
    const t = await api('POST', '/api/tasks', { title: 'x', prompt: 'x', kind: '調査', agentKind: 'gemini', model: 'm', baseBranch: 'main' });
    s.wsId = t.workspaceId;
    const ws = (await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>;
    s.wsPath = ws.find((w) => w.id === s.wsId)!.path;
    for (let i = 0; i < 100; i++) {
      const state = (await api('GET', `/api/tasks/${t.id}`)).state;
      if (state !== 'working' && state !== 'attention') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    s.ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    s.page = await s.ctx.newPage();
    s.page.setDefaultTimeout(20_000);
  }, 300_000);
  afterAll(async () => {
    await s.ctx?.close().catch(() => undefined);
    await s.server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (s.prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = s.prevCfg;
    if (s.tmp) await fsRm(s.tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);
  return s;
}
