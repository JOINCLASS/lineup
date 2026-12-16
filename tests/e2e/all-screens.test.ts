// T9: LINEUP_DEMO=1 の本物の配線で、入力欄から開始→一覧→タスク画面→Merge を通し、全画面の健全性（横スクロール・console・使わないもの・構造の約束）を検査する。Chrome が無ければ skip
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { COMMON_RULES, CONTRACT, TASK_RULES, violations } from '../support/structure';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-all-token-0123456789';
const STEP = 120_000;
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);
const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
];

describe.skipIf(!browser)('e2e: 全画面の統合確認（LINEUP_DEMO）', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const open = async (p: string) => {
    await page.goto(`${server.url}${p.replace(/^\//, '')}`);
    // ホームは Agent の検出が終わると入力欄が出る。出てから検査する
    if (p === '/') await page.locator('.home-compose .composer').waitFor();
    // タスク画面は取得が終わって情報欄が出てから検査する（負荷が高いと 700ms では描き終わらず、構造の検査が 0 件で落ちていた）
    if (/^\/tasks\/(?!new\b)/.test(p)) await page.locator('.task-grid > .info').waitFor();
    await page.waitForTimeout(700);
  };
  const byState = (s: string) => demo.tasks[demo.tasks.findIndex((t) => demo.stateOf(t.id) === s)].id;
  const screens = () => [
    { path: '/', rules: [...COMMON_RULES, ...CONTRACT.Tasks] },
    ...(['attention', 'working', 'conflict', 'discarded'] as const).map((s) => ({ path: `/tasks/${byState(s)}`, rules: [...COMMON_RULES, ...TASK_RULES(s)] })),
    { path: '/stats', rules: COMMON_RULES },
    // Workspaces には見本が無く .page-head の帯を持たないので、骨格の項目だけを当てる
    { path: '/workspaces', rules: COMMON_RULES.filter((r) => !r.selector.includes('page-head')) },
    { path: '/settings/agents', rules: COMMON_RULES },
  ];

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-all-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    writeFileSync(
      join(demo.repo, 'workbench.config.json'),
      JSON.stringify({ agents: [{ id: 'fake-a', label: 'Fake A', command: 'sh', args: ['-c', 'printf "ready> "; read l'], idlePattern: 'ready> $' }] }),
    );
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: VIEWPORTS[0] });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/favicon/.test(m.location().url ?? '')) errors.push(`console: ${m.text()}`);
    });
    await page.goto(`${server.url}?token=${TOKEN}`);
    const call = (path: string, body?: unknown) =>
      fetch(`${server.url}api${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      }).then((r) => r.json());
    const trust = (await call('/config-trust')) as { required: boolean; approved: boolean; hash: string | null };
    if (trust.required && !trust.approved) await call('/config-trust', { hash: trust.hash });
    // 見本データだけで同時実行の上限（4）に達しているので、新しい行を作れるよう上げる
    await fetch(`${server.url}api/task-options`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ maxConcurrentTasks: 8 }),
    });
    await page.waitForTimeout(800);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  it('/tasks/new は / の入力欄へ移る', async () => {
    await open('/tasks/new');
    await page.getByLabel('Agent への指示').waitFor();
    expect(new URL(page.url()).pathname).toBe('/');
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('Agent への指示');
  }, STEP);

  it('全画面で 1440 と 1280 に横スクロールが無い', async () => {
    for (const vp of VIEWPORTS) {
      await page.setViewportSize(vp);
      for (const s of screens()) {
        await open(s.path);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(over, `${vp.width}x${vp.height} ${s.path}`).toBeLessThanOrEqual(0);
      }
    }
  }, STEP);

  it('全画面で使わないものが0件・構造の約束が全項目通る', async () => {
    await page.setViewportSize(VIEWPORTS[0]);
    for (const s of screens()) {
      await open(s.path);
      const found = await page.evaluate(() => {
        const bad: string[] = [];
        const emoji = /\p{Extended_Pictographic}/u;
        // Monaco（外部ライブラリ）の内部描画は数えない。自前のマークアップだけを対象にする
        for (const el of Array.from(document.body.querySelectorAll('*:not(.monaco-editor *):not(.monaco-editor)'))) {
          const cs = getComputedStyle(el);
          if (/gradient/.test(cs.backgroundImage)) bad.push(`gradient ${el.className}`);
          if (el.tagName === 'SELECT') bad.push('select');
          if (parseFloat(cs.animationDuration) > 0 && cs.animationName !== 'none') bad.push(`animation ${el.className}`);
          const own = Array.from(el.childNodes)
            .filter((n) => n.nodeType === 3 && n.textContent?.trim())
            .map((n) => n.textContent)
            .join('');
          if (own) {
            if (parseFloat(cs.fontSize) < 11) bad.push(`font ${cs.fontSize} ${el.className}`);
            if (emoji.test(own)) bad.push(`emoji ${own.trim()}`);
          }
        }
        return bad;
      });
      expect(found, s.path).toEqual([]);
      expect(violations(await page.content(), s.rules), s.path).toEqual([]);
    }
  }, STEP);

  it('全画面の表示テキストに「Codex ·」（CLI なし）が無く、Stats に「Codex CLI · gpt-5」が出る', async () => {
    await page.setViewportSize(VIEWPORTS[0]);
    for (const s of screens()) {
      await open(s.path);
      expect(await page.locator('body').innerText(), s.path).not.toMatch(/Codex ·/);
    }
    await open('/stats');
    expect(await page.locator('body').innerText()).toContain('Codex CLI · gpt-5');
  }, STEP);

  it('入力欄で ⌘↵ → 一覧に新しい行 → 要対応のタスクを Merge できる', async () => {
    await page.setViewportSize(VIEWPORTS[0]);
    await open('/');
    const input = page.getByLabel('Agent への指示');
    await input.waitFor();
    await page.locator('.composer-bar .opt[aria-haspopup="listbox"]').nth(1).click();
    await page.locator('.popover .combo', { hasText: 'Fake A' }).first().click();
    await input.fill('統合確認のタスクを作る。二文目');
    await page.keyboard.press('ControlOrMeta+Enter');
    await page.locator('.row', { hasText: '統合確認のタスクを作る' }).waitFor();
    expect(new URL(page.url()).pathname).toBe('/');
    await page.locator('.row', { hasText: '設定画面の保存ボタンが反応しない' }).first().click();
    await page.waitForURL(/\/tasks\/[^/]+$/);
    await page.locator('.band.attention').waitFor();
    await page.getByRole('button', { name: 'Merge' }).click();
    await page.waitForTimeout(1500);
    expect(await page.locator('body').innerText()).toMatch(/Merge|マージ/);
  }, STEP);

  it('全画面を通して console error と pageerror が 0 件', () => {
    expect(errors).toEqual([]);
  });
});
