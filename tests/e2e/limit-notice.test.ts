// New task の入力欄の下の上限の知らせ: ホームと C キーの浮く入力欄で、同じ定額の Agent が直近5時間に上限に当たっていれば1行出す。Chrome が無ければ skip
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEMO_SUBSCRIPTION_AGENT, loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { claudeProjectDirName } from '../../src/server/tokenUsage';
import { limitNoticeFor } from '../../src/web/composeState';
import { buildWeb } from './buildWeb';
import { settle, trackRequests } from './settle';

const TOKEN = 'e2e-limitnotice-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);
const hhmm = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

describe('limitNoticeFor（純粋関数）', () => {
  const sub = { agentKind: 'claude', model: 'claude-max', billing: 'subscription' as const };
  const now = Date.parse('2026-12-20T10:00:00Z');
  const hit = { hitAt: '2026-12-20T09:00:00Z', resetsAt: '2026-12-20T11:00:00Z' };
  it('resetsAt 前なら resetsAt を返す', () => {
    expect(limitNoticeFor(sub, { claude: hit }, now)).toEqual({ resetsAt: hit.resetsAt });
  });
  it('resetsAt を過ぎたら出さない', () => {
    expect(limitNoticeFor(sub, { claude: hit }, Date.parse('2026-12-20T11:00:01Z'))).toBeNull();
  });
  it('当たっていない種別・API 課金では出さない', () => {
    expect(limitNoticeFor({ ...sub, agentKind: 'codex' }, { claude: hit }, now)).toBeNull();
    expect(limitNoticeFor({ ...sub, billing: 'api' }, { claude: hit }, now)).toBeNull();
    expect(limitNoticeFor(null, { claude: hit }, now)).toBeNull();
    expect(limitNoticeFor(sub, undefined, now)).toBeNull();
  });
});

describe('LINEUP_DEMO の見本', () => {
  it('定額 Agent・上限に当たった記録・当たっていない Agent を含む', () => {
    const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-ln-demo-')));
    try {
      const demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
      const isSub = (t: { agentKind: string; model: string }) => t.agentKind === DEMO_SUBSCRIPTION_AGENT.agentKind && t.model === DEMO_SUBSCRIPTION_AGENT.model;
      expect(demo.tasks.some(isSub)).toBe(true);
      expect(demo.limitHits.length).toBeGreaterThan(0);
      expect(demo.limitHits.every((h) => isSub(h))).toBe(true);
      expect(demo.tasks.some((t) => !isSub(t) && !demo.limitHits.some((h) => h.agentKind === t.agentKind && h.model === t.model))).toBe(true);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe.skipIf(!browser)('e2e: 上限の知らせ', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let resetsAt: string;
  const ctxs: BrowserContext[] = [];
  const prev = { cfg: process.env.WORKBENCH_CONFIG_DIR, agents: process.env.LINEUP_DEMO_AGENTS, home: process.env.HOME };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-limitnotice-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    // 一時 HOME に Claude の記録（直近の上限ヒット）を置く
    const home = join(tmp, 'home');
    const now = Date.now();
    resetsAt = new Date(now + 95 * 60_000).toISOString();
    const dir = join(home, '.claude', 'projects', claudeProjectDirName(realpathSync(demo.repo)));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 's1.jsonl'), `${JSON.stringify({ type: 'system', timestamp: new Date(now - 20 * 60_000).toISOString(), rate_limit_info: { status: 'rejected', resetsAt } })}\n`);
    process.env.HOME = home;
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
  }, 300_000);

  afterAll(async () => {
    for (const c of ctxs) await c.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    for (const [k, v] of [['WORKBENCH_CONFIG_DIR', prev.cfg], ['LINEUP_DEMO_AGENTS', prev.agents], ['HOME', prev.home]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  const open = async (width: number): Promise<Page> => {
    const ctx = await browser!.newContext({ viewport: { width, height: 900 } });
    ctxs.push(ctx);
    const page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    trackRequests(page);
    await page.goto(`${server.url}?token=${TOKEN}`);
    return page;
  };

  /** scope 内の Agent の箱から、ラベルに text を含む行を選ぶ */
  const pickAgent = async (page: Page, scope: ReturnType<Page['locator']>, text: string) => {
    await expect.poll(() => scope.locator('button.opt[aria-haspopup=listbox]', { hasText: /Claude|Codex|Gemini/ }).count(), { timeout: 30_000 }).toBeGreaterThan(0);
    await scope.locator('button.opt[aria-haspopup=listbox]', { hasText: /Claude|Codex|Gemini/ }).first().click();
    await page.getByRole('listbox', { name: /Agent/ }).locator('[role=option]', { hasText: text }).first().click();
    await settle(page);
  };

  const check = async (page: Page, scope: ReturnType<Page['locator']>) => {
    const notice = scope.locator('.limit-notice');
    await pickAgent(page, scope, DEMO_SUBSCRIPTION_AGENT.model); // 見本の定額の Claude（sonnet などは見本の単価があり API）
    await notice.waitFor({ state: 'visible', timeout: 30_000 });
    expect((await notice.innerText()).trim()).toBe(`この Agent は ${hhmm(resetsAt)} まで上限で止まっていました`);
    // 1 行に収まる（折り返さず、はみ出さない）
    const m = await notice.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { h: el.getBoundingClientRect().height, lh: parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5, over: el.scrollWidth > el.clientWidth + 1 };
    });
    expect(m.h).toBeLessThanOrEqual(m.lh * 1.5);
    expect(m.over).toBe(false);
    // 当たっていない Agent に切り替えると消える
    await pickAgent(page, scope, 'Codex CLI');
    await expect.poll(() => notice.count(), { timeout: 30_000 }).toBe(0);
  };

  for (const width of [1024, 1440]) {
    it(`${width}px: ホームの入力欄に知らせが出て、当たっていない Agent で消える`, async () => {
      const page = await open(width);
      await page.locator('.composer').first().waitFor();
      await check(page, page.locator('.home-compose, main').locator('.composer').first());
    });
    it(`${width}px: C キーの浮く入力欄にも同じ知らせが出る`, async () => {
      const page = await open(width);
      await page.locator('.sidebar').first().waitFor();
      await page.locator('body').click({ position: { x: 5, y: 5 } });
      await page.keyboard.press('c');
      const dlg = page.getByRole('dialog');
      await dlg.waitFor({ state: 'visible' });
      await dlg.locator('textarea').waitFor();
      await check(page, dlg);
    });
  }
});
