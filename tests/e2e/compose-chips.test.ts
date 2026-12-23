// C キーの浮く入力欄: チップ（Base branch・検証コマンド）を縮めない／上限到達時の ⌘↵ の案内
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-compose-chips-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: 入力欄のチップと上限の案内', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  const ctxs: BrowserContext[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-chips-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
  }, 300_000);

  afterAll(async () => {
    for (const c of ctxs) await c.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (prevFlag === undefined) delete process.env.LINEUP_DEMO_AGENTS;
    else process.env.LINEUP_DEMO_AGENTS = prevFlag;
    if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  const openCompose = async (width: number, limit?: number): Promise<Page> => {
    const ctx = await browser!.newContext({ viewport: { width, height: 900 } });
    ctxs.push(ctx);
    const page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    // 見本の設定には検証コマンドが無いので、応答に 1 つ足してチップを出す
    await page.route('**/api/task-options', async (route) => {
      const res = await route.fetch();
      const body = (await res.json()) as Record<string, unknown>;
      await route.fulfill({ response: res, json: { ...body, verifyCommands: ['sh check.sh'], ...(limit === undefined ? {} : { maxConcurrentTasks: limit }) } });
    });
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.locator('.sidebar').first().waitFor();
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('c');
    await page.getByRole('dialog', { name: '新しいタスク' }).waitFor();
    return page;
  };

  for (const width of [1024, 1440]) {
    it(`${width}px: Base branch と検証コマンドのチップの文字が見え、幅が文字幅以上`, async () => {
      const page = await openCompose(width);
      const dlg = page.getByRole('dialog', { name: '新しいタスク' });
      await expect.poll(() => dlg.locator('.composer-bar .mono').count()).toBeGreaterThanOrEqual(2);
      const res = await dlg.locator('.composer-bar .opt').evaluateAll((chips) =>
        chips
          .filter((c) => c.querySelector('.mono'))
          .map((c) => {
            const mono = c.querySelector('.mono') as HTMLElement;
            const range = document.createRange();
            range.selectNodeContents(mono);
            const textW = range.getBoundingClientRect().width;
            const cs = getComputedStyle(mono);
            return { text: mono.textContent ?? '', textW, w: mono.getBoundingClientRect().width, chipW: c.getBoundingClientRect().width, visible: cs.display !== 'none' && cs.visibility !== 'hidden', clipped: mono.scrollWidth > mono.clientWidth + 1 };
          }),
      );
      expect(res.length).toBeGreaterThanOrEqual(2);
      for (const r of res) {
        expect(r.text.length).toBeGreaterThan(0);
        expect(r.visible).toBe(true);
        expect(r.clipped).toBe(false);
        expect(r.w + 0.5).toBeGreaterThanOrEqual(r.textW);
        expect(r.chipW).toBeGreaterThanOrEqual(r.textW);
      }
    });
  }

  it('上限に達していると ⌘↵ で案内が出て、入力は残る', async () => {
    const page = await openCompose(1440, 0);
    const dlg = page.getByRole('dialog', { name: '新しいタスク' });
    const ta = dlg.locator('textarea');
    await ta.fill('テストの指示');
    await expect.poll(() => dlg.locator('.agents-count').innerText()).toContain('同時実行');
    await ta.press('Control+Enter');
    await expect.poll(() => dlg.innerText()).toContain('同時に動かせる上限（0 件）に達しています。どれかが終わるか止めると始められます');
    expect(await ta.inputValue()).toBe('テストの指示');
  });
});
