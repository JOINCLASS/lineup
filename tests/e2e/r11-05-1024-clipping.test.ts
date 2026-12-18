// 外部評価 第11回 #5・#6（FR-5）: 幅 1024 で検証の再実行・情報欄・浮く入力欄のチップが親に収まる
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-r11-05-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: review-r11 #5 #6 幅 1024', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;
  let taskIds: string[] = [];

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-r11-05-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1024, height: 700 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    await page.goto(`${server.url}?token=${TOKEN}`);
    const res = await page.request.get(`${server.url}api/tasks`, { headers: { 'x-workbench': '1', authorization: `Bearer ${TOKEN}` } });
    taskIds = ((await res.json()) as Array<{ id: string }>).map((t) => t.id);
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

  const noHScroll = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  /** 子の矩形が親の矩形に収まらない要素の数（親から横に 1px までは許す） */
  const overflowing = (parentSel: string, childSel: string) =>
    page.evaluate(([p, c]) => {
      let bad = 0;
      for (const parent of Array.from(document.querySelectorAll(p!))) {
        const pr = parent.getBoundingClientRect();
        for (const child of Array.from(parent.querySelectorAll(c!))) {
          const r = child.getBoundingClientRect();
          if (r.width > 0 && (r.right > pr.right + 1 || r.left < pr.left - 1)) bad++;
        }
      }
      return bad;
    }, [parentSel, childSel] as const);

  it('検証の再実行ボタンと情報欄が親に収まり、横スクロールが出ない', async () => {
    let checked = 0;
    for (const id of taskIds.slice(0, 12)) {
      await page.goto(`${server.url.replace(/\/$/, '')}/tasks/${id}`);
      await page.locator('.info').waitFor();
      expect(await overflowing('.info', '.sec-title .act, .sec-title .status')).toBe(0);
      expect(await overflowing('.figure', '.s, .v')).toBe(0);
      const clipped = await page.evaluate(() => Array.from(document.querySelectorAll('.figure .s')).filter((e) => e.scrollWidth > e.clientWidth + 1).length);
      expect(clipped).toBe(0);
      expect(await noHScroll()).toBe(true);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('浮く入力欄のチップが親に収まる', async () => {
    await page.goto(`${server.url.replace(/\/$/, '')}/`);
    await page.locator('body').click();
    await page.keyboard.press('c');
    await page.locator('.quick-compose .composer-bar').waitFor();
    await page.locator('.quick-compose .composer-input').fill('調べて');
    expect(await overflowing('.quick-compose .composer-bar', '.opt')).toBe(0);
    const clipped = await page.evaluate(() => Array.from(document.querySelectorAll('.quick-compose .opt')).filter((e) => e.scrollWidth > e.clientWidth + 1).length);
    expect(clipped).toBe(0);
    expect(await noHScroll()).toBe(true);
  });
});
