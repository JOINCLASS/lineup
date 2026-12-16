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

describe.skipIf(!browser)('e2e: Workspaces の件数と Settings の切替（T5）', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-ws-')));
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

  const base = () => server.url.replace(/\/$/, '');

  it('左の欄の Workspaces の数 ＝ 見出しの数 ＝ 表の行数。Merge・Discard 済みは出ない', async () => {
    await page.goto(`${base()}/workspaces`);
    await page.locator('.ws-table').waitFor({ state: 'visible' });
    const side = Number(await page.locator('.sidebar a[href="/workspaces"] .count').innerText());
    const head = Number(await page.locator('.page-head .count-pill').first().innerText());
    const rows = await page.locator('.ws-table tbody tr').count();
    expect(side).toBe(head);
    expect(head).toBe(rows);
    for (const b of await page.locator('.ws-table tbody tr').allInnerTexts()) expect(b).not.toMatch(/Discard 済み|完了/);
  });

  for (const on of [true, false]) {
    it(`Settings の切替の丸と枠の中心の y 差が${on ? 'オン' : 'オフ'}で 1px 以内`, async () => {
      await page.goto(`${base()}/settings/general`);
      const sw = page.getByRole('switch', { name: 'トークンを保存する' });
      await sw.waitFor({ state: 'visible' });
      if ((await sw.getAttribute('aria-pressed')) !== String(on)) await sw.click();
      const d = await sw.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el, '::after');
        const ty = cs.transform === 'none' ? 0 : new DOMMatrix(cs.transform).m42;
        const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius);
        return { box: r.height / 2, knob: parseFloat(cs.top) + parseFloat(cs.height) / 2 + ty, w: r.width, h: r.height, radius, knobH: parseFloat(cs.height) };
      });
      expect(Math.abs(d.box - d.knob)).toBeLessThanOrEqual(1);
      // 丸い帯の形: 32×18、角丸は高さの半分、丸は帯より 4px だけ小さい（全体の button の min-height で 28px に伸びて四角く見えていた。12/16 CEO）
      expect(d.w).toBe(32);
      expect(d.h).toBe(18);
      expect(d.radius).toBeGreaterThanOrEqual(d.h / 2);
      expect(d.h - d.knobH).toBe(4);
    });
  }

  it('同時実行上限は − 値 ＋ の部品で、↑↓ で ±1・1〜16 に収まり・直接入れた範囲外の数も収めて保存する（12/16 CEO）', async () => {
    await page.goto(`${base()}/settings/general`);
    const input = page.locator('#task-limit');
    await input.waitFor({ state: 'visible' });
    const dec = page.getByRole('button', { name: '1 減らす' });
    const inc = page.getByRole('button', { name: '1 増やす' });
    // 部品の形: 高さ 32px、−・＋ は 32px 四方、値の欄は 52px 以上、四角い輪が出ない
    const shape = await page.locator('.stepper').evaluate((el) => {
      const r = el.getBoundingClientRect();
      const b = el.querySelector('button')!.getBoundingClientRect();
      const v = el.querySelector('input')!;
      v.focus();
      const cs = getComputedStyle(v);
      return { h: r.height, bw: b.width, bh: b.height, vw: v.getBoundingClientRect().width, outline: cs.outlineStyle, ring: getComputedStyle(el).boxShadow };
    });
    expect(shape.h).toBe(32);
    expect(shape.bw).toBe(32);
    expect(shape.vw).toBeGreaterThanOrEqual(52);
    expect(shape.outline).toBe('none');
    expect(shape.ring).not.toBe('none');
    await input.fill('15'); await input.press('Enter');
    await input.press('ArrowUp');
    await expect.poll(() => input.inputValue()).toBe('16');
    await input.press('ArrowUp');
    expect(await input.inputValue()).toBe('16');
    expect(await inc.isDisabled()).toBe(true);
    await input.press('ArrowDown');
    await expect.poll(() => input.inputValue()).toBe('15');
    await input.fill('99'); await input.press('Enter');
    await expect.poll(() => input.inputValue()).toBe('16');
    await input.fill('0'); await input.press('Tab');
    await expect.poll(() => input.inputValue()).toBe('1');
    expect(await dec.isDisabled()).toBe(true);
    await inc.click(); await inc.click();
    await expect.poll(() => input.inputValue()).toBe('3');
    // 保存されている（順に送る保存が終わってサーバーが 3 を持ってから開き直しても同じ）
    await expect.poll(async () => {
      await page.reload();
      await page.locator('#task-limit').waitFor();
      await page.waitForTimeout(300);
      return page.locator('#task-limit').inputValue();
    }, { timeout: 20_000 }).toBe('3');
  });

  for (const width of [1440, 1280, 1024]) {
    it(`${width}: Settings › Agents は行を押すと詳細が開き、モデルの追加欄は詳細の中で Agent の列に揃い、区分の名前が折り返さない（12/16 CEO）`, async () => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${base()}/settings/agents`);
      const row = page.locator('summary.agent-row').first();
      await row.waitFor({ state: 'visible' });
      // 追加欄は詳細の外（一覧の左端）に出ない
      expect(await page.locator('.agent-list > .agent-item > .add-model, .agent-list > .agent-item > .agent-models').count()).toBe(0);
      const item = page.locator('details.agent-item').first();
      const was = await item.evaluate((d) => (d as HTMLDetailsElement).open);
      await row.click();
      expect(await item.evaluate((d) => (d as HTMLDetailsElement).open)).toBe(!was);
      if (was) await row.click();
      const m = await page.evaluate(() => {
        const item = document.querySelector('.agent-item')!;
        const nm = item.querySelector('.agent-row .nm')!.getBoundingClientRect();
        const detail = item.querySelector('.agent-detail')!;
        const facts = detail.querySelector('.agent-facts')!.getBoundingClientRect();
        const add = detail.querySelector('.add-model');
        const rowH = item.querySelector('.agent-row')!.getBoundingClientRect().height;
        const navs = Array.from(document.querySelectorAll<HTMLElement>('.subnav .nav-item')).map((a) => a.getBoundingClientRect().height);
        return { nmLeft: nm.left, factsLeft: facts.left, add: !!add, rowH, navMax: Math.max(...navs), hs: document.documentElement.scrollWidth > innerWidth };
      });
      expect(Math.abs(m.factsLeft - m.nmLeft)).toBeLessThanOrEqual(1);
      expect(m.add).toBe(true);
      expect(m.rowH).toBe(52);
      expect(m.navMax).toBeLessThanOrEqual(36);
      expect(m.hs).toBe(false);
    });
  }

  for (const width of [1440, 1024]) {
    it(`${width}: 左の欄の下の Settings は中身の幅だけの小さな項目（行いっぱいに伸びない。12/16 CEO）`, async () => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${base()}/settings/general`);
      const a = page.locator('.side-foot a[aria-label="Settings"]');
      await a.waitFor({ state: 'visible' });
      const m = await a.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const row = el.parentElement!.getBoundingClientRect();
        const content = Array.from(el.children).reduce((w, c) => w + (c as HTMLElement).getBoundingClientRect().width, 0);
        return { w: r.width, h: r.height, row: row.width, content };
      });
      expect(m.h).toBeLessThanOrEqual(32);
      if (width >= 1200) {
        expect(m.w).toBeLessThan(m.row * 0.6);
        expect(m.w).toBeLessThanOrEqual(m.content + 32);
      } else {
        expect(m.w).toBeLessThanOrEqual(40); // 印だけの左の欄では印1つ分
      }
    });
  }
});
