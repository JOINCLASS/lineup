// 第5版U U6: タスク画面の帯・Merge 後の遷移・定額表示（r10 N53・N82・N137・N84・N149）
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';
import { settle } from './settle';

const TOKEN = 'e2e-task-bands-r10-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

const count = (text: string, s: string) => text.split(s).length - 1;

describe.skipIf(!browser)('e2e: 見本のタスク画面の帯・定額表示', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevAgents = process.env.LINEUP_DEMO_AGENTS;
  const idOf = (re: RegExp) => demo.tasks.find((t) => re.test(t.title))!.id;
  const open = async (id: string) => {
    await page.goto(`${server.url}tasks/${id}`);
    await page.locator('.task-head').waitFor();
    await settle(page);
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-bands-')));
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

  it('要対応の文が帯の 1 回のみ出る', async () => {
    await open(idOf(/設定画面の保存ボタン/));
    const reason = (await page.locator('.band.attention .main-line').innerText()).trim();
    expect(reason.length).toBeGreaterThan(5);
    const body = await page.locator('body').innerText();
    expect(count(body, reason)).toBe(1);
  });

  it('停止の帯が 1 本で、出力は 1 行と「Terminal で全部見る」', async () => {
    await open(idOf(/README の導入手順/));
    expect(await page.locator('.band.stopped').count()).toBe(1);
    const out = page.locator('.band.stopped .last-output');
    const lines = (await out.innerText()).split('\n').filter((l) => l.trim());
    expect(lines).toHaveLength(1);
    await page.locator('.band.stopped').getByText('Terminal で全部見る').waitFor();
  });

  it('0 ファイルのとき「変更はありません」で、「変更ファイルを選ぶと」は出ない', async () => {
    await open(idOf(/README の導入手順/));
    const body = await page.locator('body').innerText();
    expect(body).toContain('変更はありません');
    expect(body).not.toContain('変更ファイルを選ぶと Diff を表示します');
  });

  it('検証失敗のまま取り込んだ完了は灰色の印と「検証が失敗のまま取り込みました」', async () => {
    await open(idOf(/古い設定項目の削除/));
    await page.getByText('検証が失敗のまま取り込みました').first().waitFor();
    expect(await page.locator('.task-head .status').first().getAttribute('class')).toContain('s-unverified');
    await open(idOf(/ログイン画面の不具合/));
    expect(await page.locator('body').innerText()).not.toContain('検証が失敗のまま取り込みました');
  });

  it('New task 一覧が「定額（≈$0.06 API 換算）」、起動ダイアログが「claude-max · 定額」', async () => {
    await page.goto(`${server.url}tasks/new`);
    await settle(page);
    await page.locator('.composer-bar button.opt:visible').nth(1).click({ timeout: 5000 }).catch(async () => {
      throw new Error(`DUMP ${page.url()} ${(await page.locator('body').innerText()).slice(0, 800)}`);
    });
    const opt = page.getByRole('option', { name: /claude-max/ });
    await opt.waitFor();
    expect(await opt.innerText()).toMatch(/定額（≈\$0\.\d\d API 換算）/);
    await page.keyboard.press('Escape');

    const wsId = demo.workspaces[demo.tasks.find((t) => t.status === 'active' && demo.workspaces[t.id])!.id].id;
    await page.goto(`${server.url}workspaces/${wsId}`);
    await page.getByRole('button', { name: /Agent を起動/ }).click();
    await page.locator('[role="dialog"]').waitFor();
    await page.locator('[role="dialog"] [data-kind="claude"]').click();
    await page.locator('[role="dialog"]').getByLabel('モデル').click();
    await page.getByRole('option', { name: 'claude-max · 定額' }).waitFor();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
  });

  it('Settings › Agents がモデルごとに「定額（Max）／API」', async () => {
    await page.goto(`${server.url}settings/agents`);
    const row = page.locator('#claude');
    await row.waitFor();
    await settle(page);
    const text = await row.locator('summary').innerText();
    // D9: 「API: opus・sonnet … ／ 定額: claude-max（Max）」の 2 つにまとめる
    expect(text).toMatch(/定額: [^\n]*claude-max（Max）/);
    expect(text).toMatch(/API: [^\n]*(opus|sonnet)/);
  });
});

describe.skipIf(!browser)('e2e: Merge 後はタスク画面（完了の結果）に残る', () => {
  let tmp: string;
  let repo: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const headers = { 'x-workbench': '1', authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };
  const api = async (method: string, path: string, body?: unknown) =>
    (await fetch(`${server.url}${path.slice(1)}`, { method, headers, body: body ? JSON.stringify(body) : undefined })).json() as Promise<any>;
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

  const makeTask = async (key: string) => {
    const t = await api('POST', '/api/tasks', { title: `${key}のタスク`, prompt: 'x', kind: '調査', agentKind: 'gemini', model: 'm', baseBranch: 'main' });
    if (!t.workspaceId) throw new Error(JSON.stringify(t));
    const path = ((await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>).find((w) => w.id === t.workspaceId)!.path;
    writeFileSync(join(path, `${key}.txt`), `${key}\n`);
    for (let i = 0; i < 100; i++) {
      const s = (await api('GET', `/api/tasks/${t.id}`)).state;
      if (s !== 'working' && s !== 'attention') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    return t as { id: string; workspaceId: string };
  };
  const confirmIfAsked = async () => {
    await page.getByRole('button', { name: 'Merge する' }).click({ timeout: 5000 }).catch(() => undefined);
  };
  const expectResult = async (id: string) => {
    await page.locator('.task-head .status', { hasText: '完了' }).waitFor({ timeout: 8000 }).catch(async () => {
      throw new Error(`DUMP ${page.url()} ${(await page.locator('body').innerText()).slice(0, 1200)} DLG:${(await page.locator('[role=dialog]').allInnerTexts()).join('|')}`);
    });
    await page.getByText('取り込み済み').first().waitFor();
    expect(new URL(page.url()).pathname).toBe(`/tasks/${id}`);
    expect((await api('GET', `/api/tasks/${id}`)).status).toBe('completed');
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-bands-merge-')));
    repo = join(tmp, 'repo');
    mkdirSync(repo);
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'user.email', 't@example.com');
    git(repo, 'config', 'user.name', 't');
    git(repo, 'config', 'commit.gpgsign', 'false');
    writeFileSync(join(repo, 'README.md'), 'hi\n');
    writeFileSync(
      join(repo, 'workbench.config.json'),
      JSON.stringify({ agents: [{ id: 'gemini', label: 'Fake', command: 'sh', args: ['-c', 'cat'], promptMode: 'immediate' }], allowCustomModel: true }),
    );
    git(repo, 'add', '.');
    git(repo, 'commit', '-m', 'init');
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'user');
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo, port: 0, token: TOKEN, webRoot });
    const st = await api('GET', '/api/config-trust');
    if (st.required && !st.approved) await api('POST', '/api/config-trust', { hash: st.hash });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  it('タスク画面から Merge してもタスク画面（完了の結果）に残る', async () => {
    const t = await makeTask('P');
    await page.goto(`${server.url}tasks/${t.id}?token=${TOKEN}`);
    await settle(page);
    await page.locator('.task-head').getByRole('button', { name: 'Merge', exact: true }).click();
    await confirmIfAsked();
    await expectResult(t.id);
  });

  it('Workspace から Merge してもタスク画面（完了の結果）に残る', async () => {
    const t = await makeTask('Q');
    await page.goto(`${server.url}workspaces/${encodeURIComponent(t.workspaceId)}?token=${TOKEN}`);
    await settle(page);
    await page.getByRole('button', { name: /へ Merge$/ }).click();
    await confirmIfAsked();
    await expectResult(t.id);
  });
});
