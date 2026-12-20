// T8: 全画面の素の HTML 検査（computed style）・禁止語・console error・横スクロールを 4 幅で確認し、見本データの一気通貫を通す。Chrome が無ければ skip
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-raw-token-0123456789';
const STEP = 180_000;
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);
const WIDTHS = [1024, 1280, 1440, 1920];

describe.skipIf(!browser)('e2e: 全画面の素の HTML 検査と統合確認', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const headers = { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' };
  const api = (p: string) => fetch(`${server.url}api${p}`, { headers }).then((r) => r.json());
  const idOf = (s: string) => demo.tasks.find((t) => demo.stateOf(t.id) === s)!.id;
  const open = async (p: string) => {
    await page.goto(`${server.url}${p.replace(/^\//, '')}`);
    if (p === '/') await page.locator('.home-compose .composer').waitFor();
    await page.waitForTimeout(700);
  };
  let wsPath = '';
  const screens = () =>
    [
      '/',
      ...(['attention', 'working', 'waiting', 'done', 'conflict', 'discarded'] as const).filter((s) => demo.tasks.some((t) => demo.stateOf(t.id) === s)).map((s) => `/tasks/${idOf(s)}`),
      '/stats',
      '/workspaces',
      wsPath,
      '/settings/general',
      '/settings/agents',
      '/settings/tasks',
      '/settings/config-files',
      '/settings/keys',
    ].filter(Boolean);

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-raw-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/favicon/.test(m.location().url ?? '')) errors.push(`console: ${m.text()}`);
    });
    await page.goto(`${server.url}?token=${TOKEN}`);
    const st = (await api('/config-trust')) as { required: boolean; approved: boolean; hash: string | null };
    if (st.required && !st.approved) await fetch(`${server.url}api/config-trust`, { method: 'POST', headers, body: JSON.stringify({ hash: st.hash }) });
    await page.goto(`${server.url}workspaces`);
    await page.waitForTimeout(1000);
    wsPath = (await page.locator('a[href^="/workspaces/"]').first().getAttribute('href').catch(() => null)) ?? '';
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  it('4 幅すべての全画面で素の HTML・禁止語・横スクロールが 0 件', async () => {
    expect(wsPath).toMatch(/^\/workspaces\//);
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 900 });
      for (const p of screens()) {
        await open(p);
        const found = await page.evaluate(() => {
          const bad: string[] = [];
          const visible = (el: Element) => {
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
          };
          const cls = (el: Element) => (el.getAttribute('class') ?? '').trim();
          const label = (el: Element) => `${el.tagName.toLowerCase()}.${cls(el)}`;
          for (const el of Array.from(document.body.querySelectorAll('*:not(.monaco-editor *):not(.monaco-editor):not(.xterm *)'))) {
            if (!visible(el)) continue;
            const cs = getComputedStyle(el);
            if (el.tagName === 'BUTTON' && !cls(el)) bad.push(`button without class: ${el.textContent?.trim()}`);
            if (el.tagName === 'BUTTON' && cs.backgroundColor === 'rgb(239, 239, 239)') bad.push(`default button bg ${label(el)}`);
            if (cs.listStyleType === 'disc' && cs.display === 'list-item') bad.push(`disc ${label(el)}`);
            if (el.tagName === 'INPUT') {
              const t = (el as HTMLInputElement).type;
              if ((t === 'number' || t === 'checkbox') && !cls(el)) bad.push(`raw input ${t}`);
            }
            if (el.tagName === 'H1' && cs.marginTop === '21.44px') bad.push(`default h1 margin ${label(el)}`);
            if (el.tagName === 'H2' && cs.marginTop === '19.92px') bad.push(`default h2 margin ${label(el)}`);
          }
          const text = document.body.innerText;
          if (text.includes('端末')) bad.push('forbidden 端末');
          if (/\bfiles\b/.test(text)) bad.push('forbidden files');
          const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
          if (over > 0) bad.push(`hscroll ${over}`);
          return bad;
        });
        expect(found, `${w} ${p}`).toEqual([]);
      }
    }
    expect(errors).toEqual([]);
  }, 900_000);

  it('要対応タスクで Diff と Terminal が開ける', async () => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(`/tasks/${idOf('attention')}`);
    await page.locator('.files li').first().waitFor();
    await page.locator('.files li .path').first().click();
    await page.waitForTimeout(800);
    expect((await page.locator('.diff-pane').innerText()).length).toBeGreaterThan(20);
    expect(await page.locator('body').innerText()).toContain('Claude Code');
  }, STEP);

  it('Stats の各種類で「費用と合格率」の図が出る', async () => {
    await open('/stats');
    for (const k of ['不具合修正', '機能追加', 'リファクタ']) await page.locator('.kind-cell', { hasText: k }).first().waitFor();
    expect(await page.locator('svg.scatter').count()).toBeGreaterThan(0);
    // 見本の設定は全行が定額なので、図の見出しは「トークンと合格率」になる
    expect(await page.locator('body').innerText()).toMatch(/(費用|トークン)と合格率/);
  }, STEP);

  it('ホームの完了 n ＋ Discard ＝ Stats の件数', async () => {
    const done = demo.tasks.filter((t) => demo.stateOf(t.id) === 'done').length;
    const discarded = demo.tasks.filter((t) => demo.stateOf(t.id) === 'discarded').length;
    expect(done + discarded).toBeGreaterThanOrEqual(30);
    const rows = (await api('/stats/models')) as Array<{ count: number }>;
    expect(rows.reduce((a, r) => a + r.count, 0)).toBe(done + discarded);
  }, STEP);
});
