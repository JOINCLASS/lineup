// 第5版K T8: 主要な流れを本物の配線（サーバー・git・ブラウザ・MCP）で一気通貫に通す統合 e2e。Chrome が無ければ skip
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMcp } from '../../src/mcp/server';
import { aggregateStats } from '../../src/server/statsAggregate';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { summarizeStats } from '../../src/shared/stats';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-t8-token-0123456789';
const STEP = 120_000;
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);
const WIDTHS = [1024, 1440];

describe.skipIf(!browser)('e2e: T8 統合確認（第5版K）', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const base = () => server.url.replace(/\/$/, '');
  const api = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${server.url}api${path}`, {
      method,
      headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, json: (await r.json().catch(() => null)) as any };
  };
  const byState = (s: string) => demo.tasks[demo.tasks.findIndex((t) => demo.stateOf(t.id) === s)];
  const open = async (path: string, w = 1440) => {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(`${base()}${path}`);
    await page.locator('.sidebar').first().waitFor({ state: 'visible' });
    await page.waitForTimeout(250);
  };
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-t8-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    writeFileSync(
      join(demo.repo, 'workbench.config.json'),
      JSON.stringify({
        agents: [
          { id: 'fake-done', label: 'Fake Done', command: 'sh', args: ['-c', 'exit 0'] },
          { id: 'fake-fail', label: 'Fake Fail', command: 'sh', args: ['-c', 'echo t8-last-line; exit 3'] },
        ],
        verifyCommands: ['true', 'echo changed > t8-during.txt'],
        allowCustomModel: true,
      }),
    );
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
    const trust = (await api('GET', '/config-trust')).json as { required: boolean; approved: boolean; hash: string | null };
    if (trust.required && !trust.approved) await api('POST', '/config-trust', { hash: trust.hash });
    await api('PUT', '/task-options', { maxConcurrentTasks: 8 });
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

  it('競合タスク → Workspace で直す → ファイルが開く → Merge が状態に応じて拒否/許可される', async () => {
    const conflict = byState('conflict');
    await open(`/tasks/${conflict.id}`);
    await page.getByRole('button', { name: 'Workspace で直す' }).click();
    await page.waitForURL(/\/workspaces\//);
    const u = new URL(page.url());
    expect(u.pathname).toBe(`/workspaces/${encodeURIComponent(conflict.workspaceId)}`);
    expect(u.searchParams.get('file')).toBeTruthy();
    await page.locator('.monaco-editor, .monaco-diff-editor').first().waitFor();
    expect(await page.locator('body').innerText()).not.toContain('見つかりません');
    // Workspace の Commit ボタンは 1024/1440 で窓に収まる
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(300);
      const commit = page.getByRole('button', { name: 'Commit', exact: true });
      if ((await commit.count()) > 0) expect(await commit.first().evaluate((el) => el.getBoundingClientRect().right), `Commit ${w}`).toBeLessThanOrEqual(w);
      expect(await overflow()).toBeLessThanOrEqual(0);
    }
    // 要対応は API も画面も Merge を拒否する
    const attention = byState('attention');
    const denied = await api('POST', `/tasks/${attention.id}/complete`, { acknowledgeUnverified: true });
    expect(denied.status).toBe(409);
    await open(`/tasks/${attention.id}`);
    const merge = page.getByRole('button', { name: 'Merge', exact: true });
    await merge.waitFor();
    expect(await merge.isDisabled()).toBe(true);
    expect(await page.locator('.merge-reason').innerText()).toContain('Merge');
    // 完了状態（Agent が終わったタスク）は Merge できる
    const r = await api('POST', '/tasks', { title: 'T8 完了して Merge', prompt: 'x', kind: '調査', agentKind: 'fake-done', model: 'sonnet', baseBranch: 'main', verifyCommand: 'true' });
    expect(r.status, JSON.stringify(r.json)).toBeLessThan(300);
    const id = r.json.id as string;
    await expect.poll(async () => (await api('GET', `/tasks/${id}`)).json.state, { timeout: 20_000 }).not.toBe('working');
    expect((await api('POST', `/tasks/${id}/verify`)).status).toBeLessThan(300);
    const ok = await api('POST', `/tasks/${id}/complete`, {});
    expect(ok.status, JSON.stringify(ok.json)).toBeLessThan(300);
  }, STEP);

  it('Stats の集計 → 行の完了率 → 合格率が実 DB のデータで一致し、検証 API と MCP が stale を返す', async () => {
    const tasks = ((await api('GET', '/tasks')).json as Array<{ status: string; kind: string }>) as unknown as Parameters<typeof summarizeStats>[0];
    const done = tasks.filter((t) => t.status === 'completed' || t.status === 'discarded');
    const kinds = [...new Set(done.map((t) => t.kind))].slice(0, 3);
    expect(kinds.length).toBeGreaterThan(0);
    const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);
    for (const kind of kinds) {
      const of = done.filter((t) => t.kind === kind);
      const overall = summarizeStats(of);
      const rows = aggregateStats(of, 1);
      // 行は種類×Agent×モデルの集計。同じ定義（共通関数）で数えた summarizeStats と一致する
      for (const row of rows) {
        const sub = summarizeStats(of.filter((t) => t.agentKind === row.agentKind && (t.model ?? '') === row.model));
        expect(row.passRate).toBe(sub.passRate);
        expect(row.verifiedCount).toBe(sub.verifiedCount);
      }
      await open(`/stats?kind=${encodeURIComponent(kind)}`);
      await page.locator('.metric').first().waitFor();
      const metric = async (label: string) => (await page.locator('.metric', { hasText: label }).first().locator('.v').innerText()).trim();
      expect(await metric('検証合格率')).toBe(pct(overall.passRate));
      const body = await page.locator('table', { hasText: '合格率' }).last().innerText();
      for (const row of rows) {
        expect(body).toContain(pct(row.completionRate));
        if (row.passRate !== null) expect(body).toContain(pct(row.passRate));
      }
    }
    // 検証 API: 検証中にコードが変わると stale:true（ok は結果のまま）。MCP も同じ形を返す
    const mk = async (title: string) => {
      const r = await api('POST', '/tasks', { title, prompt: 'x', kind: '調査', agentKind: 'fake-done', model: 'sonnet', baseBranch: 'main', verifyCommand: 'echo changed > t8-during.txt' });
      expect(r.status, JSON.stringify(r.json)).toBeLessThan(300);
      await expect.poll(async () => (await api('GET', `/tasks/${r.json.id}`)).json.state, { timeout: 20_000 }).not.toBe('working');
      return r.json.id as string;
    };
    const id1 = await mk('T8 stale API');
    const v = await api('POST', `/tasks/${id1}/verify`);
    expect(v.json.ok).toBe(true);
    expect(v.json.stale).toBe(true);
    const id2 = await mk('T8 stale MCP');
    const mcp = createMcp({ baseUrl: base(), token: TOKEN });
    const res = (await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'task_verify', arguments: { taskId: id2 } } })) as { result: { content: Array<{ text: string }> } };
    expect(res.result.content[0].text).toContain('"stale":true');
  }, STEP);

  it('ホーム → 浮く入力欄 → タスク作成 → 停止理由表示 → ⌘K の並びまで', async () => {
    await open('/');
    await page.locator('.home-compose .composer').waitFor();
    const input = page.getByLabel('Agent への指示');
    await page.locator('.composer-bar .opt[aria-haspopup="listbox"]').nth(1).click();
    await page.locator('.popover .combo', { hasText: 'Fake Fail' }).first().click();
    await input.fill('T8 落ちる Agent。二文目');
    await page.keyboard.press('ControlOrMeta+Enter');
    const row = page.locator('.row', { hasText: 'T8 落ちる Agent' });
    await row.waitFor();
    await row.click();
    await page.waitForURL(/\/tasks\/[^/]+$/);
    await page.locator('.band', { hasText: 'Agent が停止しています' }).waitFor();
    expect(await page.locator('.band').first().innerText()).toContain('終了コード 3');
    // 最後の出力は帯に 1 回だけ。Agent が止まっているので追加の指示の欄は無い
    await expect.poll(() => page.locator('.last-output').count()).toBe(1);
    expect(await page.locator('.last-output').innerText()).toContain('t8-last-line');
    expect(await page.getByLabel('追加の指示').count()).toBe(0);
    // ⌘K: 見出しと状態の印があり、見出し「操作」「タスク」が出る。閉じるとフォーカスが元へ戻る
    await page.getByRole('button', { name: /Merge|Discard/ }).first().focus();
    const before = await page.evaluate(() => document.activeElement?.textContent ?? '');
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByRole('combobox', { name: '操作・タスクを検索' }).waitFor();
    const heads = await page.locator('[data-testid="cmdk-heading"]').allInnerTexts();
    expect(heads.join(' ')).toContain('操作');
    expect(heads.join(' ')).toContain('タスク');
    expect(await page.getByRole('option').count()).toBeGreaterThan(1);
    await page.keyboard.press('Escape');
    await page.getByRole('combobox', { name: '操作・タスクを検索' }).waitFor({ state: 'detached' });
    expect(await page.evaluate(() => document.activeElement?.textContent ?? '')).toBe(before);
  }, STEP);

  it('全画面で横スクロール 0（1024/1440）と console error・pageerror 0', async () => {
    const attention = byState('attention');
    const paths = ['/', `/tasks/${attention.id}`, '/stats', '/workspaces', `/workspaces/${attention.workspaceId}`, '/settings/general', '/settings/agents', '/settings/keys'];
    for (const w of WIDTHS) {
      for (const p of paths) {
        await open(p, w);
        expect(await overflow(), `${w} ${p}`).toBeLessThanOrEqual(0);
      }
    }
    expect(errors).toEqual([]);
  }, STEP);
});
