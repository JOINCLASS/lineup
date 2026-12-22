// 第5版T FR-2: 同時実行の数はサーバーの 1 箇所で定義し、画面は表示するだけ（評価者の再現手順を入力にする）
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-concurrency-real-token-0123456789';
const LIMIT = 6;
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: 同時実行の数がサーバー・左下・入力欄・Settings で一致する', () => {
  let tmp: string;
  let repo: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const headers = { 'x-workbench': '1', authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };
  const call = (method: string, path: string, body?: unknown) =>
    fetch(`${server.url}${path.slice(1)}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const api = async (method: string, path: string, body?: unknown) => (await call(method, path, body)).json() as Promise<any>;
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });
  const create = (title: string) =>
    call('POST', '/api/tasks', { title, prompt: 'x', kind: '調査', agentKind: 'gemini', model: 'm', baseBranch: 'main' });

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-concurrency-real-')));
    repo = join(tmp, 'repo');
    mkdirSync(repo);
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'user.email', 't@example.com');
    git(repo, 'config', 'user.name', 't');
    git(repo, 'config', 'commit.gpgsign', 'false');
    writeFileSync(join(repo, 'f.txt'), 'one\ntwo\nthree\n');
    writeFileSync(
      join(repo, 'workbench.config.json'),
      JSON.stringify({ agents: [{ id: 'gemini', label: 'Fake', command: 'sh', args: ['-c', 'cat'], promptMode: 'immediate' }], allowCustomModel: true }),
    );
    git(repo, 'add', '.');
    git(repo, 'commit', '-m', 'init');
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'user');
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo, port: 0, token: TOKEN, webRoot });
    const st = await api('GET', '/api/config-trust');
    if (st.required && !st.approved) await api('POST', '/api/config-trust', { hash: st.hash });
    expect((await call('PUT', '/api/task-options', { maxConcurrentTasks: LIMIT })).status).toBe(200);

    // 6 件作る。うち 2 件は同じ行を変えて競合にする（Agent は生きたまま）
    const made: Array<{ id: string; workspaceId: string }> = [];
    for (let i = 0; i < LIMIT; i++) {
      const r = await create(`T${i}`);
      expect(r.status, await r.clone().text()).toBe(200);
      made.push(await r.json());
    }
    const wss = (await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>;
    for (const t of made.slice(0, 2)) {
      writeFileSync(join(wss.find((w) => w.id === t.workspaceId)!.path, 'f.txt'), `one\nD-${t.id}\nthree\n`);
    }
    writeFileSync(join(repo, 'f.txt'), 'one\nA-line\nthree\n');
    git(repo, 'commit', '-am', 'A');
    for (const t of made.slice(0, 2)) {
      for (let i = 0; i < 100; i++) {
        const s = (await api('GET', `/api/tasks/${t.id}`)).state;
        if (s !== 'working' && s !== 'attention') break;
        await new Promise((r) => setTimeout(r, 200));
      }
      const r = await call('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true });
      expect(r.status, await r.text()).toBe(409);
    }
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  it('サーバーの数が 6（未解決の競合 2 ＋ 作業中・入力待ち 4）', async () => {
    const tasks = (await api('GET', '/api/tasks')) as Array<{ status: string }>;
    expect(tasks.filter((t) => t.status === 'conflict').length).toBe(2);
    const o = await api('GET', '/api/concurrency');
    expect(o.running).toBe(LIMIT);
    expect(o.limit).toBe(LIMIT);
  });

  it('左下の表示・New task の入力欄がサーバーの数と一致し、7 件目は画面で押せない', async () => {
    await page.goto(`${server.url}?token=${TOKEN}`);
    const side = page.locator('.sidebar .cap-l .num');
    await side.waitFor();
    await expect.poll(async () => (await side.innerText()).replace(/\s/g, '')).toBe(`${LIMIT}/${LIMIT}`);
    const meta = page.locator('.composer .agents-count').first();
    await meta.waitFor();
    await expect.poll(async () => (await meta.innerText()).replace(/\s/g, '')).toContain(`${LIMIT}/${LIMIT}`);
    expect(await page.locator('.composer .composer-send').first().isDisabled()).toBe(true);
  });

  it('7 件目をサーバーに直接作成しても 409 で断られる', async () => {
    const r = await create('T7');
    expect(r.status).toBe(409);
    expect(await r.text()).toContain('上限');
  });

  it('Settings › 一般の説明文が同じ言葉（Agent が動いているタスク・競合を含む）', async () => {
    await page.goto(`${server.url}settings/general?token=${TOKEN}`);
    const d = page.locator('.set-row', { has: page.locator('#task-limit') }).locator('.d');
    await d.waitFor();
    const text = await d.innerText();
    expect(text).toContain('Agent が動いているタスク');
    expect(text).toContain('競合');
  });
});
