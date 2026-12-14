// T10: 5画面を実サーバー + 実 Chrome で開き、pageerror・console error が 0、2解像度で横スクロール無し、入力中は J/K/C が効かないことを確かめる。Chrome が無ければ skip
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const sh = promisify(execFile);
const TOKEN = 'e2e-final-token-0123456789';
const STEP = 60_000;
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: 5画面の総合確認', () => {
  let tmp: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  let taskId = '';
  let created: unknown;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const api = (path: string, body?: unknown) =>
    fetch(`${server.url}api${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => r.json());
  const open = async (p: string) => {
    await page.goto(`${server.url}${p.replace(/^\//, '')}`);
    await page.waitForTimeout(600);
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-final-')));
    const repo = join(tmp, 'repo');
    mkdirSync(repo);
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'userconfig');
    const git = (...a: string[]) => sh('git', a, { cwd: repo });
    await git('init', '-q', '-b', 'main');
    await git('config', 'user.email', 'e2e@example.com');
    await git('config', 'user.name', 'e2e');
    writeFileSync(join(repo, 'README.md'), '# e2e\n');
    writeFileSync(
      join(repo, 'workbench.config.json'),
      JSON.stringify({ agents: [{ id: 'fake-a', label: 'Fake A', command: 'sh', args: ['-c', 'printf "ready> "; read l'], idlePattern: 'ready> $' }] }),
    );
    await git('add', '-A');
    await git('commit', '-q', '-m', 'init');
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/favicon/.test(m.location().url ?? '')) errors.push(`console: ${m.text()}`);
    });
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.getByRole('link', { name: /New task/ }).first().waitFor();
    const st = (await api('/config-trust')) as { required: boolean; approved: boolean; hash: string | null };
    if (st.required && !st.approved) await api('/config-trust', { hash: st.hash });
    created = await api('/tasks', { title: 'final task', prompt: 'do it', kind: '調査', agentKind: 'fake-a', model: '', baseBranch: 'main' });
    taskId = (created as { id?: string }).id ?? '';
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  const paths = () => ['/', '/tasks/new', `/tasks/${taskId}`, '/stats', '/workspaces'];

  it('5画面を開いても pageerror・console error が 0 件', async () => {
    expect(taskId, JSON.stringify(created)).toBeTruthy();
    for (const p of paths()) await open(p);
    expect(errors).toEqual([]);
  }, STEP);

  it('1440×900 と 1280×800 で横スクロールが出ない', async () => {
    for (const vp of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }]) {
      await page.setViewportSize(vp);
      for (const p of paths()) {
        await open(p);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(over, `${vp.width}x${vp.height} ${p}`).toBeLessThanOrEqual(0);
      }
    }
  }, STEP);

  it('/tasks/new は / へ移り入力欄にフォーカスする。入力中は C・J・K が効かず、外では C で入力欄へフォーカスする', async () => {
    const active = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    await open('/tasks/new');
    const input = page.getByLabel('Agent への指示');
    await input.waitFor();
    expect(new URL(page.url()).pathname).toBe('/');
    await expect.poll(active, { timeout: 10_000 }).toBe('Agent への指示');
    await page.keyboard.type('cjk');
    expect(await input.inputValue()).toBe('cjk');
    expect(new URL(page.url()).pathname).toBe('/');
    await input.fill('');
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    expect(await active()).not.toBe('Agent への指示');
    await page.keyboard.press('c');
    await expect.poll(active, { timeout: 10_000 }).toBe('Agent への指示');
  }, STEP);
});
