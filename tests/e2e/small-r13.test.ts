// 第5版R R8: 左の欄の「要対応」・ファイル状態表記・Agent を起動ダイアログ・作業中の「Agent を停止」
// 見本（LINEUP_DEMO）を実サーバーで開き、DOM を読む。Chrome が無ければ skip
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';
import { settle, trackRequests } from './settle';

const TOKEN = 'e2e-small-r13-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: R8 の小さな残り', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;
  const headers = { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-small-r13-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    trackRequests(page);
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.locator('.sidebar').first().waitFor();
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (prevFlag === undefined) delete process.env.LINEUP_DEMO_AGENTS;
    else process.env.LINEUP_DEMO_AGENTS = prevFlag;
    if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  const api = async <T = any>(path: string): Promise<T> => {
    const res = await fetch(`${server.url}${path.replace(/^\//, '')}`, { headers });
    if (!res.ok) throw new Error(`GET ${path}: ${res.status}`);
    return (await res.json()) as T;
  };
  const taskWith = (state: string) => demo.tasks.find((t) => demo.stateOf(t.id) === state)!;

  it('左の欄の「要対応」に入力待ちが入らず、一覧の要対応・競合と件数が一致する', async () => {
    await page.goto(server.url);
    await page.locator('.side-group').first().waitFor();
    await page.locator('.group-head').first().waitFor();
    await settle(page);
    const side = await page.locator('.sidebar .side-group').evaluateAll((gs) => gs.map((g) => ({
      title: g.querySelector('.side-group-title span')?.textContent ?? '',
      count: Number(g.querySelector('.count-pill')?.textContent ?? '-1'),
      items: [...g.querySelectorAll('.side-task')].map((a) => a.getAttribute('title') ?? ''),
    })));
    const attn = side.find((g) => g.title === '要対応')!;
    expect(attn).toBeTruthy();
    expect(attn.items.length).toBe(attn.count);
    const waiting = demo.tasks.filter((t) => demo.stateOf(t.id) === 'waiting').map((t) => t.title);
    expect(waiting.length).toBeGreaterThan(0);
    for (const w of waiting) expect(attn.items).not.toContain(w);
    // 一覧（ホーム）の「要対応」＋「競合」の件数と同じ
    const home = await page.locator('.group-head .group-toggle').evaluateAll((bs) => bs.map((b) => ({ label: (b.textContent ?? '').replace(/\d+$/, '').trim(), n: Number(b.querySelector('.gcount')?.textContent ?? '0') })));
    const homeAttn = (home.find((g) => g.label === '要対応')?.n ?? 0) + (home.find((g) => g.label === '競合')?.n ?? 0);
    expect(attn.count).toBe(homeAttn);
    // 入力待ちは別の群に出る
    const wait = side.find((g) => g.title === '入力待ち')!;
    for (const w of waiting) expect(wait.items).toContain(w);
  });

  it('ファイル状態の表記（印 + 名前）がタスク画面と Workspace で一致する', async () => {
    const withWs = demo.tasks.filter((t) => (t.status === 'active' || t.status === 'conflict') && demo.workspaces[t.id]).slice(0, 4);
    expect(withWs.length).toBeGreaterThan(1);
    let compared = 0;
    const seen = new Set<string>();
    for (const t of withWs) {
      await page.goto(`${server.url}tasks/${t.id}`);
      await page.locator('.files').first().waitFor().catch(() => undefined);
      await settle(page);
      const onTask = await page.locator('.files li').evaluateAll((lis) => lis.map((li) => ({
        path: (li.querySelector('.path')?.textContent ?? '').replace(/\s+/g, ''),
        state: li.querySelector('[data-file-state]')?.getAttribute('data-file-state') ?? '',
      })));
      await page.goto(`${server.url}workspaces/${demo.workspaces[t.id].id}`);
      await page.locator('.ws-bar').waitFor();
      await page.locator('.chg-row').first().waitFor().catch(() => undefined);
      await settle(page);
      const onWs = await page.locator('.chg-row').evaluateAll((rs) => rs.map((r) => ({
        path: (r.querySelector('.change-name')?.getAttribute('title') ?? '').replace(/\s+/g, ''),
        state: r.querySelector('[data-file-state]')?.getAttribute('data-file-state') ?? '',
      })));
      for (const a of onTask) {
        seen.add(a.state);
        expect(a.state, `${t.title}: ${a.path}`).toMatch(/^[UMADR] (競合|変更|新規|削除|改名)$/);
        const b = onWs.find((w) => w.path === a.path);
        if (!b) continue;
        compared++;
        expect(b.state, `${t.title}: ${a.path}`).toBe(a.state);
      }
    }
    expect(compared).toBeGreaterThan(0);
    expect([...seen].every((s) => /^[UMADR] /.test(s))).toBe(true);
  });

  const openLaunch = async () => {
    const t = demo.tasks.find((x) => x.status === 'active' && demo.workspaces[x.id])!;
    await page.goto(`${server.url}workspaces/${demo.workspaces[t.id].id}`);
    await page.locator('.ws-bar').waitFor();
    await page.getByRole('button', { name: /Agent を起動/ }).click();
    await page.locator('[role="dialog"]').waitFor();
    return t;
  };

  it('起動ダイアログ: ↑↓←→ で Agent を選べ、モデルを選べ、起動先（Workspace 名とブランチ）が出る', async () => {
    const t = await openLaunch();
    const radios = page.locator('[role="dialog"] [role="radiogroup"][aria-label="Agent"] [role="radio"]');
    const checked = () => page.locator('[role="dialog"] [role="radio"][aria-checked="true"]').getAttribute('data-kind');
    // 選んでいる 1 つだけ tabindex=0
    expect(await radios.evaluateAll((rs) => rs.filter((r) => r.getAttribute('tabindex') === '0').length)).toBe(1);
    await page.locator('[role="dialog"] [role="radio"][aria-checked="true"]').focus();
    const first = await checked();
    await page.keyboard.press('ArrowDown');
    const second = await checked();
    expect(second).not.toBe(first);
    await page.keyboard.press('ArrowRight');
    const third = await checked();
    expect(third).not.toBe(second);
    await page.keyboard.press('ArrowLeft');
    expect(await checked()).toBe(second);
    await page.keyboard.press('ArrowUp');
    expect(await checked()).toBe(first);
    // モデルを選べる
    const select = page.getByRole('dialog').getByRole('combobox', { name: 'モデル' });
    await page.waitForFunction(() => document.querySelectorAll('[role="dialog"] [role="listbox"] [role="option"]').length > 1);
    const options = page.getByRole('dialog').locator('[role="listbox"] [role="option"]');
    const labels = await options.allTextContents();
    expect(labels.length).toBeGreaterThan(1);
    await select.click();
    await options.last().dispatchEvent('mousedown');
    expect(await select.innerText()).toContain(labels[labels.length - 1]);
    // 起動先
    const ws = (await api<Array<{ id: string; branch: string }>>('/api/workspaces')).find((w) => w.id === demo.workspaces[t.id].id)!;
    const target = await page.getByTestId('launch-target').innerText();
    expect(target).toContain(basename(demo.workspaces[t.id].path));
    expect(target).toContain(ws.branch);
    await page.keyboard.press('Escape');
  });

  it('作業中のタスクで「Agent を停止」が押せる', async () => {
    const t = taskWith('working');
    await page.goto(`${server.url}tasks/${t.id}`);
    await page.getByRole('button', { name: 'その他' }).waitFor();
    await settle(page);
    await page.getByRole('button', { name: 'その他' }).click();
    const item = page.getByRole('menuitem', { name: 'Agent を停止' });
    await item.waitFor();
    expect(await item.isEnabled()).toBe(true);
  });
});
