// 第5版N FR-7: 1024×700 で承認ダイアログの題名が窓の上で切れず、本文がスクロールできる
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-trust-height-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: 承認ダイアログの高さ', () => {
  let tmp: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-trust-h-')));
    const repo = join(tmp, 'repo');
    mkdirSync(repo);
    const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
    git('init', '-b', 'main');
    git('config', 'user.email', 't@example.com');
    git('config', 'user.name', 't');
    writeFileSync(join(repo, 'README.md'), 'hi\n');
    // 変更の一覧が窓より長くなるよう、承認対象を大量に並べる
    const agents = Array.from({ length: 30 }, (_, i) => ({ id: `agent-${i}`, label: `Agent ${i}`, command: 'sh', args: ['-c', `echo ${i}`] }));
    const verifyCommands = Array.from({ length: 30 }, (_, i) => `npm run check-${i}`);
    writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ agents, verifyCommands }));
    git('add', '.');
    git('commit', '-m', 'init');
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'user');
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1024, height: 700 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  it('題名の上端が窓内にあり、ダイアログが窓に収まり、本文がスクロールできる', async () => {
    await page.goto(`${server.url}?token=${TOKEN}`);
    const dialog = page.locator('[role="alertdialog"]');
    await page.getByRole('button', { name: '内容を見て承認' }).click();
    await dialog.waitFor();
    const m = await page.evaluate(() => {
      const d = document.querySelector('[role="alertdialog"]')!;
      const h = d.querySelector('h2')!.getBoundingClientRect();
      const r = d.getBoundingClientRect();
      const body = d.querySelector('.dialog-body') as HTMLElement;
      const foot = d.querySelector('.dialog-foot')!.getBoundingClientRect();
      return { h2Top: h.top, top: r.top, bottom: r.bottom, footBottom: foot.bottom, scrollable: body.scrollHeight > body.clientHeight, overflowY: getComputedStyle(body).overflowY, vh: innerHeight };
    });
    expect(m.h2Top).toBeGreaterThanOrEqual(0);
    expect(m.top).toBeGreaterThanOrEqual(0);
    expect(m.bottom).toBeLessThanOrEqual(m.vh);
    expect(m.footBottom).toBeLessThanOrEqual(m.vh); // 操作ボタンも窓内
    expect(m.scrollable).toBe(true);
    expect(['auto', 'scroll']).toContain(m.overflowY);
  });
});
