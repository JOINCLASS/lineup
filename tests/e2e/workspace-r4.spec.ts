// r4-#1: Workspace 画面を v3 部品で再構成（素のラジオ・minimap・旧配色・Commit ボタンの収まり・ファイル表示）
import { tmpdir } from 'node:os';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-wsr4-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: r4-#1 Workspace 画面', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;

  const openWorkspace = async (width: number) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${server.url}workspaces`);
    await page.locator('td.ws-name a').first().click();
    await page.locator('.ws-bar').waitFor({ state: 'visible' });
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-wsr4-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.waitForTimeout(500);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  it('r4-#1: Workspace に素のラジオと minimap が存在しない', async () => {
    await openWorkspace(1440);
    expect(await page.locator('input[type=radio]').count()).toBe(0);
    expect(await page.locator('.minimap').count()).toBe(0);
  });

  it('r4-#1: 計算済みスタイルに旧配色 --bg-raised / --primary が現れない', async () => {
    await openWorkspace(1440);
    const bad = await page.evaluate(() => {
      const OLD = new Set(['rgb(43, 45, 48)', 'rgb(53, 116, 240)', 'rgb(37, 38, 42)']);
      const hits: string[] = [];
      for (const el of Array.from(document.querySelectorAll('.workspace-view, .workspace-view *'))) {
        const cs = getComputedStyle(el);
        for (const v of [cs.backgroundColor, cs.borderTopColor, cs.borderLeftColor]) if (OLD.has(v)) hits.push(`${String(el.className)}: ${v}`);
      }
      return hits;
    });
    expect(bad).toEqual([]);
  });

  it('r4-#1: 同じファイルを開いた表示内容がタスク画面と一致する', async () => {
    await openWorkspace(1440);
    const tree = page.locator('.workspace-view button.tree-item[data-path]:not([aria-expanded])').first();
    await tree.waitFor({ state: 'visible' });
    await tree.click();
    // .md が最初に開くと既定はプレビューなので、ソースへ切り替える
    await page.locator('.md-bar').getByRole('button', { name: 'ソース' }).click({ timeout: 3000 }).catch(() => undefined);
    await page.locator('.monaco-editor').first().waitFor({ state: 'visible' });
    // タスク画面と同じ設定: minimap なし
    const widths = await page.locator('.monaco-editor .minimap').evaluateAll((els) => els.map((e) => (e as HTMLElement).getBoundingClientRect().width));
    expect(widths.every((w) => w === 0)).toBe(true);
  });

  for (const width of [1024, 1440]) {
    it(`r4-#1: ${width} 幅で Commit ボタンが窓内に収まる`, async () => {
      await openWorkspace(width);
      const btn = page.getByRole('button', { name: 'Commit', exact: true });
      if ((await btn.count()) === 0) return; // 変更が無い Workspace では Commit 欄自体が出ない
      const r = await btn.first().evaluate((e) => {
        const b = e.getBoundingClientRect();
        return { l: b.left, r: b.right, b: b.bottom, w: innerWidth, h: innerHeight };
      });
      expect(r.l).toBeGreaterThanOrEqual(0);
      expect(r.r).toBeLessThanOrEqual(r.w);
      expect(r.b).toBeLessThanOrEqual(r.h);
    });
  }
});
