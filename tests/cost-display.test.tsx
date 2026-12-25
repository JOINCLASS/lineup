// T2: 費用表示部品（既定単価・単価不明・定額プラン）。4 箇所が同じ部品から出る
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, describe, expect, test } from 'vitest';
import { resolveModelPrice } from '../src/shared/defaultPricing';
import { tokenCost } from '../src/server/tokenUsage';
import { CostDisplay, DEFAULT_PRICE_TITLE, type CostDisplayProps } from '../src/web/components/CostDisplay';
import { HomeView } from '../src/web/components/Home';
import { Sidebar } from '../src/web/components/Sidebar';
import { StatsView } from '../src/web/components/StatsView';
import { TaskViewView } from '../src/web/components/TaskView';
import type { TaskRow } from '../src/web/taskListState';

const html = (p: CostDisplayProps) => renderToStaticMarkup(createElement(CostDisplay, p));
const root = join(__dirname, '..');
const src = (p: string) => readFileSync(join(root, p), 'utf8');

describe('費用表示: 由来ごとの出し分け', () => {
  test('config が無い状態で既定単価の費用が数字で出て、既定の title が付く', () => {
    // 設定なしの解決 → 既定。その費用を表示部品に渡す
    const r = resolveModelPrice({ agentKind: 'claude', model: 'sonnet' }, undefined);
    expect(r.source).toBe('default');
    const amount = tokenCost({ input: 1_000_000, output: 100_000 } as never, r.price!);
    const h = html({ cost: { amount, currency: 'USD' }, source: r.source, billing: 'api' });
    expect(h).toContain('$4.50');
    expect(h).toContain(`title="${DEFAULT_PRICE_TITLE}"`);
    expect(DEFAULT_PRICE_TITLE).toBe('既定の単価（Settings で変えられます）');
  });

  test('設定に単価があるときは設定の値が出て、既定の title は付かない', () => {
    const r = resolveModelPrice({ agentKind: 'claude', model: 'sonnet' }, { price: { input: 10, output: 10, currency: 'USD' } });
    expect(r.source).toBe('config');
    const h = html({ cost: { amount: 11, currency: 'USD' }, source: r.source, billing: 'api' });
    expect(h).toContain('$11.00');
    expect(h).not.toContain('既定の単価');
  });

  test('単価不明のモデルは「—」と注記と Settings への入口が出る', () => {
    const h = html({ billing: 'unknown', source: 'unknown' });
    expect(h).toContain('—');
    expect(h).toContain('単価が未設定');
    expect(h).toMatch(/<a class="cost-link" href="\/settings\/agents">/);
  });

  test('定額プランでは「API 換算の参考額」とトークン数が出る', () => {
    const h = html({ billing: 'subscription', source: 'api-reference', apiEquivalent: { amount: 2.5, currency: 'USD' }, tokens: { input: 12_000, output: 3_000 } });
    expect(h).toContain('API 換算の参考額');
    expect(h).toContain('≈$2.50');
    expect(h).toContain('入力 12k');
    expect(h).toContain('出力 3k');
  });

  test('単価不明でも、取れているトークン数は注記に添える', () => {
    expect(html({ billing: 'unknown', tokens: { input: 5, output: 7 } })).toContain('入力 5 · 出力 7');
  });
});

describe('費用表示: 4 箇所が同じ部品から出る', () => {
  const task = (o: Partial<TaskRow> = {}): TaskRow => ({
    id: 't1', title: 'x', prompt: 'p', kind: '不具合修正', agentKind: 'claude', model: 'mystery', baseBranch: 'main',
    workspaceId: 'w1', status: 'completed', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), state: 'done',
    billing: 'unknown', cost: null, costSource: 'unknown', ...o,
  } as TaskRow);
  const t = task();
  const view = renderToStaticMarkup(createElement(TaskViewView, {
    task: t, changes: [], selected: null, busy: false, error: '', terminal: null, viewer: null, now: Date.now(),
    onSelect: () => {}, onVerify: () => {}, onComplete: () => {}, onAbort: () => {},
    onRename: () => {}, onFixByAgent: () => {}, onFocusTerminal: () => {},
  } as never));
  const home = renderToStaticMarkup(createElement(HomeView, { tasks: [t], now: Date.now(), agentLabel: (k: string) => k, composer: null } as never));
  const side = renderToStaticMarkup(createElement(Sidebar, { tasks: [t] }));
  const stats = renderToStaticMarkup(createElement(StatsView, {
    rows: [{ kind: '不具合修正', agentKind: 'claude', model: 'mystery', count: 1, completionRate: 1, passRate: null, avgDurationMs: null, avgExtraPrompts: 0, avgCost: null, billing: 'unknown', costSource: 'unknown', insufficient: false } as never],
    kinds: ['不具合修正'], kind: '', onKind: () => {},
  }));

  test.each([['タスク画面', view], ['Home', home], ['下の帯', side], ['Stats', stats]])('%s: 単価不明が同じ表示で出る', (_n, h) => {
    expect(h).toContain('class="cost');
    expect(h).toContain('単価が未設定');
    expect(h).toContain('Settings で設定');
  });

  test.each(['TaskView', 'Home', 'Sidebar', 'StatsView'])('%s.tsx は CostDisplay を使い、費用の「—（単価が未設定）」を自前で組まない', (n) => {
    const s = src(`src/web/components/${n}.tsx`);
    expect(s).toContain('<CostDisplay');
    expect(s).not.toContain('単価が未設定');
  });
});

describe('費用表示: 注記の大きさ（実ブラウザの computed style）', async () => {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);
  afterAll(async () => { await browser?.close().catch(() => undefined); });
  const t = browser ? test : test.skip;
  const css = readFileSync(join(root, 'src/web/styles.css'), 'utf8');
  for (const theme of ['light', 'dark']) {
    t(`${theme}: 注記と入口の font-size が数字より小さい（タスク画面の枠の中でも）`, async () => {
      const page = await browser!.newPage();
      const markup = html({ billing: 'unknown', source: 'unknown' });
      await page.setContent(`<!doctype html><html data-theme="${theme}"><body><div class="figure"><div class="v">${markup}</div></div></body></html>`);
      await page.addStyleTag({ content: css });
      const r = await page.evaluate(() => {
        const px = (sel: string) => parseFloat(getComputedStyle(document.querySelector(sel)!).fontSize);
        return { amount: px('.cost-amount'), note: px('.cost-note'), link: px('.cost-link') };
      });
      await page.close();
      expect(r.note).toBeLessThan(r.amount);
      expect(r.link).toBeLessThan(r.amount);
    });
  }
});
