// T8: 実績の記録 → /stats → 作成画面の推奨を、擬似エージェントと実配線（TaskManager・buildApp）で通す
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { meaningfulLine } from '../src/shared/task';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test } from 'vitest';
import { Agents } from '../src/server/agents';
import { buildApp } from '../src/server/app';
import { spawnPty } from '../src/server/pty';
import { DEFAULT_TASK_KINDS, type TaskConfig } from '../src/server/taskConfig';
import { TaskManager } from '../src/server/taskManager';
import { TaskStore } from '../src/server/taskStore';
import { Workspaces } from '../src/server/workspaces';
import { StatsView } from '../src/web/components/StatsView';
import { Composer } from '../src/web/components/Composer';
import { agentChoices } from '../src/web/composeState';
import { modelsFor, type TaskOptions } from '../src/web/taskNewState';
import type { RecommendResult, StatsRow } from '../src/web/statsViewState';
import { withDefaults } from './helpers';
import { rmSync } from 'node:fs';
import { chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../src/server/lineupDemo';
import { startServer, type Started } from '../src/server/start';
import { buildWeb } from './e2e/buildWeb';

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

const sh = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });
const agentsMade: Agents[] = [];
const closers: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (agentsMade.length) await agentsMade.pop()!.stopAll();
  while (closers.length) await closers.pop()!();
});
const fake = () => ({ id: 'claude', label: 'Fake', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate', installed: true }) as never;
const KIND = '調査';

function setup() {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wb-it10-')));
  sh(repo, 'init', '-q', '-b', 'main');
  sh(repo, 'config', 'user.name', 't');
  sh(repo, 'config', 'user.email', 't@t');
  writeFileSync(join(repo, 'a.txt'), 'base\n');
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({
    agents: [{ id: 'claude', label: 'Fake', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate' }],
  }));
  sh(repo, 'add', '.');
  sh(repo, 'commit', '-q', '-m', 'init');
  const storeDir = realpathSync(mkdtempSync(join(tmpdir(), 'wb-it10s-')));
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'wb-it10h-')));
  const agents = new Agents(60_000);
  agentsMade.push(agents);
  const cfg: TaskConfig = {
    models: [
      { agentKind: 'claude', model: 'opus', label: 'Opus', price: { input: 15, output: 75, currency: 'USD' } },
      { agentKind: 'claude', model: 'sonnet', label: 'Sonnet', price: { input: 3, output: 15, currency: 'USD' } },
    ] as never,
    taskKinds: DEFAULT_TASK_KINDS, maxConcurrentTasks: 8, verifyCommands: ['true'], allowCustomModel: true,
    stats: { minCount: 3, minCompletionRate: 0.8, minPassRate: 0.8 }, warnings: [],
  };
  const store = new TaskStore(repo, storeDir);
  const ws = new Workspaces(repo);
  const tm = new TaskManager({ repo, workspaces: ws, agents, store, kinds: () => [fake()] as never, config: () => cfg, homeDir: home });
  /** 擬似エージェントで 1 件作り、検証して完了する。Claude Code の jsonl を用意してトークンを入れる */
  const runOne = async (model: string, kind = KIND) => {
    const t = await tm.create({ title: 'T', prompt: 'P', kind, agentKind: 'claude', model, baseBranch: 'main', verifyCommand: 'true' });
    const w = await ws.get(t.workspaceId);
    // 変更が 0 件の完了は「変更なしで完了」となり完了率・合格率の分子に入らないので、実際に変更を作る
    writeFileSync(join(w.path, 'change.txt'), t.id + '\n');
    const dir = join(home, '.claude', 'projects', w.path.replace(/[^a-zA-Z0-9]/g, '-'));
    mkdirSync(dir, { recursive: true });
    const ts = new Date(Date.parse(t.createdAt) + 1).toISOString();
    writeFileSync(join(dir, 's.jsonl'), JSON.stringify({ timestamp: ts, message: { usage: { input_tokens: 100000, output_tokens: 100000 } } }) + '\n');
    await tm.verify(t.id);
    return tm.complete(t.id);
  };
  const app = async () => {
    const a = withDefaults(await buildApp({ repo, taskStoreDir: storeDir }));
    closers.push(() => a.close());
    return a;
  };
  return { repo, runOne, app };
}

const get = async (a: Awaited<ReturnType<ReturnType<typeof setup>['app']>>, url: string) =>
  (await a.inject({ method: 'GET', url })).json();

describe('第10版 統合（擬似エージェント・実配線）', () => {
  ptyTest('設定が無い状態で作成画面に opus・sonnet・haiku と CLI の既定モデルが出る', async () => {
    const a = await setup().app();
    const options = (await get(a, '/api/task-options')) as TaskOptions;
    expect(options.models.filter((m) => m.agentKind === 'claude').map((m) => m.model)).toEqual(['opus', 'sonnet', 'haiku']);
    expect(modelsFor(options, 'claude').map((m) => m.model)).toEqual(['opus', 'sonnet', 'haiku', '']);
    const choices = agentChoices({ options: { ...options, kinds: [{ id: 'claude', label: 'Claude Code', installed: true }] }, detections: [], stats: [], recommended: null });
    const html = renderToStaticMarkup(createElement(Composer, { draft: { prompt: '', kind: KIND, agentKind: 'claude', model: 'opus', baseBranch: 'main', verifyCommand: '' }, kindInferred: true, choices, kinds: [KIND], branches: ['main'], verifyCommands: [], busy: false, running: 0, limit: 4, openMenu: 'agent', onChange: () => {}, onMenu: () => {}, onStart: () => {} }));
    for (const s of ['opus', 'sonnet', 'haiku', 'CLI の既定']) expect(html).toContain(s);
  });

  ptyTest('2 つのモデルで複数件完了すると /stats に両方の行が出て、3 件未満に実績不足が出る', async () => {
    const { runOne, app } = setup();
    for (let i = 0; i < 3; i++) await runOne('sonnet');
    await runOne('opus');
    await runOne('opus');
    const a = await app();
    const rows = (await get(a, '/api/stats/models?kind=' + encodeURIComponent(KIND))) as StatsRow[];
    expect(rows.map((r) => r.model).sort()).toEqual(['opus', 'sonnet']);
    expect(rows.find((r) => r.model === 'sonnet')!.insufficient).toBe(false);
    expect(rows.find((r) => r.model === 'opus')!.insufficient).toBe(true);
    const html = renderToStaticMarkup(createElement(StatsView, { rows, kinds: [KIND], kind: KIND, onKind: () => {} }));
    expect(html).toContain('実績');
    expect(html).toContain('opus');
    expect(html).toContain('sonnet');
    expect(html.match(/badge warn">実績不足/g)).toHaveLength(1);
  });

  ptyTest('作成画面で種類を選ぶと基準を満たす安い方が初期選択され、根拠が出る。該当が無い種類では理由が出る', async () => {
    const { runOne, app } = setup();
    for (let i = 0; i < 3; i++) await runOne('sonnet');
    for (let i = 0; i < 3; i++) await runOne('opus');
    const a = await app();
    const options = (await get(a, '/api/task-options')) as TaskOptions;
    const rec = (await get(a, '/api/stats/recommend?kind=' + encodeURIComponent(KIND))) as RecommendResult;
    expect(rec.recommendation).toMatchObject({ agentKind: 'claude', model: 'sonnet' });

    const o = { ...options, kinds: [{ id: 'claude', label: 'Claude Code', installed: true }] };
    const choices = agentChoices({ options: o, detections: [], stats: [], recommended: rec.recommendation });
    expect(choices.usable.filter((c) => c.recommended)).toEqual([expect.objectContaining({ agentKind: 'claude', model: 'sonnet' })]);
    const html = renderToStaticMarkup(createElement(Composer, { draft: { prompt: '', kind: KIND, agentKind: 'claude', model: 'sonnet', baseBranch: 'main', verifyCommand: '' }, kindInferred: true, choices, kinds: [KIND], branches: ['main'], verifyCommands: [], busy: false, running: 0, limit: 4, openMenu: 'agent', onChange: () => {}, onMenu: () => {}, onStart: () => {} }));
    expect(html).toContain('推奨');
    expect(html).toContain('opus'); // 利用者は変更できる（もう一方も選べる）

    const none = (await get(a, '/api/stats/recommend?kind=' + encodeURIComponent('機能追加'))) as RecommendResult;
    expect(none.recommendation).toBeNull();
    expect(none.reason).toBeTruthy();
    expect(agentChoices({ options: o, detections: [], stats: [], recommended: none.recommendation }).usable.some((c) => c.recommended)).toBe(false);
  });

  test('README と AGENTS.md に実績・/stats・推奨の記述がある', () => {
    for (const f of ['README.ja.md', 'AGENTS.md']) {
      const s = readFileSync(join(__dirname, '..', f), 'utf8');
      expect(s).toContain('/stats');
      expect(s).toContain('実績');
      expect(s).toContain('推奨');
    }
  });
});

// T8: 受け入れ条件の主要な流れを実配線（見本データ + 実サーバ + 実ブラウザ）で一気通貫に通す
const TOKEN_R2 = 'it-v10-r2-token-0123456789';
const browserR2 = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browserR2)('第2回レビュー是正: 主要な流れの統合', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;
  const open = async (p: string) => {
    await page.goto(`${server.url}${p.replace(/^\//, '')}`);
    await page.waitForTimeout(500);
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-it10r2-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN_R2, webRoot });
    const ctx = await browserR2!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    await page.goto(`${server.url}?token=${TOKEN_R2}`);
    await page.waitForTimeout(500);
  }, 300_000);

  afterAll(async () => {
    await page?.context().close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browserR2?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (prevFlag === undefined) delete process.env.LINEUP_DEMO_AGENTS;
    else process.env.LINEUP_DEMO_AGENTS = prevFlag;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  test('ホームで C から浮く入力欄を開いて Agent · モデルを選び、タスクを作成できる', async () => {
    await open('/');
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('c');
    const dlg = page.getByRole('dialog').filter({ has: page.locator('textarea') });
    await dlg.waitFor({ state: 'visible' });
    await dlg.locator('.composer-bar button.opt').nth(1).click();
    const box = page.getByRole('listbox', { name: /Agent/ });
    await box.waitFor({ state: 'visible' });
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await box.waitFor({ state: 'detached' });
    await dlg.locator('textarea').fill('統合テストで作るタスク');
    await page.keyboard.press('ControlOrMeta+Enter');
    await page.locator('.row', { hasText: '統合テストで作るタスク' }).first().waitFor();
  }, 60_000);

  test('⌘K でタスクを検索して開き、Workspace で開くからファイルを表示できる', async () => {
    const t = demo.tasks.find((x) => x.status === 'active' && x.demoDiff && Object.keys(x.demoDiff).length > 0)!;
    await open('/');
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Meta+k');
    await page.getByLabel('操作・タスクを検索').fill(t.title);
    await page.getByRole('option').filter({ hasText: t.title }).filter({ hasNotText: 'で開始' }).first().click();
    await page.waitForURL(new RegExp(`/tasks/${t.id}`));
    await page.getByRole('link', { name: 'Workspace で開く' }).first().click();
    await page.waitForURL(new RegExp(`/workspaces/${t.workspaceId}`));
    const file = Object.keys(t.demoDiff!)[0];
    const dirs = file.split('/').slice(0, -1);
    for (let i = 1; i <= dirs.length; i++) {
      const d = page.locator(`[data-path="${dirs.slice(0, i).join('/')}"]`);
      if ((await d.getAttribute('aria-expanded')) === 'false') await d.click();
    }
    await page.locator(`[data-path="${file}"]`).click();
    await page.locator('.monaco-editor').first().waitFor({ state: 'visible' });
    expect(await page.locator('body').innerText()).not.toContain('このファイルは開けません');
  }, 60_000);

  test('完了・競合・停止の各タスク画面で数字と中身が一致する', async () => {
    const done = demo.tasks.find((x) => x.status === 'completed')!;
    await open(`/tasks/${done.id}`);
    expect(await page.locator('ul.files li').count()).toBe(done.finalDiff?.filesChanged ?? done.finalDiff?.files?.length ?? 0);
    const conflict = demo.tasks.find((x) => x.status === 'conflict')!;
    await open(`/tasks/${conflict.id}`);
    const ctext = await page.locator('.band.conflict').innerText();
    // merge の途中は「残り n ファイル」（D5）。途中でなければ「n 件が競合」
    expect(ctext).toMatch(new RegExp(`残り ${conflict.conflictFiles!.length} ファイル|${conflict.conflictFiles!.length} 件`));
    for (const f of conflict.conflictFiles!) expect(ctext).toContain(f);
    const stopped = demo.tasks.find((x) => x.demoExitCode !== undefined)!;
    await open(`/tasks/${stopped.id}`);
    const stext = await page.locator('.band.stopped').innerText();
    expect(stext).toContain(`終了コード ${stopped.demoExitCode}`);
    // 停止の帯の出力は最後の 1 行（全部は Terminal で見る）
    expect(stext).toContain(meaningfulLine(stopped.demoLastOutput!));
  }, 60_000);

  test('全画面で console error と pageerror が 0 で、1024・1440 の横スクロールが 0 である', async () => {
    const t = demo.tasks.find((x) => x.status === 'active')!;
    const paths = ['/', '/workspaces', `/workspaces/${t.workspaceId}`, `/tasks/${t.id}`, '/agents', '/stats', '/settings'];
    for (const width of [1024, 1440]) {
      await page.setViewportSize({ width, height: width === 1024 ? 768 : 900 });
      for (const p of paths) {
        await open(p);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(over, `${p} @${width}`).toBeLessThanOrEqual(0);
      }
    }
    expect(errors).toEqual([]);
  }, 120_000);
});

describe('対応表 review-r2-fixes.md', () => {
  const doc = readFileSync(join(__dirname, '..', 'docs/design/review-r2-fixes.md'), 'utf8');

  test('第1回の34件・S1〜S4 の全指摘に、テスト名または直さない理由がある', () => {
    const rows = doc.split('\n').filter((l) => l.startsWith('|'));
    const keys = [...Array.from({ length: 34 }, (_, i) => String(i + 1)), 'S1', 'S2', 'S3', 'S4'];
    for (const k of keys) {
      const row = rows.find((l) => l.split('|')[1]?.trim() === k);
      expect(row, `指摘 ${k} の行`).toBeTruthy();
      const cells = row!.split('|').map((c) => c.trim());
      expect(cells[3] || cells[4], `指摘 ${k} のテスト名または理由`).toBeTruthy();
    }
    expect(doc).toContain('修正前');
  });
});
