// FR-2 / FR-8: 1024 幅のホームの常設入力欄と、72px の左の欄の下部を実画面で測る
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-home-rail-token-0123456789';
const browser: Browser | null = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);
const SCREENS = ['', 'tasks/demo-01', 'stats', 'workspaces', 'settings/general'];

describe.skipIf(!browser)('e2e: ホームの常設入力欄と 72px の左の欄', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-rail-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    page = await (await browser!.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    page.setDefaultTimeout(20_000);
    await page.goto(`${server.url}?token=${TOKEN}`);
  }, 300_000);

  afterAll(async () => {
    await page?.context().close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR; else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (prevFlag === undefined) delete process.env.LINEUP_DEMO_AGENTS; else process.env.LINEUP_DEMO_AGENTS = prevFlag;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  const open = async (w: number, path: string) => {
    await page.setViewportSize({ width: w, height: 800 });
    await page.goto(`${server.url.replace(/\/$/, '')}${path}`);
    await page.locator('.sidebar').first().waitFor({ state: 'visible' });
  };

  for (const w of [1024, 1280, 1440, 1920]) {
    it(`${w}幅: ホームの textarea が見え高さ 40px 以上、横スクロール無し`, async () => {
      await open(w, '/');
      const ta = page.locator('.home-compose textarea');
      await ta.waitFor({ state: 'visible' });
      expect((await ta.boundingBox())!.height).toBeGreaterThanOrEqual(40);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
  }

  it('1024幅: 入力欄が上の帯の下にあり、空の 32px 帯だけではない', async () => {
    await open(1024, '/');
    await page.locator('.home-compose .composer').waitFor({ state: 'visible' });
    const box = await page.locator('.home-compose').boundingBox();
    expect(box!.height).toBeGreaterThan(80);
  });

  it('1024幅の全画面: 左の欄の下部が切れず「Lineup」が出ない・ラベルは aria-label で保たれる', async () => {
    for (const s of SCREENS) {
      await open(1024, `/${s}`);
      const bad = await page.evaluate(() => {
        const side = document.querySelector('.sidebar')!.getBoundingClientRect();
        const out: string[] = [];
        for (const el of document.querySelectorAll('.side-foot *')) {
          const r = (el as HTMLElement).getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.right > side.right + 0.5 || r.bottom > innerHeight + 0.5) out.push(String(el.className));
          if ((el.textContent ?? '').trim() === 'Lineup') out.push('Lineup visible');
        }
        return out;
      });
      expect(bad, s).toEqual([]);
    }
    const label = await page.locator('.side-foot a[href="/settings/general"]').getAttribute('aria-label');
    expect(label).toBeTruthy();
  });
});
