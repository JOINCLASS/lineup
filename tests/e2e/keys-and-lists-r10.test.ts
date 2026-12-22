// 第5版U U7: キー表・一覧・Stats・言葉（r10 N147・N151・N105・N80・N148・N113・N115・N110・N126・N139）
import { mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { prettyAgentName } from '../../src/shared/agentNames';
import { buildWeb } from './buildWeb';
import { settle } from './settle';

const TOKEN = 'e2e-keys-lists-r10-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(p) ? [p] : [];
  });

describe('言葉の統一（ソース）', () => {
  const src = walk('src/web').map((p) => [p, readFileSync(p, 'utf8')] as const);
  it('「Stage を外す」に統一し、Unstage を画面に出さない', () => {
    const all = src.map(([, s]) => s).join('\n');
    expect(all).toContain('Stage を外す');
    expect(all).not.toMatch(/'Unstage'|>Unstage</);
  });
  it('Fast-forward／Merge commit の訳を「早送り」「マージコミット」の 1 つに統一する', () => {
    const ui = src.filter(([p]) => p.includes('components')).map(([, s]) => s).join('\n');
    expect(ui).toContain('早送り');
    expect(ui).toContain('マージコミット');
    expect(ui).not.toMatch(/Fast-forward|Merge commit|ファストフォワード|早送りマージ/i);
  });
  it('未知の種類は ID でなく表示名にする', () => {
    expect(prettyAgentName('mystery-bot')).toBe('Mystery Bot');
    expect(prettyAgentName('claude')).toBe('Claude Code');
  });
});

describe.skipIf(!browser)('e2e: キー表・Workspaces 一覧・Stats・ホーム', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevAgents = process.env.LINEUP_DEMO_AGENTS;
  const open = async (path: string) => {
    await page.goto(`${server.url}${path}`);
    await settle(page);
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-keys-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    await page.goto(`${server.url}?token=${TOKEN}`);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (prevAgents === undefined) delete process.env.LINEUP_DEMO_AGENTS;
    else process.env.LINEUP_DEMO_AGENTS = prevAgents;
    if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  it('Kbd が 1 キー 1 箱で、? のキー列が内容幅', async () => {
    await open('');
    await page.keyboard.press('?');
    await page.locator('.shortcut-help').waitFor();
    const texts = await page.locator('.shortcut-help kbd').allInnerTexts();
    expect(texts.length).toBeGreaterThan(8);
    for (const t of texts) expect(t.trim()).toMatch(/^(.|Esc)$/u);
    const w = await page.locator('.shortcut-help tbody tr').first().locator('td').first().evaluate((el) => el.getBoundingClientRect().width);
    expect(w).toBeLessThan(120);
    // 説明の列は折り返さない（N151）
    const row = page.locator('.shortcut-help tr', { hasText: 'ショートカット一覧' }).first();
    expect(await row.locator('td').nth(1).evaluate((el) => el.getBoundingClientRect().height)).toBeLessThan(40);
  });

  it('Settings › キーが ? と同じ表部品で、G T／G S／G W・⌘↵・F2・⌘\\ を含む', async () => {
    await open('settings/keys');
    const table = page.locator('table.key-table');
    await table.first().waitFor();
    const rows = await table.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('kbd')].map((k) => k.textContent).join(' ')));
    for (const want of ['G T', 'G S', 'G W', '⌘ ↵', 'F2', '⌘ \\']) expect(rows, want).toContain(want);
    await page.keyboard.press('?');
    await page.locator('.shortcut-help table.key-table').first().waitFor();
  });

  it('Workspaces 一覧で行全体クリック・J/K 移動・↵ で開く', async () => {
    await open('workspaces');
    const rows = page.locator('.ws-table tbody tr');
    await rows.first().waitFor();
    expect(await rows.count()).toBeGreaterThan(2);
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('j');
    await page.locator('.ws-table tbody tr.selected').waitFor();
    expect(await rows.nth(0).getAttribute('class')).toContain('selected');
    await page.keyboard.press('j');
    expect(await rows.nth(1).getAttribute('class')).toContain('selected');
    await page.keyboard.press('k');
    expect(await rows.nth(0).getAttribute('class')).toContain('selected');
    await page.keyboard.press('j');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/(workspaces|tasks)\/.+/);
    await open('workspaces');
    // 名前の文字以外（状態の列）を押しても開く
    await rows.nth(1).locator('td').nth(2).click();
    await page.waitForURL(/\/(workspaces|tasks)\/.+/);
  });

  it('Stats の 2 つの表の指標が同じ関数から出て値が一致する', async () => {
    await open('stats');
    await page.locator('.rec-table').waitFor();
    // 種類を 1 つ選んで比べる（「すべて」の組み合わせの表は種類をまたいで平均するため）
    const kinds = await page.locator('.rec-table td.kind-cell').allInnerTexts();
    const nonEmpty: string[] = [];
    for (const k of kinds) {
      await open(`stats?kind=${encodeURIComponent(k)}&range=all`);
      await page.locator('.rec-table').waitFor();
      const t = await page.locator('.rec-table tr.rec td').allInnerTexts();
      if (t.length >= 5 && t.slice(-3).some((c) => c !== '—')) { nonEmpty.push(k); break; }
    }
    expect(nonEmpty.length).toBeGreaterThan(0);
    const rec = await page.locator('.rec-table tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent ?? '')));
    const all = await page.locator('table.table-compact tbody tr, table.table:not(.rec-table) tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent ?? '')));
    // 推奨の行に出た「トークン/合格」は、すぐ下の表の同じ Agent · モデルの行にも同じ値で出る
    let checked = 0;
    const norm = (s: string) => s.replace(/[\s·]/g, '');
    for (const r of rec.filter((_, i) => i === rec.findIndex((x) => x[0] === nonEmpty[0]))) {
      if (r.length < 5) continue;
      const hit = all.find((a) => norm(a[0] ?? '').startsWith(norm(r[1])));
      if (!hit) continue;
      // 推奨の行の末尾 3 つ（トークン/合格・作業時間/合格・上限停止）と、組み合わせの表の同じ 3 列
      expect(hit.slice(6, 9)).toEqual(r.slice(-3));
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
    // API の組み合わせでも指標が「—」だけにならない
    const cells = all.flatMap((a) => a.slice(6, 9));
    expect(cells.some((c) => c !== '—' && c !== '')).toBe(true);
  });

  it('Stats の図の左余白が詰まっている', async () => {
    await open('stats');
    const svg = page.locator('.chart svg').first();
    await svg.waitFor();
    const box = await svg.evaluate((el) => {
      const s = el.getBoundingClientRect();
      const first = [...el.querySelectorAll('text.axis')].map((t) => t.getBoundingClientRect().left).sort((a, b) => a - b)[0];
      return { left: s.left, first };
    });
    expect(box.first - box.left).toBeLessThan(40);
  });

  it('Settings › タスクに鍵名が出ず、検証コマンドの行になる', async () => {
    await open('settings/tasks');
    await page.locator('.set-row').first().waitFor();
    const body = await page.locator('.settings-body').innerText();
    expect(body).not.toContain('taskKinds');
    expect(body).not.toContain('workbench.config.json');
    expect(body).toContain('検証コマンド');
  });

  it('1024px のホームで Agent 名が残りモデルが省かれ、下の帯に ⌘J が無い', async () => {
    await page.setViewportSize({ width: 1024, height: 700 });
    await open('');
    const row = page.locator('.row .cell.agent').first();
    await row.waitFor();
    expect(await row.locator('b').isVisible()).toBe(true);
    expect(await row.locator('.agent-model').isVisible()).toBe(false);
    const foot = await page.locator('.list-foot').innerText();
    expect(foot).not.toContain('⌘J');
    expect(foot).not.toContain('Terminal');
    await page.setViewportSize({ width: 1440, height: 900 });
  });
});
