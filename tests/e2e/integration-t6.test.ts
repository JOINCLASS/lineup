// T6: 全画面を見本データで通す統合 e2e（console error 0・横スクロール 0・Compose・表示文字・Workspaces 件数）
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-t6-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);
const SCREENS = ['', 'tasks/demo-01', 'stats', 'workspaces', 'settings/general'];

describe.skipIf(!browser)('e2e: T6 統合確認', () => {
  let tmp: string;
  let server: Started;
  let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;
  const base = () => server.url.replace(/\/$/, '');
  const open = async (path: string, w = 1440) => {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(`${base()}/${path}`);
    await page.locator('.sidebar').first().waitFor({ state: 'visible' });
    await page.waitForTimeout(400);
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-t6-')));
    const demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    page = await (await browser!.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/favicon/.test(m.location().url ?? '')) errors.push(`console: ${m.text()}`);
    });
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

  it('ホーム→タスク→Stats→Workspaces→Settings を巡回して console error・pageerror が 0 件', async () => {
    for (const p of SCREENS) await open(p);
    await open('?compose=1');
    expect(errors).toEqual([]);
  }, 120_000);

  it('1024・1280・1440・1920 幅の全画面で横スクロールが出ない', async () => {
    for (const w of [1024, 1280, 1440, 1920]) {
      for (const p of SCREENS) {
        await open(p, w);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(over, `${w} /${p}`).toBeLessThanOrEqual(0);
      }
    }
  }, 180_000);

  it('全画面で C と ⌘K により Compose が開き、Esc で閉じる', async () => {
    const dlg = page.getByRole('dialog');
    for (const p of SCREENS) {
      await open(p);
      await page.keyboard.press('c');
      await dlg.waitFor({ state: 'visible' });
      await page.keyboard.press('Escape');
      await dlg.waitFor({ state: 'detached' });
      await page.keyboard.press('Meta+k');
      await page.keyboard.type('New task');
      await page.keyboard.press('Enter');
      await dlg.waitFor({ state: 'visible' });
      await page.keyboard.press('Escape');
      await dlg.waitFor({ state: 'detached' });
    }
  }, 120_000);

  it('全画面の表示テキストに「時間0分」「0秒」「Codex ·」が無い', async () => {
    for (const w of [1024, 1440]) {
      for (const p of SCREENS) {
        await open(p, w);
        const text = await page.locator('body').innerText();
        expect(text, `${w} /${p}`).not.toMatch(/時間0分|Codex ·/);
        expect(text, `${w} /${p}`).not.toMatch(/(^|[^\d])0秒/);
      }
    }
  }, 120_000);

  it('左の欄の Workspaces 数と見出しの件数・表の行数が一致する', async () => {
    await open('workspaces');
    await page.locator('.ws-table').waitFor({ state: 'visible' });
    const side = Number(await page.locator('.sidebar a[href="/workspaces"] .count').innerText());
    const head = Number(await page.locator('.page-head .count-pill').first().innerText());
    const rows = await page.locator('.ws-table tbody tr').count();
    expect(side).toBe(head);
    expect(head).toBe(rows);
  });
});
