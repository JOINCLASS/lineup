// T7: ホーム→タスク作成→タスク画面→Stats→Workspace 画面を、実サーバー + 実 Chrome で一気通貫に通す。
// 各画面で pageerror と console error が 0 件であること、主要ボタンが aria-label／名前で操作できることを確かめる。
// Chrome が起動できない環境では skip する。
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const sh = promisify(execFile);
const TOKEN = 'e2e-flow-token-0123456789';
const STEP = 60_000;

async function launchChrome(): Promise<Browser | null> {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 });
  } catch {
    return null;
  }
}
const browser = await launchChrome();

describe.skipIf(!browser)('e2e: 主要画面の一気通貫', () => {
  let tmp: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  let errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const expectNoErrors = (stage: string) => {
    const got = errors;
    errors = [];
    expect(got, `${stage}: ページエラー`).toEqual([]);
  };
  const nav = () => page.locator('.sidebar');

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-flow-')));
    const repo = join(tmp, 'repo');
    mkdirSync(repo);
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'userconfig');
    const git = (...a: string[]) => sh('git', a, { cwd: repo });
    await git('init', '-q', '-b', 'main');
    await git('config', 'user.email', 'e2e@example.com');
    await git('config', 'user.name', 'e2e');
    writeFileSync(join(repo, 'README.md'), '# e2e\n');
    writeFileSync(
      join(repo, 'workbench.config.json'),
      JSON.stringify({ agents: [{ id: 'fake-a', label: 'Fake A', command: 'sh', args: ['-c', 'printf "ready> "; read l'], idlePattern: 'ready> $' }] }),
    );
    await git('add', '-A');
    await git('commit', '-q', '-m', 'init');
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1400, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/favicon/.test(m.location().url ?? '')) errors.push(`console: ${m.text()}`);
    });
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  it('ホームを開くとエラー 0 件で、サイドバーの4つの行き先にアイコンがあり現在地が分かる', async () => {
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.getByRole('link', { name: /New task/ }).first().waitFor();
    for (const name of ['Tasks', 'Stats', 'Workspaces', 'Settings']) {
      const item = nav().getByRole('link', { name: new RegExp(`^${name}`) });
      await item.waitFor();
      expect(await item.locator('svg').count(), `${name} のアイコン`).toBeGreaterThan(0);
    }
    expect(await nav().locator('a.nav-item[aria-current="page"]').innerText()).toMatch(/^Tasks/);
    expectNoErrors('ホーム');
  }, STEP);

  it('タスク作成を開き Agent・Base branch のラベルが操作できる', async () => {
    await page.getByRole('link', { name: /New task/ }).first().click();
    await page.getByLabel('Agent').first().waitFor();
    await page.getByLabel('Base branch').waitFor();
    await page.getByLabel('題名').fill('e2e task');
    await page.getByLabel('指示文').fill('do it');
    expectNoErrors('タスク作成');
    await page.getByRole('button', { name: '作成', exact: true }).click();
    await page.waitForURL(/\/tasks\/[^/]+$/);
  }, STEP);

  it('タスク画面で 検証・Merge・Discard が名前で見つかりアイコンを持つ', async () => {
    for (const name of ['検証を実行', 'Merge', 'Discard']) {
      const b = page.getByRole('button', { name });
      await b.waitFor();
      expect(await b.locator('svg').count(), `${name} のアイコン`).toBeGreaterThan(0);
    }
    expectNoErrors('タスク画面');
  }, STEP);

  it('Stats を開き戻る導線でホームへ戻れる', async () => {
    await nav().getByRole('link', { name: /^Stats/ }).click();
    await page.locator('.stats-view').waitFor();
    await page.getByRole('link', { name: /戻る/ }).click();
    await page.getByRole('link', { name: /New task/ }).first().waitFor();
    expectNoErrors('Stats');
  }, STEP);

  it('Workspace 画面を開くと New workspace が表示されエラー 0 件', async () => {
    await nav().getByRole('link', { name: /^Workspaces/ }).click();
    await page.getByRole('button', { name: 'New workspace' }).waitFor();
    await page.getByRole('button', { name: 'New workspace' }).click();
    await page.getByLabel('Base branch').waitFor();
    await page.getByText('Setup command').first().waitFor();
    expectNoErrors('Workspace');
  }, STEP);
});
