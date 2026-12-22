// 第5版T2 T6: Stats の一致・表示名・図のラベルと、? の列そろえ・小さな残り（r15 上位 8〜10）
// 画面を使う項目は見本データのサーバーで確かめる。Chrome が無ければその項目は skip
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { ConfigTrust } from '../../src/server/configTrust';
import { startServer, type Started } from '../../src/server/start';
import { ConfigTrustView } from '../../src/web/components/ConfigTrustDialog';
import { ConfirmDialog } from '../../src/web/components/ConfirmDialog';
import { GitPanel } from '../../src/web/components/GitPanel';
import { ChangesList } from '../../src/web/components/ChangesList';
import { buildWeb } from './buildWeb';
import { settle, trackRequests } from './settle';

const TOKEN = 'e2e-small-r15-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

type Money = { amount: number; currency: string } | null;
type Row = Record<string, unknown>;
type TaskApi = { id: string; status?: string; createdAt: string; billing?: string; cost?: Money; apiEquivalentCost?: Money };

describe.skipIf(!browser)('e2e: Stats と ? ダイアログ', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  const ctxs: BrowserContext[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const api = (path: string) => fetch(`${server.url}api${path}`, { headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1' } }).then((r) => r.json());

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-small-r15-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
  }, 300_000);

  afterAll(async () => {
    for (const c of ctxs) await c.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  const open = async (path: string, width: number, rewrite?: (rows: Row[]) => Row[], optionsKinds?: Array<{ id: string; label: string }>): Promise<Page> => {
    const ctx = await browser!.newContext({ viewport: { width, height: 900 } });
    ctxs.push(ctx);
    const page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    trackRequests(page);
    if (rewrite) {
      await page.route('**/api/stats/models*', async (route) => {
        const res = await route.fetch();
        await route.fulfill({ response: res, json: rewrite((await res.json()) as Row[]) });
      });
    }
    if (optionsKinds) {
      await page.route('**/api/task-options', async (route) => {
        if (route.request().method() !== 'GET') return route.continue();
        const res = await route.fetch();
        const o = (await res.json()) as { kinds?: unknown[] };
        await route.fulfill({ response: res, json: { ...o, kinds: [...(o.kinds ?? []), ...optionsKinds] } });
      });
    }
    await page.goto(`${server.url}${path}${path.includes('?') ? '&' : '?'}token=${TOKEN}`);
    return page;
  };
  const openStats = async (width: number, rewrite?: (rows: Row[]) => Row[], optionsKinds?: Array<{ id: string; label: string }>) => {
    const page = await open('stats?kind=all&range=all', width, rewrite, optionsKinds);
    await page.locator('.summary').waitFor();
    await page.waitForFunction(() => !document.body.innerText.includes('読み込み中'));
    await settle(page);
    await page.locator('svg.scatter').first().waitFor();
    return page;
  };
  const metricText = (page: Page, k: string) =>
    page.locator('.summary .metric').filter({ has: page.locator('.k', { hasText: new RegExp(`^${k}$`) }) }).locator('.v').innerText().then((s) => s.trim()).catch(() => null);

  it('Stats の費用の合計と API 換算の列が一覧（タスクの費用）と一致する', async () => {
    const page = await openStats(1440);
    const rows = (await api('/stats/models')) as Row[];
    const tasks = ((await api('/tasks')) as TaskApi[]).filter((t) => t.status === 'completed' || t.status === 'discarded');
    // 一覧の費用の列: API は cost、定額は ≈ API 換算。Stats が数える（行に載っている）件数の分だけ
    const apiSum = tasks.reduce((n, t) => n + (t.billing === 'subscription' || t.billing === 'unknown' ? 0 : t.cost?.amount ?? 0), 0);
    const eqSum = tasks.reduce((n, t) => n + (t.billing === 'subscription' ? t.apiEquivalentCost?.amount ?? 0 : 0), 0);
    const rowApi = rows.reduce((n, r) => n + (r.billing === 'api' ? ((r.totalCost as Money)?.amount ?? 0) : 0), 0);
    const rowEq = rows.reduce((n, r) => n + (r.billing === 'subscription' ? ((r.apiEquivalentCost as Money)?.amount ?? 0) : 0), 0);
    const shownApi = await metricText(page, '費用の合計');
    const shownEq = await metricText(page, 'API 換算の合計（参考）');
    if (rowApi > 0) expect(shownApi).toBe(`$${rowApi.toFixed(2)}`);
    if (rowEq > 0) expect(shownEq).toBe(`≈$${rowEq.toFixed(2)}`);
    // 一覧と Stats の合計は、同じタスクの集合なら同じ（一覧は Stats の集計より広い場合があるので、一覧 ≥ Stats は許さない: 差は 1 セント未満）
    expect(Math.abs(apiSum - rowApi)).toBeLessThan(0.005 + 1e-9);
    expect(Math.abs(eqSum - rowEq)).toBeLessThan(0.005 + 1e-9);
    // 表の API 換算の列の和も、API 換算の合計と同じ
    const cells = await page.locator('td.api-eq').allInnerTexts();
    const colSum = cells.reduce((n, s) => n + (Number(s.replace(/[^0-9.]/g, '')) || 0), 0);
    if (cells.length) expect(Math.abs(colSum - rowEq)).toBeLessThan(0.01 * Math.max(1, cells.length));
  }, 90_000);

  it('未知の種類の Stats で ID（fakex-agent）が出ず、表示名が出る', async () => {
    const page = await openStats(
      1440,
      (rows) => [...rows, { ...rows[0], agentKind: 'fakex-agent', model: 'fx-1', count: 5, billing: 'api' }],
      [{ id: 'fakex-agent', label: 'Fake X Agent' }],
    );
    const body = await page.locator('main, body').first().innerText();
    expect(body).toContain('Fake X Agent');
    expect(body).not.toContain('fakex-agent');
    const svgText = await page.locator('svg.scatter').first().evaluate((e) => e.textContent ?? '');
    expect(svgText).not.toContain('fakex-agent');
  }, 90_000);

  for (const width of [1024, 1440]) {
    it(`${width}px: 図のまとめ名が自分の点を含むすべての点の箱と交差しない`, async () => {
      const mk = (agentKind: string, model: string, count: number, cost: number, pass: number): Row => ({
        agentKind, model, count, billing: 'api', passRate: pass, completionRate: 1, verifiedCount: count, passCount: Math.round(count * pass),
        avgCost: { amount: cost, currency: 'USD' }, totalCost: { amount: cost * count, currency: 'USD' }, apiEquivalentCost: null, insufficient: false,
        weightedTokensPerPass: null, workMsPerPass: null, limitHits: 0, noChangeCount: 0,
      });
      const crowded = (tpl: Row[]): Row[] => [
        mk('gemini', 'gemini-2.5-pro', 3, 0.5, 0.9), mk('gemini', 'gemini-2.5-pro-b', 3, 0.5, 0.9), mk('claude', 'haiku', 9, 0.5, 0.9),
        mk('codex', 'gpt-5', 2, 0.5, 0.9), mk('claude', 'claude-sonnet-4-5', 4, 0.2, 0.8), mk('codex', 'gpt-5-mini', 4, 0.2, 0.8),
        mk('claude', 'claude-opus-4-1', 4, 0.9, 0.95),
      ].map((r) => ({ ...(tpl[0] ?? {}), ...r }));
      for (const rewrite of [undefined, crowded]) {
        const page = await openStats(width, rewrite);
        const r = await page.evaluate(() => {
          const svg = document.querySelector('svg.scatter')!;
          const texts = [...svg.querySelectorAll('text')].filter((t) => t.closest('g')?.querySelector('circle')).map((t) => ({ r: t.getBoundingClientRect(), s: t.textContent ?? '' }));
          const circles = [...svg.querySelectorAll('circle')].map((c) => c.getBoundingClientRect());
          const hit = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
          const out: string[] = [];
          for (const t of texts) for (const c of circles) if (hit(t.r, c)) out.push(`text×circle: ${t.s} t=${[t.r.left, t.r.right, t.r.top, t.r.bottom].map(Math.round)} c=${[c.left, c.right, c.top, c.bottom].map(Math.round)}`);
          return { out, n: texts.length };
        });
        expect(r.n).toBeGreaterThan(1);
        expect(r.out).toEqual([]);
      }
    }, 120_000);
  }

  it('? ダイアログの説明の列の開始位置がそろう', async () => {
    const wsId = ((await api('/workspaces')) as Array<{ id: string }>)[0].id;
    const page = await open(`workspaces/${wsId}`, 1440);
    await page.locator('.git-panel').waitFor();
    await settle(page);
    await page.keyboard.press('?');
    await page.locator('.shortcut-help').waitFor();
    const xs = await page.locator('.shortcut-help tr').evaluateAll((trs) => trs.map((tr) => Math.round(tr.querySelectorAll('td')[1]?.getBoundingClientRect().left ?? -1)));
    expect(xs.length).toBeGreaterThan(2);
    expect(new Set(xs).size).toBe(1);
  }, 60_000);
});

describe('小さな残り（r15 上位 10）', () => {
  it('「Commit できません」のダイアログはボタンが 1 つ', () => {
    const h = renderToStaticMarkup(createElement(ConfirmDialog, { title: 'Commit できません', message: '競合マーカーが残っています。', confirmLabel: '戻る', single: true, onResult: () => {} }));
    expect((h.match(/<button/g) ?? []).length).toBe(1);
    expect(h).toContain('戻る');
    expect(h).not.toContain('キャンセル');
  });

  it('初回承認の見出しは「設定を承認しますか」、2 回目以降は変更の承認', () => {
    const base = { required: true, approved: false, hash: 'h', content: '{}', agents: [{ id: 'a', command: 'sh', args: [] }], previousContent: null };
    const first = renderToStaticMarkup(createElement(ConfigTrustView, { status: base, onApprove: () => {}, onReject: () => {} }));
    expect(first).toContain('設定を承認しますか');
    expect(first).not.toContain('設定ファイルの変更を承認しますか');
    const again = renderToStaticMarkup(createElement(ConfigTrustView, { status: { ...base, previousContent: '{"agents":[]}' }, onApprove: () => {}, onReject: () => {} }));
    expect(again).toContain('設定ファイルの変更を承認しますか');
  });

  it('変更の欄の数で、Stage 済みと未 Stage の両方にある同じファイルを 2 回数えない', () => {
    const changes = [
      { path: 'a.ts', status: 'M', staged: true },
      { path: 'a.ts', status: 'M', staged: false },
      { path: 'b.ts', status: 'M', staged: false },
    ];
    const noop = () => {};
    const panel = renderToStaticMarkup(createElement(GitPanel, { changes, message: '', mergeMode: 'ff', conflicts: [], caps: { remote: false, gh: false }, onToggle: noop, onMessage: noop, onCommit: noop, onMergeMode: noop, onMerge: noop, onPush: noop, onPr: noop }));
    expect(panel).toMatch(/count-pill">2</);
    const list = renderToStaticMarkup(createElement(ChangesList, { changes, selected: null, onSelect: noop }));
    expect(list).toContain('変更 2');
  });

  it('壊れた設定の読めない位置（行・文字）がサーバーの状態に載り、画面に出る', () => {
    const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-r15-broken-')));
    try {
      const repo = join(base, 'repo');
      mkdirSync(repo);
      execFileSync('git', ['init', '-b', 'main'], { cwd: repo, stdio: 'ignore' });
      writeFileSync(join(repo, 'workbench.config.json'), '{\n  "agents": [\n    { "id": "a" "command": "sh" }\n  ]\n}\n');
      const s = new ConfigTrust(repo, join(base, 'user')).status();
      expect(s.unreadable).toBe(true);
      expect(s.unreadableAt).toEqual({ line: 3, column: 17 });
      const h = renderToStaticMarkup(createElement(ConfigTrustView, { status: s as never, onApprove: () => {}, onReject: () => {} }));
      expect(h).toContain('3 行目');
      expect(h).toContain('17 文字目');
    } finally {
      rmSync(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  });
});
