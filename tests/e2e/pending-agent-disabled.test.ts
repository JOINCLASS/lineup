// T4 e2e: 承認待ちの Agent は New task の一覧と Workspace の起動ダイアログで aria-disabled + title の断りになり、選べず起動もできない。定額のモデルは一覧で「定額」と出る
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-pending-disabled-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: 承認待ちの Agent の無効表示', () => {
  let tmp: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  let wsId: string;
  const posts: string[] = [];
  const prev = { cfg: process.env.WORKBENCH_CONFIG_DIR, path: process.env.PATH };
  const api = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${server.url}api${path}`, {
      method,
      headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return (await r.json().catch(() => ({}))) as any;
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-pending-dis-')));
    const repo = join(tmp, 'repo');
    const bin = join(tmp, 'bin');
    mkdirSync(repo);
    mkdirSync(bin);
    for (const c of ['gemini', 'claude']) {
      writeFileSync(join(bin, c), '#!/bin/sh\nsleep 5\n');
      chmodSync(join(bin, c), 0o755);
    }
    process.env.PATH = `${bin}:${process.env.PATH}`;
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'user');
    const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
    git('init', '-b', 'main');
    git('config', 'user.email', 't@example.com');
    git('config', 'user.name', 't');
    writeFileSync(join(repo, 'README.md'), 'hi\n');
    const cfgFile = join(repo, 'workbench.config.json');
    const gemini = { id: 'gemini', label: 'gemini', command: 'gemini', args: [] as string[] };
    const models = [
      { agentKind: 'gemini', model: 'gem-x', label: 'gem-x', price: { input: 1, output: 2, currency: 'USD' } },
      { agentKind: 'claude', model: 'claude-max', label: 'claude-max', billing: 'subscription', plan: 'Max' },
    ];
    const claude = { id: 'claude', label: 'claude', command: 'claude', args: [] as string[] };
    writeFileSync(cfgFile, JSON.stringify({ agents: [claude, gemini], models }));
    git('add', '.');
    git('commit', '-m', 'init');
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo, port: 0, token: TOKEN, webRoot });
    const st = await api('GET', '/config-trust');
    await api('POST', '/config-trust', { hash: st.hash });
    writeFileSync(cfgFile, JSON.stringify({ agents: [claude, { ...gemini, args: ['--yolo'] }], models }));
    wsId = (await api('GET', '/workspaces'))[0].id;
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('request', (r) => {
      if (r.method() === 'POST' && /\/api\/(tasks|workspaces\/[^/]+\/agents)$/.test(new URL(r.url()).pathname)) posts.push(`${r.url()} ${r.postData() ?? ''}`);
    });
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prev.cfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prev.cfg;
    process.env.PATH = prev.path;
    if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  const openList = async () => {
    await page.goto(`${server.url}tasks/new?token=${TOKEN}`);
    const ta = page.locator('textarea').first();
    await ta.waitFor({ state: 'visible' });
    await ta.fill('何かする');
    await page.locator('button.opt[aria-haspopup="listbox"]:has(.lucide-bot):not([disabled])').click();
    await page.locator('[role="option"]').first().waitFor();
  };

  it('New task の一覧で承認待ちの Agent が aria-disabled と title の断りを持つ', async () => {
    await openList();
    const row = page.locator('[role="option"]').filter({ hasText: 'gem-x' });
    await row.waitFor();
    expect(await row.getAttribute('aria-disabled')).toBe('true');
    expect(await row.getAttribute('title')).toMatch(/承認/);
  });

  it('承認待ちの Agent は選べず起動もできない', async () => {
    await openList();
    const row = page.locator('[role="option"]').filter({ hasText: 'gem-x' });
    await row.click({ force: true });
    expect(await row.getAttribute('aria-selected')).not.toBe('true');
    await page.locator('textarea').first().press('Meta+Enter').catch(() => undefined);
    await page.waitForTimeout(500);
    expect(posts.filter((u) => /\/api\/tasks /.test(u) && /gemini/.test(u))).toEqual([]);
  });

  it('billing: subscription のモデルが一覧で「定額」と出る', async () => {
    await openList();
    const row = page.locator('[role="option"]').filter({ hasText: 'claude-max' });
    await row.waitFor();
    expect(await row.innerText()).toContain('定額');
  });

  it('Workspace の起動ダイアログでも承認待ちの Agent が aria-disabled と title の断りを持ち、選べない', async () => {
    await page.goto(`${server.url}workspaces/${wsId}?token=${TOKEN}`);
    await page.getByRole('button', { name: /Agent を起動/ }).first().click();
    await page.locator('[role="dialog"]').waitFor();
    const radio = page.locator('[role="dialog"] [role="radio"][data-kind="gemini"]');
    expect(await radio.getAttribute('aria-disabled')).toBe('true');
    expect(await radio.getAttribute('title')).toMatch(/承認/);
    await radio.click({ force: true });
    expect(await radio.getAttribute('aria-checked')).toBe('false');
    await page.locator('[role="dialog"] textarea').press('Meta+Enter');
    await page.waitForTimeout(500);
    // 承認待ちの gemini は選べないので、起動されるとしても導入済みで承認済みの claude だけ
    const launched = posts.filter((u) => /\/agents /.test(u));
    expect(launched.filter((u) => /gemini/.test(u))).toEqual([]);
  });
});
