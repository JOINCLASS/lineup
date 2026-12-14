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

  it('入力欄に1文を書いて ⌘↵ で開始すると画面は移らず一覧に新しい行が出る。⌘⇧↵ ならタスク画面へ移る', async () => {
    // 設定由来の Agent（fake-a）を使えるようにする
    const call = (path: string, body?: unknown) =>
      fetch(`${server.url}api${path}`, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }).then((r) => r.json());
    const trust = (await call('/config-trust')) as { required: boolean; approved: boolean; hash: string | null };
    if (trust.required && !trust.approved) await call('/config-trust', { hash: trust.hash });
    await page.goto(server.url);
    const input = page.getByLabel('Agent への指示');
    await input.waitFor();
    await page.getByRole('button', { name: /Base branch|main/ }).first().waitFor();
    // Agent · モデルの選択（実績つきの一覧）から fake-a を選ぶ
    await page.locator('.composer-bar .opt[aria-haspopup="listbox"]').nth(1).click();
    await page.locator('.popover .combo', { hasText: 'Fake A' }).first().click();
    await input.fill('e2e task を作る。二文目は題名に入らない');
    expectNoErrors('入力欄');
    await page.keyboard.press('ControlOrMeta+Enter');
    await page.locator('.row', { hasText: 'e2e task を作る' }).waitFor();
    expect(new URL(page.url()).pathname).toBe('/');
    expect(await input.inputValue()).toBe('');
    await input.fill('もう1件を書く');
    await page.keyboard.press('ControlOrMeta+Shift+Enter');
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
    await page.locator('.stats-wrap').waitFor();
    await nav().getByRole('link', { name: /^Tasks/ }).click();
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
