// FR-1: 浮く入力欄（Compose）を C・⌘K・?compose=1 で開き、実画面の大きさ・文字を測る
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
const SCREENS = ['tasks/demo-01', '', 'stats', 'workspaces', 'settings/general'];

describe.skipIf(!browser)('e2e: Compose', () => {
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
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    await page.goto(`${server.url}?token=${TOKEN}`);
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

  async function check() {
    const dlg = page.getByRole('dialog');
    await dlg.waitFor({ state: 'visible' });
    await dlg.locator('textarea').waitFor({ state: 'visible' });
    // 推奨が届くまでは Agent が「確認中…」。届いてから中身を検査する
    await expect.poll(() => dlg.innerText(), { timeout: 15_000 }).toMatch(/Claude Code|Codex CLI|Gemini CLI/);
    const box = (await dlg.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(560);
    expect(box.width).toBeLessThanOrEqual(720);
    const vw = page.viewportSize()!.width;
    expect(Math.abs(box.x + box.width / 2 - vw / 2)).toBeLessThan(40);
    expect(box.y).toBeLessThan(200);
    // 他の部品に隠れていない（中心・textarea の中心の最前面が dialog の中）
    for (const sel of ['textarea', 'button[type=submit]']) {
      const inside = await page.evaluate((s) => {
        const el = document.querySelector(`[role=dialog] ${s}`)!;
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return !!top && !!top.closest('[role=dialog]');
      }, sel);
      expect(inside, sel).toBe(true);
    }
    const text = await dlg.innerText();
    expect(text).not.toContain('使える Agent がありません');
    expect(((await dlg.textContent()) ?? '').replace(/\s+/g, ' ')).toContain('⌘↵ 開始');
    expect(text.split('\n').filter((l) => [...l.trim()].length === 1 && !/[⌘↵⇧⌃⌥]/.test(l))).toEqual([]);
    expect(text).toMatch(/Claude Code|Codex CLI|Gemini CLI/);
  }

  it('C で全画面に同じ dialog が開く', async () => {
    for (const u of SCREENS) {
      await page.goto(`${server.url}${u}`);
      await page.waitForTimeout(500);
      await page.keyboard.press('c');
      await check();
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }
    expect(errors).toEqual([]);
  }, 120_000);

  it('⌘K の「New task」で全画面に同じ dialog が開く', async () => {
    for (const u of SCREENS) {
      await page.goto(`${server.url}${u}`);
      await page.waitForTimeout(500);
      await page.keyboard.press('Meta+k');
      await page.keyboard.type('New task');
      await page.keyboard.press('Enter');
      await check();
      await page.keyboard.press('Escape');
      await page.getByRole('dialog').waitFor({ state: 'detached' });
    }
  }, 120_000);

  it('?compose=1 で最初から開いている', async () => {
    for (const u of SCREENS) {
      await page.goto(`${server.url}${u}?compose=1`);
      await check();
    }
  }, 60_000);

  it('Agent の検出が遅くても、開いた瞬間から入力欄が出て書ける（開始は検出の後）', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    await page.route('**/api/agents/status**', async (route) => { await gate; await route.continue().catch(() => undefined); });
    try {
      for (const u of ['tasks/demo-01', '']) {
        await page.goto(`${server.url}${u}`);
        await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => undefined);
        await page.keyboard.press('c');
        const dlg = page.getByRole('dialog');
        const ta = dlg.locator('textarea');
        await ta.waitFor({ state: 'visible', timeout: 1_000 });
        expect(await dlg.innerText()).not.toContain('使える Agent がありません');
        await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('TEXTAREA');
        await page.keyboard.type('先に書く');
        expect(await ta.inputValue()).toBe('先に書く');
        expect(await dlg.locator('button[type=submit]').isDisabled()).toBe(true);
        await page.keyboard.press('Escape');
        await dlg.waitFor({ state: 'detached' });
      }
    } finally {
      release();
      await page.unroute('**/api/agents/status**');
    }
  }, 60_000);

  it('開いた後に種類と Agent · モデルの表示が別の値へ切り替わらない（読み込みが遅くても）', async () => {
    await page.route('**/api/stats/**', async (route) => { await new Promise((r) => setTimeout(r, 800)); await route.continue().catch(() => undefined); });
    try {
      for (const u of ['', 'tasks/demo-01', 'tasks/demo-01']) {
        await page.goto(`${server.url}${u}`);
        await page.waitForTimeout(1500);
        await page.evaluate(() => {
          const w = window as unknown as { seen: { kind: string[]; agent: string[] } };
          w.seen = { kind: [], agent: [] };
          const rec = () => {
            const d = document.querySelector('.quick-compose');
            if (!d) return;
            const [k, a] = Array.from(d.querySelectorAll<HTMLElement>('.composer-bar button.opt'));
            const kt = k?.innerText.trim() ?? '';
            const at = (a?.innerText ?? '').replace(/推奨/g, '').replace(/\s+/g, ' ').trim();
            if (kt && w.seen.kind.at(-1) !== kt) w.seen.kind.push(kt);
            if (at && !at.includes('確認中') && w.seen.agent.at(-1) !== at) w.seen.agent.push(at);
          };
          new MutationObserver(rec).observe(document.body, { subtree: true, childList: true, characterData: true });
        });
        await page.keyboard.press('c');
        await page.getByRole('dialog').waitFor({ state: 'visible' });
        await page.waitForTimeout(2000);
        const seen = await page.evaluate(() => (window as unknown as { seen: { kind: string[]; agent: string[] } }).seen);
        expect(seen.kind, `種類の表示の移り変わり（${u || 'ホーム'}）`).toHaveLength(1);
        expect(seen.agent, `Agent の表示の移り変わり（${u || 'ホーム'}）`).toHaveLength(1);
        await page.keyboard.press('Escape');
        await page.getByRole('dialog').waitFor({ state: 'detached' });
      }
    } finally {
      await page.unroute('**/api/stats/**');
    }
  }, 90_000);
});
