// 費用と billing が 4 画面（タスク画面・ホーム一覧・左下「今日」・Settings › Agents）で一致する
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { resolveBilling } from '../../src/shared/task';
import { buildWeb } from './buildWeb';
import { settle, trackRequests } from './settle';

const TOKEN = 'e2e-billeverywhere-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

type Money = { amount: number; currency: string } | null;
type TaskApi = { id: string; createdAt: string; billing?: string; cost?: Money; apiEquivalentCost?: Money };
type ModelApi = { agentKind: string; billing?: 'subscription' | 'api'; price?: unknown };

describe.skipIf(!browser)('e2e: billing と費用表示が 4 画面で一致する', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const api = (path: string) =>
    fetch(`${server.url}api${path}`, { headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1' } }).then((r) => r.json());
  const open = async (path: string): Promise<Page> => {
    const page = await browser!.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(20_000);
    trackRequests(page);
    await page.goto(`${server.url}${path}?token=${TOKEN}`);
    return page;
  };
  const fmt = (m: NonNullable<Money>) => m.amount.toFixed(2);

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-billeverywhere-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
  }, 300_000);

  afterAll(async () => {
    await browser?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  it('タスク画面: subscription は「≈$x（API 換算）」、API 課金は従来の $', async () => {
    const tasks = (await api('/tasks')) as TaskApi[];
    const sub = tasks.find((t) => t.billing === 'subscription' && t.apiEquivalentCost);
    expect(sub).toBeTruthy();
    // 見本は全モデルが定額なので、API 課金のタスクは詳細の応答を差し替えて作る
    const paidCost = { amount: 1.23, currency: 'USD' };
    const figure = async (id: string, asApi = false) => {
      const p = await browser!.newPage({ viewport: { width: 1440, height: 900 } });
      p.setDefaultTimeout(20_000);
      trackRequests(p);
      if (asApi) {
        await p.route(new RegExp(`/api/tasks/${id}$`), async (route) => {
          const res = await route.fetch();
          const body = (await res.json()) as Record<string, unknown>;
          await route.fulfill({ response: res, json: { ...body, billing: 'api', cost: paidCost, apiEquivalentCost: undefined } });
        });
      }
      await p.goto(`${server.url}tasks/${id}?token=${TOKEN}`);
      const fig = p.locator('.figure', { has: p.locator('.k', { hasText: /^費用$/ }) });
      await fig.locator('.v').waitFor();
      await settle(p);
      const text = (await fig.innerText()).replace(/\s+/g, '');
      await p.close();
      return text;
    };
    expect(await figure(sub!.id)).toContain(`≈$${fmt(sub!.apiEquivalentCost!)}API換算の参考額`);
    const t2 = await figure(sub!.id, true);
    expect(t2).toContain('$1.23');
    expect(t2).not.toContain('≈');
  }, 90_000);

  it('ホーム一覧と左下「今日」: subscription は ≈$（API 換算）で、合計は API 課金だけ', async () => {
    const page = await open('');
    await page.locator('a.row').first().waitFor();
    const more = page.getByRole('button', { name: /もっと見る/ });
    if (await more.count()) await more.click();
    await settle(page);
    const tasks = (await api('/tasks')) as TaskApi[];
    for (const t of tasks.filter((x) => x.billing === 'subscription' && x.apiEquivalentCost)) {
      const cell = page.locator(`a.row[data-id="${t.id}"] .cell.r.num`).last();
      if (!(await cell.count())) continue; // 一覧に出ていない古い完了タスク
      expect((await cell.locator('.cost-amount').innerText()).trim()).toBe(`≈$${fmt(t.apiEquivalentCost!)}`);
    }
    const today = (d: string) => new Date(d).toDateString() === new Date().toDateString();
    const mine = tasks.filter((t) => today(t.createdAt));
    const costSum = mine.reduce((n, t) => n + (t.cost?.amount ?? 0), 0);
    const title = (await page.locator('.side-foot .capacity').getAttribute('title')) ?? '';
    if (costSum > 0) expect(title).toContain(`今日 $${costSum.toFixed(2)}`);
    // subscription の API 換算は費用の合計に入らない
    const eq = mine.reduce((n, t) => n + (t.billing === 'subscription' && !t.cost ? t.apiEquivalentCost?.amount ?? 0 : 0), 0);
    if (eq > 0) expect(title).toContain(`≈$${eq.toFixed(2)}（API 換算）`);
    await page.close();
  }, 90_000);

  it('Settings › Agents: billing の表示が設定値（モデルごとの billing）と一致する', async () => {
    const opts = (await api('/task-options')) as { models: ModelApi[] };
    const page = await open('settings/agents');
    await page.locator('details.agent-item').first().waitFor();
    await settle(page);
    const kinds = [...new Set(opts.models.map((m) => m.agentKind))];
    expect(kinds.length).toBeGreaterThan(0);
    for (const kind of kinds) {
      const expected = [...new Set(opts.models.filter((m) => m.agentKind === kind).map((m) => resolveBilling(m)))].sort();
      const shown = await page.locator(`details#${kind} [data-billing]`).first().getAttribute('data-billing');
      expect((shown ?? '').split(',').sort()).toEqual(expected);
    }
    await page.close();
  }, 90_000);

  it('/api/tasks: 定額は作業中も apiEquivalentCost のみで cost を返さない（LINEUP_DEMO 含む）', async () => {
    const tasks = (await api('/tasks')) as (TaskApi & { status: string })[];
    const subs = tasks.filter((t) => t.billing === 'subscription');
    expect(subs.length).toBeGreaterThan(0);
    // 見本の作業中のタスクは見本の単価を持つ API のため、定額の作業中は実設定の別の試験（task-cost-billing）で見る
    for (const t of subs) {
      expect(t.cost ?? null, t.id).toBeNull();
      expect(t.apiEquivalentCost, t.id).toBeTruthy();
    }
  });

  it('左下の「今日」に定額が足されない', async () => {
    const page = await open('');
    await page.locator('a.row').first().waitFor();
    await settle(page);
    const tasks = (await api('/tasks')) as TaskApi[];
    const today = (d: string) => new Date(d).toDateString() === new Date().toDateString();
    const costSum = tasks.filter((t) => today(t.createdAt)).reduce((n, t) => n + (t.cost?.amount ?? 0), 0);
    const title = (await page.locator('.side-foot .capacity').getAttribute('title')) ?? '';
    const m = title.match(/今日 \$([0-9.]+)/);
    if (costSum > 0) expect(Number(m?.[1])).toBeCloseTo(costSum, 2);
    else expect(m).toBeNull();
    await page.close();
  }, 90_000);

  it('承認ダイアログに billing・plan・cacheRead が出る', async () => {
    const { trustChanges } = await import('../../src/web/settingsState');
    const content = JSON.stringify({ models: [{ agentKind: 'claude', model: 'opus', billing: 'subscription', plan: 'Max', price: { input: 15, output: 75, cacheRead: 1.5 } }] });
    const rows = trustChanges({ required: true, approved: false, hash: 'h', content, agents: [] } as never).flatMap((g) => g.rows).join('\n');
    expect(rows).toContain('定額');
    expect(rows).toContain('Max');
    expect(rows).toContain('キャッシュ読み 1.5');
  });

  it('Settings › Agents が「API」「定額」と表記する', async () => {
    const page = await open('settings/agents');
    await page.locator('details.agent-item').first().waitFor();
    await settle(page);
    const text = await page.locator('details.agent-item [data-billing]').first().innerText();
    expect(text).toMatch(/定額|API/);
    expect(text).not.toMatch(/subscription/);
    await page.close();
  }, 90_000);
});
