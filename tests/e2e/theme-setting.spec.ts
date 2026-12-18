// 第5版L T1: 外観設定（System / Light / Dark）の保存・追従・初回描画前の適用
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-theme-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: 外観設定', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-theme-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    await page.goto(`${server.url}?token=${TOKEN}`);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  const theme = () => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  const heading = () => page.getByRole('heading', { name: '外観' }).waitFor();
  const open = async () => {
    await page.goto(`${server.url}/settings/general`);
    await heading();
  };

  it('外観の見出しと 3 択（アイコン付き）が出る', async () => {
    await open();
    const group = page.getByRole('group', { name: '外観' });
    for (const l of ['System', 'Light', 'Dark']) {
      const b = group.getByRole('button', { name: l });
      await b.waitFor();
      expect(await b.locator('svg').count()).toBe(1);
    }
    expect(await group.getByRole('button', { name: 'System' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('既定は System で、OS の配色に従い実行中の切替にも追従する', async () => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.reload();
    await heading();
    expect(await theme()).toBe('light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
  });

  it('Light は保存され、再読み込み後も OS 設定より優先される', async () => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await open();
    await page.getByRole('group', { name: '外観' }).getByRole('button', { name: 'Light' }).click();
    expect(await theme()).toBe('light');
    await page.reload();
    await heading();
    expect(await theme()).toBe('light');
  });

  it('保存済みライトの再読み込みで DOMContentLoaded 前に data-theme が light になる', async () => {
    await page.addInitScript(() => {
      document.addEventListener('DOMContentLoaded', () => {
        (window as unknown as { __themeAtDcl: string | null }).__themeAtDcl = document.documentElement.getAttribute('data-theme');
      });
    });
    await page.reload();
    const at = await page.evaluate(() => (window as unknown as { __themeAtDcl: string | null }).__themeAtDcl);
    expect(at).toBe('light');
    expect(await page.evaluate(() => document.documentElement.style.colorScheme)).toBe('light');
  });

  it('theme 未設定の既存データは System として扱われる', async () => {
    await page.evaluate(() => localStorage.removeItem('lineup.theme'));
    await page.emulateMedia({ colorScheme: 'light' });
    await page.reload();
    expect(await theme()).toBe('light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.reload();
    expect(await theme()).toBe('dark');
  });

  it('console error と pageerror が出ない', () => {
    expect(errors).toEqual([]);
  });
});
