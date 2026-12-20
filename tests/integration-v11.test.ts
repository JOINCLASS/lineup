// T7: 第5版N の主要な流れ（骨格 → キー表 → verifyCommand 既定値 → Workspace の検証実行 → Merge）を、実サーバ・実ブラウザの本物の配線で通す
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page, type Route } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../src/server/start';
import { buildWeb } from './e2e/buildWeb';

const TOKEN = 'integration-v11-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('integration v11: 骨格 → キー表 → 既定値 → 検証実行 → Merge', () => {
  let tmp: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const api = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${server.url}${path.slice(1)}`, { method, headers: { 'x-workbench': '1', authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return (await r.json()) as any;
  };
  const makeTask = async (title: string, extra: Record<string, unknown> = {}) => {
    const t = await api('POST', '/api/tasks', { title, prompt: 'x', kind: '調査', agentKind: 'gemini', model: 'm', baseBranch: 'main', ...extra });
    if (!t.workspaceId) throw new Error(JSON.stringify(t));
    const ws = (await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>;
    writeFileSync(join(ws.find((w) => w.id === t.workspaceId)!.path, `${title}.txt`), 'x\n');
    for (let i = 0; i < 100; i++) {
      const s = (await api('GET', `/api/tasks/${t.id}`)).state;
      if (s !== 'working' && s !== 'attention') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    return t as { id: string; workspaceId: string; verifyCommand?: string };
  };
  const keyTexts = async () => (await page.locator('.shortcut-help td').allInnerTexts()).map((s) => s.replace(/\s+/g, '')).join('|');

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-it-v11-')));
    const repo = join(tmp, 'repo');
    mkdirSync(repo);
    const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
    git('init', '-b', 'main');
    git('config', 'user.email', 't@example.com');
    git('config', 'user.name', 't');
    writeFileSync(join(repo, 'README.md'), 'hi\n');
    writeFileSync(
      join(repo, 'workbench.config.json'),
      JSON.stringify({ agents: [{ id: 'gemini', label: 'Fake', command: 'sh', args: ['-c', 'cat'], promptMode: 'immediate' }], allowCustomModel: true, verifyCommands: ['sleep 1 && true', 'false'] }),
    );
    git('add', '.');
    git('commit', '-m', 'init');
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'user');
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo, port: 0, token: TOKEN, webRoot });
    const st = await api('GET', '/api/config-trust');
    if (st.required && !st.approved) await api('POST', '/api/config-trust', { hash: st.hash });
    ctx = await browser!.newContext({ viewport: { width: 1280, height: 800 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  let ok: { id: string; workspaceId: string };

  it('verifyCommand を省いたタスク作成は承認済み verifyCommands[0] で作られる（"" 明示は検証なし）', async () => {
    const t = await makeTask('ok');
    expect(t.verifyCommand).toBe('sleep 1 && true');
    ok = t;
    const none = await makeTask('none', { verifyCommand: '' });
    expect(none.verifyCommand ?? '').toBe('');
  }, 60_000);

  it('一覧からタスクへ移ると骨格が出て、届いた後に実際の内容が出る', async () => {
    await page.goto(`${server.url}?token=${TOKEN}`);
    const link = page.locator(`a.side-task[href="/tasks/${ok.id}"]`);
    await link.waitFor();
    const delay = async (r: Route) => { await new Promise((res) => setTimeout(res, 800)); await r.continue().catch(() => undefined); };
    await page.route('**/api/tasks/**', delay);
    await page.route('**/api/workspaces/**', delay);
    await link.click();
    await page.waitForTimeout(120);
    expect(await page.locator('.task-head').count()).toBe(1);
    expect(await page.locator('.diff-skeleton').count()).toBe(1);
    expect((await page.locator('main').innerText()).trim()).not.toBe('読み込み中…');
    await page.unroute('**/api/tasks/**', delay);
    await page.unroute('**/api/workspaces/**', delay);
    await page.locator('.task-grid').waitFor();
    // 届いた後は骨格が消える（Diff の取得完了を待つ）
    await page.locator('.diff-skeleton').waitFor({ state: 'detached' });
  }, 60_000);

  it('ホームと Workspace で ? のキー表が画面ごとに異なる', async () => {
    await page.goto(server.url);
    await page.locator('.sidebar').waitFor();
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('?');
    await page.locator('.shortcut-help').waitFor();
    const home = await keyTexts();
    for (const k of ['C', '/', '↵', '⌘K']) expect(home).toContain(k);
    for (const k of ['⌘S', '⌘P', '⌘⇧F']) expect(home).not.toContain(k);
    await page.goto(`${server.url}workspaces/${encodeURIComponent(ok.workspaceId)}`);
    await page.locator('.ws-bar').waitFor();
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('?');
    await page.locator('.shortcut-help').waitFor();
    const ws = await keyTexts();
    for (const k of ['⌘S', '⌘P', '⌘⇧F']) expect(ws).toContain(k);
  }, 60_000);

  it('非 main の Workspace で検証実行 → Merge が通り 404 が出ない', async () => {
    const notFound: string[] = [];
    page.on('response', (r) => r.status() === 404 && notFound.push(r.url()));
    await page.goto(`${server.url}workspaces/${encodeURIComponent(ok.workspaceId)}`);
    await page.locator('.merge-box').waitFor();
    await page.locator('.merge-btn').click();
    const dialog = page.locator('[role="alertdialog"]');
    await dialog.waitFor();
    await dialog.getByRole('button', { name: '検証を実行' }).click();
    await page.locator('[data-testid="merge-verify"]').filter({ hasText: '実行中' }).waitFor();
    await page.locator('[data-testid="merge-verify"]').filter({ hasText: '成功' }).waitFor();
    await page.locator('.merge-btn').click();
    // 検証が合格済みでも、方式を選ぶ Merge の確認が出る（方式は欄でなくダイアログ内で選ぶ）
    await page.locator('[role="alertdialog"]').getByRole('button', { name: 'Merge する' }).click();
    await page.waitForURL(new RegExp(`/tasks/${ok.id}`));
    await page.waitForTimeout(800);
    page.removeAllListeners('response');
    expect(notFound.filter((u) => u.includes('/changes'))).toEqual([]);
  }, 60_000);

  it('main の Workspace に Merge が出ない', async () => {
    const other = await makeTask('other', { verifyCommand: 'false' });
    const ws = (await api('GET', '/api/workspaces')) as Array<{ id: string; isMain: boolean }>;
    const main = ws.find((w) => w.isMain)!;
    await page.goto(`${server.url}workspaces/${encodeURIComponent(main.id)}`);
    await page.locator('.changes-col').waitFor();
    await page.waitForTimeout(500);
    expect(await page.locator('.merge-btn').count()).toBe(0);
    await page.goto(`${server.url}workspaces/${encodeURIComponent(other.workspaceId)}`);
    await page.locator('.merge-box').waitFor();
    expect(await page.locator('.merge-btn').count()).toBe(1);
  }, 60_000);
});
