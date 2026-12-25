// r19 E4・E5・D6: 同時実行の数と内訳の一本化、落ちたタスクの保持、完了確認の失敗への言及
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';
import { settle } from './settle';

const sh = promisify(execFile);
const TOKEN = 'e2e-concurrency-failed-r19-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);
const git = (cwd: string, ...args: string[]) => sh('git', args, { cwd }).then((r) => r.stdout.trim());
const headers = { 'x-workbench': '1', authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };

describe.skipIf(!browser)('e2e: 同時実行の一本化と落ちたタスク', () => {
  let tmp: string;
  let webRoot: string;
  let ctx: BrowserContext;
  let page: Page;
  const servers: Started[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const api = async (server: Started, method: string, path: string, body?: unknown) => {
    const res = await fetch(server.url + path.replace(/^\//, ''), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return (await res.json()) as any;
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-conc-failed-')));
    webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    for (const s of servers) await s.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) await rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  it('見本で、同時実行の表示の数が内訳の和と等しく、未解消の競合を含む', async () => {
    mkdirSync(join(tmp, 'demo'));
    const demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: join(tmp, 'demo') })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    const server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    servers.push(server);
    const tasks = (await api(server, 'GET', '/api/tasks')) as Array<{ status: string }>;
    expect(tasks.some((t) => t.status === 'conflict')).toBe(true);
    const conc = await api(server, 'GET', '/api/concurrency');
    await page.goto(`${server.url}?token=${TOKEN}`);
    const cap = page.locator('.sidebar .capacity');
    await cap.waitFor();
    await expect.poll(async () => (await cap.locator('.cap-l').innerText()).replace(/\s+/g, ' ').trim()).toBe(`同時実行 ${conc.running} / ${conc.limit}`);
    const title = (await cap.getAttribute('title')) ?? '';
    const n = (k: string) => Number(new RegExp(`${k} (\\d+)`).exec(title)?.[1] ?? NaN);
    const parts = [n('作業中'), n('入力待ち'), n('要対応'), n('競合')];
    expect(parts.every(Number.isFinite)).toBe(true);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(conc.running);
    expect(n('競合')).toBeGreaterThan(0);
  });

  it('落ちたタスクが Stats に残り、完了の確認が失敗に触れ、実績が失敗のまま残る', async () => {
    const repo = join(tmp, 'repo');
    mkdirSync(repo);
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'userconfig');
    await git(repo, 'init', '-q', '-b', 'main');
    await git(repo, 'config', 'user.email', 'e2e@example.com');
    await git(repo, 'config', 'user.name', 'e2e');
    writeFileSync(join(repo, 'README.md'), '# e2e\n');
    writeFileSync(
      join(repo, 'workbench.config.json'),
      JSON.stringify({ agents: [{ id: 'claude', label: 'Fake Claude', command: 'sh', args: ['-c', 'exit 3'], promptMode: 'immediate' }], allowCustomModel: true }, null, 2),
    );
    await git(repo, 'add', '-A');
    await git(repo, 'commit', '-q', '-m', 'init');
    const server = await startServer({ repo, port: 0, token: TOKEN, webRoot });
    servers.push(server);
    const st = await api(server, 'GET', '/api/config-trust');
    if (st.required && !st.approved) await api(server, 'POST', '/api/config-trust', { hash: st.hash });

    const t = await api(server, 'POST', '/api/tasks', { title: '落ちるタスク', prompt: 'do it', kind: '不具合修正', baseBranch: 'main', verifyCommand: '', agentKind: 'claude', model: 'm' });
    const failed = async () => (await api(server, 'GET', `/api/tasks/${t.id}`)).exitCode;
    await expect.poll(failed, { timeout: 20_000 }).toBe(3);

    await page.goto(`${server.url}tasks/${t.id}?token=${TOKEN}`);
    await settle(page);
    await page.locator('.band').getByRole('button', { name: '完了にする' }).click();
    const d = page.getByRole('alertdialog');
    await d.waitFor();
    const text = await d.innerText();
    expect(text).toContain('失敗');
    expect(text).toContain('終了コード 3');
    await d.getByRole('button', { name: /完了にする/ }).click();
    await expect.poll(async () => (await api(server, 'GET', `/api/tasks/${t.id}`)).status, { timeout: 20_000 }).toBe('completed');

    const done = await api(server, 'GET', `/api/tasks/${t.id}`);
    expect(done.metrics.failed).toBe(true);
    expect(done.metrics.exitCode).toBe(3);

    const rows = (await api(server, 'GET', '/api/stats/models')) as Array<{ failedCount?: number }>;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.reduce((a, r) => a + (r.failedCount ?? 0), 0)).toBe(1);
    await page.goto(`${server.url}stats?token=${TOKEN}`);
    await settle(page);
    await expect.poll(async () => await page.locator('body').innerText()).toContain('落ちた 1 件');
  });
});
