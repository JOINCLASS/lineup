// T6: 浮く入力欄の幕・ホームで二重に見えない・初期の Agent · モデル・listbox のキー操作
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-compose-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: 浮く入力欄と Agent · モデル listbox', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-compose-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await page.goto(`${server.url}?token=${TOKEN}&compose=1`);
    await page.locator('.quick-compose textarea').waitFor({ state: 'visible' });
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (prevFlag === undefined) delete process.env.LINEUP_DEMO_AGENTS;
    else process.env.LINEUP_DEMO_AGENTS = prevFlag;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  const agentButton = () => page.locator('.quick-compose .composer-bar button.opt').nth(1);

  it('暗い幕が表示される', async () => {
    const bg = await page.locator('.overlay-layer').evaluate((el) => getComputedStyle(el).backgroundColor);
    const m = bg.match(/[\d.]+/g)!.map(Number);
    expect(m[3] ?? 1).toBeGreaterThan(0.3);
    expect(Math.max(m[0], m[1], m[2])).toBeLessThan(40);
  });

  it('ホームの常設入力欄が二重に見えない', async () => {
    const visible = await page.evaluate(() => [...document.querySelectorAll('.home-compose')].map((el) => getComputedStyle(el).visibility));
    for (const v of visible) expect(v).toBe('hidden');
  });

  it('Agent · モデルは listbox で、推奨が先頭、↑↓ と Enter で選べる', async () => {
    const initial = (await agentButton().innerText()).replace(/\s+/g, ' ');
    await agentButton().click();
    const box = page.getByRole('listbox', { name: /Agent/ });
    await box.waitFor({ state: 'visible' });
    const options = box.getByRole('option');
    const n = await options.count();
    expect(n).toBeGreaterThan(0);
    // 初期値は推奨（あれば先頭の行）か先頭の行と一致
    const first = (await options.first().innerText()).replace(/\s+/g, ' ');
    expect(initial).toContain(first.split('\n')[0].split('推奨')[0].trim().slice(0, 5));
    if (n > 1) {
      await page.keyboard.press('ArrowDown');
      const active = await box.getAttribute('aria-activedescendant');
      expect(active).toBeTruthy();
      const target = (await page.locator(`[id="${active}"]`).innerText()).replace(/\s+/g, ' ');
      await page.keyboard.press('Enter');
      await box.waitFor({ state: 'detached' });
      const after = (await agentButton().innerText()).replace(/\s+/g, ' ');
      expect(after).toContain(target.split(' ')[0]);
    }
    expect(errors).toEqual([]);
  });
});
