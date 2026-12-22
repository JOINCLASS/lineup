// T7: 承認待ちの帯の位置と大きさ・空と初回の画面・ログインコマンドのコピー・コントラスト・S1〜S4（実画面を測る）
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-approval-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

type Box = { x: number; y: number; width: number; height: number };

describe.skipIf(!browser)('e2e: 承認待ちの帯・空と初回・コントラスト', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  const open = async (path: string) => {
    const u = new URL(path, server.url);
    u.searchParams.set('token', TOKEN);
    await page.goto(u.toString());
    await page.locator('.main').waitFor({ state: 'visible' });
  };
  const bandBox = async (): Promise<Box> => {
    const band = page.locator('.main .band.approval').first();
    await band.waitFor({ state: 'visible' });
    return (await band.boundingBox())!;
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-approval-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    // 承認前の設定ファイルを置いて承認待ちを作る（一時リポジトリだけを変える）
    writeFileSync(join(demo.repo, 'workbench.config.json'), JSON.stringify({ verifyCommands: ['npm test'] }));
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    // index.html のインライン script の CSP 警告は main の時点からある（この指摘の範囲外）ので除く
    page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('Content Security Policy')) errors.push(`console: ${m.text()}`); });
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

  it('N3: 承認待ちの帯の位置と大きさが Home・Stats・Workspaces・Settings で一致する', async () => {
    const boxes: Record<string, Box> = {};
    for (const path of ['/', '/stats', '/workspaces', '/settings/general']) {
      await open(path);
      boxes[path] = await bandBox();
      // 帯は上の帯（page-head）の直下にある
      const head = (await page.locator('.main .page-head').first().boundingBox())!;
      expect(Math.abs(boxes[path].y - (head.y + head.height)), `${path} の帯は page-head の直後`).toBeLessThanOrEqual(1);
      expect(boxes[path].height, `${path} の帯の高さは 1 行`).toBeLessThanOrEqual(48);
    }
    const base = boxes['/'];
    for (const [path, b] of Object.entries(boxes)) {
      expect(b.x, path).toBeCloseTo(base.x, 0);
      expect(b.y, path).toBeCloseTo(base.y, 0);
      expect(b.width, path).toBeCloseTo(base.width, 0);
      expect(b.height, path).toBeCloseTo(base.height, 0);
    }
  });

  it('承認待ちの帯のボタンは primary で「内容を見て承認」', async () => {
    await open('/stats');
    const btn = page.locator('.main .band.approval button');
    expect(await btn.innerText()).toContain('内容を見て承認');
    expect(await btn.evaluate((el) => el.classList.contains('primary'))).toBe(true);
  });

  it('FR-10: 空のホームに列見出し・チップ・下の帯が無い', async () => {
    await page.route('**/api/tasks', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }) : r.continue()));
    try {
      await open('/');
      await page.getByText('まだタスクがありません').waitFor({ state: 'visible' });
      expect(await page.locator('.list-head').count()).toBe(0);
      expect(await page.locator('.page-head .chip').count()).toBe(0);
      expect(await page.locator('.list-foot').count()).toBe(0);
    } finally {
      await page.unroute('**/api/tasks');
    }
  });

  it('FR-10: 初回は Agent が 3 つで、ログインコマンドのコピーがクリップボードに入る', async () => {
    const det = (id: string, label: string) => ({ id, label, command: id, path: null, version: null, status: 'not-installed', statusLabel: '未導入', installCommand: `npm install -g ${id}-cli` });
    await page.route('**/api/agents/status*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ agents: [det('aider', 'Aider'), det('claude', 'Claude Code'), det('codex', 'Codex CLI'), det('gemini', 'Gemini CLI'), det('ollama', 'Ollama')], searched: [] }) }));
    try {
      await open('/');
      await page.locator('.first-run').waitFor({ state: 'visible' });
      expect(await page.locator('.first-run .setup-row').count()).toBe(3);
      await expect.poll(() => page.locator('.list-head, .list-foot, .page-head .chip').count()).toBe(0);
      await page.locator('.first-run .setup-row').nth(1).getByRole('button', { name: 'コマンドをコピー' }).click();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('npm install -g codex-cli');
    } finally {
      await page.unroute('**/api/agents/status*');
    }
  });

  it('FR-11: 無効のボタンの文字は 3:1 以上、本文の色は 4.5:1 以上（実画面の計算値）', async () => {
    await open('/');
    const lum = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: number[], b: number[]) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const pair = async (fg: string, bg: string) => page.evaluate(([f, g]) => {
      const root = getComputedStyle(document.documentElement);
      const parse = (name: string) => {
        const probe = document.createElement('span');
        probe.style.color = root.getPropertyValue(name);
        document.body.appendChild(probe);
        const m = getComputedStyle(probe).color.match(/[\d.]+/g)!.map(Number);
        probe.remove();
        return m.slice(0, 3);
      };
      return [parse(f), parse(g)];
    }, [fg, bg]);
    for (const [fg, bg, min] of [['--text-tertiary', '--bg-canvas', 4.5], ['--text-secondary', '--bg-elevated', 4.5], ['--text-disabled', '--bg-active', 3], ['--on-accent', '--accent', 4.5]] as const) {
      const [a, b] = await pair(fg, bg);
      expect(ratio(a, b), `${fg}/${bg}`).toBeGreaterThanOrEqual(min);
    }
    // 無効ボタンは opacity で薄めない
    const op = await page.evaluate(() => { const b = document.createElement('button'); b.className = 'btn'; b.disabled = true; document.body.appendChild(b); const o = getComputedStyle(b).opacity; b.remove(); return o; });
    expect(op).toBe('1');
  });

  it('N9: 行の題名とナビは 13px、N16: 狭い幅で左の欄に「競合」の札が出ない', async () => {
    await open('/');
    const title = await page.locator('.row .title .t').first().evaluate((el) => getComputedStyle(el).fontSize);
    expect(title).toBe('13px');
    expect(await page.locator('.sidebar .nav-item').first().evaluate((el) => getComputedStyle(el).fontSize)).toBe('13px');
    await page.setViewportSize({ width: 1024, height: 768 });
    await open('/');
    for (const t of await page.locator('.side-task .side-tag').all()) expect(await t.isVisible()).toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  it('N17: 下の帯の J と K は別の kbd、N21: 承認ダイアログの初めのフォーカスはキャンセル', async () => {
    await open('/');
    const kbds = await page.locator('.list-foot .keycaps').first().locator('kbd').allInnerTexts();
    expect(kbds).toEqual(['J', 'K']);
    await page.locator('.main .band.approval button').click();
    const dialog = page.getByRole('alertdialog');
    await dialog.waitFor({ state: 'visible' });
    expect(await page.evaluate(() => document.activeElement?.textContent ?? '')).toContain('キャンセル');
  });

  it('console error・pageerror は 0', () => {
    expect(errors).toEqual([]);
  });
});
