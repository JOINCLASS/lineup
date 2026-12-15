// T5: 浮く入力欄の推奨・レイアウト・⌘K コマンドパレット
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { loadRecommendation } from '../src/web/recommendState';
import { paletteItems } from '../src/web/components/CommandPalette';
import type { TaskRow } from '../src/web/taskListState';
import { loadLineupDemo, type LineupDemo } from '../src/server/lineupDemo';
import { startServer, type Started } from '../src/server/start';
import { buildWeb } from './e2e/buildWeb';

const task = (o: Partial<TaskRow>): TaskRow => ({
  id: 't', title: 'x', prompt: 'p', kind: '機能追加', agentKind: 'claude', model: 'sonnet', baseBranch: 'main', workspaceId: 'w',
  status: 'active', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', state: 'working', ...o,
});
const src = (p: string) => readFileSync(p, 'utf8');

describe('推奨はホームと浮く入力欄で同じ', () => {
  const api = {
    statsModels: vi.fn(async () => [{ kind: 'テスト追加', agentKind: 'claude', model: 'opus', count: 5 }] as never),
    statsRecommend: vi.fn(async () => ({ recommendation: { agentKind: 'claude', model: 'opus', extra: 1 } })),
  };
  test('Stats 画面（QuickCompose）とホームは同じ関数で同じ推奨を得る', async () => {
    const a = await loadRecommendation(api, 'テスト追加');
    const b = await loadRecommendation(api, 'テスト追加');
    expect(a).toEqual(b);
    expect(a.rec).toEqual({ agentKind: 'claude', model: 'opus' });
    for (const f of ['QuickCompose', 'HomeScreen']) expect(src(`src/web/components/${f}.tsx`)).toContain('loadRecommendation(api, kind)');
  });
  test('承認後（approvalVersion の変化）に推奨を取り直す', () => {
    for (const f of ['QuickCompose', 'HomeScreen']) expect(src(`src/web/components/${f}.tsx`)).toMatch(/\[api, kind, approvalVersion\]/);
    expect(src('src/web/main.tsx')).toContain('<Stats api={api} approvalVersion={approvalVersion} />');
  });
  test('取得に失敗しても落ちず空になる', async () => {
    const fail = async () => { throw new Error('x'); };
    expect(await loadRecommendation({ statsModels: fail, statsRecommend: fail }, 'k')).toEqual({ stats: [], rec: null });
  });
});

describe('⌘K コマンドパレット', () => {
  const tasks = [
    task({ id: 'a', title: '進行中の作業' }),
    task({ id: 'b', title: 'CSV 出力を足す', status: 'completed', state: 'done' }),
    task({ id: 'c', title: 'CSV 取込を直す', status: 'discarded', state: 'stopped' }),
  ];
  test('「CSV」で完了・Discard 済みタスクが出る。空入力では出ない', () => {
    expect(paletteItems(tasks, 'CSV').filter((i) => i.group === 'タスク').map((i) => i.key)).toEqual(['b', 'c']);
    expect(paletteItems(tasks, '').filter((i) => i.group === 'タスク').map((i) => i.key)).toEqual(['a']);
  });
  test('Agents を開く・再検出・キーの一覧がある', () => {
    const ops = paletteItems([], '');
    expect(ops.find((i) => i.key === 'agents')?.href).toBe('/settings/agents');
    expect(ops.find((i) => i.key === 'rescan')?.action).toBe('rescan');
    expect(ops.find((i) => i.key === 'keys')?.action).toBe('keys');
  });
  test('main がコマンドを実行し、帯は「コマンド」', () => {
    const m = src('src/web/main.tsx');
    expect(m).toContain("it.action === 'rescan'");
    expect(m).toContain("it.action === 'keys'");
    expect(src('src/web/components/CommandPalette.tsx')).toContain('title="コマンド"');
  });
});

describe('レイアウトの CSS', () => {
  test('1100px 以下で Agent n / 上限を隠し、バーは折り返す', () => {
    const css = src('src/web/styles.css');
    expect(css).toMatch(/@media \(max-width: 1100px\)[^}]*agents-count[^}]*display: none/);
    expect(css).toMatch(/\.quick-compose \.composer-bar \{ flex-wrap: wrap; gap: var\(--space-2\)/);
  });
});

const TOKEN = 'e2e-quick-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: /?compose=1 のレイアウト', () => {
  let tmp: string; let demo: LineupDemo; let server: Started; let ctx: BrowserContext; let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR; const prevFlag = process.env.LINEUP_DEMO_AGENTS;
  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-quick-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir; process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(e.message));
  }, 300_000);
  afterAll(async () => {
    await ctx?.close().catch(() => undefined); await server?.close().catch(() => undefined); await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR; else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (prevFlag === undefined) delete process.env.LINEUP_DEMO_AGENTS; else process.env.LINEUP_DEMO_AGENTS = prevFlag;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  for (const width of [1440, 1024]) {
    test(`${width}px: 全要素が重ならず間隔 ≥ 8px`, async () => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${server.url}?compose=1&token=${TOKEN}`);
      await page.locator('.quick-compose .composer-bar').waitFor();
      const rects = await page.evaluate(() => {
        const els = [...document.querySelectorAll<HTMLElement>('.quick-compose .quick-head > *, .quick-compose .composer-bar > *:not(.spacer)')];
        return els.map((e) => ({ n: e.className || e.tagName, r: e.getBoundingClientRect() })).filter((x) => x.r.width > 0 && x.r.height > 0)
          .map((x) => ({ n: x.n, l: x.r.left, t: x.r.top, rt: x.r.right, b: x.r.bottom }));
      });
      for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j];
        const gx = Math.max(a.l - b.rt, b.l - a.rt), gy = Math.max(a.t - b.b, b.t - a.b);
        expect(Math.max(gx, gy), `${a.n} と ${b.n}`).toBeGreaterThanOrEqual(8);
      }
      expect(await page.locator('.quick-compose .agents-count').isVisible()).toBe(width > 1100);
      expect(errors).toEqual([]);
    }, 60_000);
  }
});
