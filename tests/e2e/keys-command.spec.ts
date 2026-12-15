// T1: ⌘K はコマンド（タスク検索）、C と左欄の New task は浮く入力欄。下の帯の表記は実キーと一致する
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-keys-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: キーとコマンド', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-keys-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.waitForTimeout(500);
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

  const compose = () => page.getByRole('dialog').filter({ has: page.locator('textarea') });
  const closeAll = async () => {
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  };

  it('⌘K でコマンドが開き、浮く入力欄は開かない', async () => {
    await page.keyboard.press('Meta+k');
    await page.getByRole('dialog').waitFor({ state: 'visible' });
    expect(await compose().count()).toBe(0);
    await closeAll();
  });

  it('⌘K の入力欄に四角いフォーカスの枠が出ず、幕は確認ダイアログより薄い', async () => {
    await page.keyboard.press('Meta+k');
    const dlg = page.getByRole('dialog');
    await dlg.waitFor({ state: 'visible' });
    const r = await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>('.command-palette input')!;
      const cs = getComputedStyle(input);
      const bg = getComputedStyle(document.querySelector('.modal-backdrop')!).backgroundColor;
      return { focused: document.activeElement === input, outline: cs.outlineStyle, ring: cs.boxShadow, bg };
    });
    expect(r.focused).toBe(true);
    expect(r.outline).toBe('none');
    expect(r.ring).toBe('none');
    const alpha = Number(/rgba?\([^)]*?([\d.]+)\)$/.exec(r.bg.replace(/\s*\/\s*/, ', '))?.[1] ?? 1);
    expect(alpha).toBeLessThanOrEqual(0.4);
    await closeAll();
  });

  it('C で浮く入力欄が開く', async () => {
    await page.keyboard.press('c');
    await compose().waitFor({ state: 'visible' });
    await closeAll();
  });

  it('左欄の New task で浮く入力欄が開く', async () => {
    await page.getByRole('link', { name: /New task/ }).or(page.getByRole('button', { name: /New task/ })).first().click();
    await compose().waitFor({ state: 'visible' });
    await closeAll();
  });

  it('下の帯の表記が実際に効くキーと一致する', async () => {
    const text = (await page.locator('.list-foot').innerText()).replace(/\s+/g, ' ');
    expect(text).toMatch(/C\s*指示を書く/);
    expect(text).toMatch(/⌘\s*K\s*コマンド/);
    await page.keyboard.press('Meta+k');
    await page.getByRole('dialog').waitFor({ state: 'visible' });
    expect(await compose().count()).toBe(0);
    await closeAll();
    await page.keyboard.press('c');
    await compose().waitFor({ state: 'visible' });
    // 入力欄にフォーカス中は C で重ねて開かない
    await page.keyboard.press('c');
    expect(await page.getByRole('dialog').count()).toBe(1);
    expect(errors).toEqual([]);
  });
});
