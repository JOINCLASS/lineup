// 12/15 CEO「こういうリストは字下げをしてください」: グループの中の行は見出しの矢印の分だけ字下げし、状態の印を見出しの状態の印の真下に揃える
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-indent-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: ホームの一覧の字下げ', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-indent-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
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

  for (const width of [1024, 1440]) {
    it(`${width}: 行の状態の印が見出しの状態の印の真下にあり、見出しの矢印より右に字下げされている`, async () => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(server.url);
      await page.locator('.group-head').first().waitFor();
      const m = await page.evaluate(() => {
        const heads = Array.from(document.querySelectorAll<HTMLElement>('.group-head'));
        return heads.map((h) => {
          const chev = h.querySelector('.chev')!.getBoundingClientRect();
          const icon = h.querySelector('.chev ~ svg, .chev ~ * svg, .chev + *')!.getBoundingClientRect();
          let row = h.parentElement!.children[Array.from(h.parentElement!.children).indexOf(h) + 1] as HTMLElement | undefined;
          while (row && !row.matches('.row')) row = row.nextElementSibling as HTMLElement | undefined;
          const rowIcon = row?.querySelector('svg')?.getBoundingClientRect();
          const title = row?.querySelector('.title')?.getBoundingClientRect();
          const headTitle = document.querySelector('.list-head > :nth-child(2)')!.getBoundingClientRect();
          return { chevLeft: chev.left, iconLeft: icon.left, rowIconLeft: rowIcon?.left, titleLeft: title?.left, headTitleLeft: headTitle.left };
        });
      });
      expect(m.length).toBeGreaterThan(1);
      for (const g of m) {
        if (g.rowIconLeft === undefined) continue;
        expect(Math.abs(g.rowIconLeft - g.iconLeft)).toBeLessThanOrEqual(1);
        expect(g.rowIconLeft - g.chevLeft).toBeGreaterThanOrEqual(14);
        expect(Math.abs(g.titleLeft! - g.headTitleLeft)).toBeLessThanOrEqual(1);
      }
    }, 60_000);
  }

  it('左上に偽物の窓のボタン（3つの丸）を描かない。Mac のアプリでは本物のボタンの分を空けて上の帯で窓を動かせる', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(server.url);
    await page.locator('.titlebar').waitFor();
    const dots = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('.sidebar *')).filter((el) => {
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      return r.top < 48 && r.width >= 10 && r.width <= 14 && Math.abs(r.width - r.height) < 1 && cs.borderRadius === '50%';
    }).length);
    expect(dots).toBe(0);
    const browser = await page.evaluate(() => ({ pad: getComputedStyle(document.querySelector('.titlebar')!).paddingLeft, drag: getComputedStyle(document.querySelector('.titlebar')!).getPropertyValue('-webkit-app-region') }));
    expect(browser.pad).toBe('12px');
    expect(browser.drag).not.toBe('drag');
    const app = await page.evaluate(() => {
      document.documentElement.classList.add('mac-app');
      const t = getComputedStyle(document.querySelector('.titlebar')!);
      const head = document.querySelector('.page-head, .list-top, header');
      const btn = document.querySelector('.titlebar button, .titlebar .repo-switch');
      const r = { pad: t.paddingLeft, drag: t.getPropertyValue('-webkit-app-region'), btn: btn ? getComputedStyle(btn).getPropertyValue('-webkit-app-region') : 'none' };
      document.documentElement.classList.remove('mac-app');
      return { ...r, hasHead: !!head };
    });
    expect(app.pad).toBe('76px');
    expect(app.drag).toBe('drag');
    expect(app.btn).toBe('no-drag');
    // 狭い幅（左の欄が印だけ）でも、本物の窓のボタン（左 16〜約 76px）が左の欄に収まる
    await page.setViewportSize({ width: 1024, height: 700 });
    const rail = await page.evaluate(() => {
      document.documentElement.classList.add('mac-app');
      const w = document.querySelector('.sidebar')!.getBoundingClientRect().width;
      document.documentElement.classList.remove('mac-app');
      return w;
    });
    expect(rail).toBeGreaterThanOrEqual(88);
  }, 60_000);
  // 12/16 CEO「検索アイコンがおかしい」: Mac アプリでは窓のボタンの分だけ左が狭く、長いリポジトリ名に押されて検索ボタンが潰れ、虫眼鏡が欠けていた
  it('Mac アプリで長いリポジトリ名でも検索ボタンが潰れず、名前は … で切れる', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.locator('.titlebar .repo-switch .repo-name').waitFor(); // 骨格ではなく名前が出てから測る
    const m = await page.evaluate(() => {
      document.documentElement.classList.add('mac-app');
      const name = document.querySelector('.titlebar .repo-switch .repo-name') as HTMLElement | null;
      const sw = document.querySelector('.titlebar .repo-switch') as HTMLElement;
      const target = name ?? (sw.children[1] as HTMLElement);
      const prev = target.textContent;
      target.textContent = 'skill-tracker-production-workspace';
      const bar = document.querySelector('.sidebar .titlebar')!.getBoundingClientRect();
      const btn = document.querySelector('.sidebar .titlebar button[aria-label="コマンド"]')!;
      const b = btn.getBoundingClientRect();
      const svg = btn.querySelector('svg')!.getBoundingClientRect();
      const r = { bw: b.width, bh: b.height, sw: svg.width, right: b.right, barRight: bar.right, swRight: sw.getBoundingClientRect().right, bLeft: b.left,
        ellipsis: getComputedStyle(target).textOverflow, overflow: target.scrollWidth > target.clientWidth };
      target.textContent = prev;
      document.documentElement.classList.remove('mac-app');
      return r;
    });
    expect(m.bw).toBeGreaterThanOrEqual(28);
    expect(m.bh).toBeGreaterThanOrEqual(28);
    expect(m.sw).toBeGreaterThanOrEqual(14);
    expect(m.right).toBeLessThanOrEqual(m.barRight);
    expect(m.swRight).toBeLessThanOrEqual(m.bLeft);
    expect(m.ellipsis).toBe('ellipsis');
    expect(m.overflow).toBe(true);
  }, 60_000);
  // デザインレビュー第4回 N49: 長い名前の直しの後、Mac アプリでは 9 文字の「demo-repo」でも「dem…」に切れていた
  it('Mac アプリで普通の長さのリポジトリ名は切れない', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${server.url}?token=${TOKEN}`);
    await expect.poll(() => page.locator('.titlebar .repo-name').textContent()).toBe('demo-repo');
    await page.evaluate(() => document.fonts.ready);
    const m = await page.evaluate(() => {
      document.documentElement.classList.add('mac-app');
      const n = document.querySelector('.titlebar .repo-name') as HTMLElement;
      const r = { text: n.textContent, cut: n.scrollWidth > n.clientWidth };
      document.documentElement.classList.remove('mac-app');
      return r;
    });
    expect(m.text).toBe('demo-repo');
    expect(m.cut).toBe(false);
  }, 60_000);
});
