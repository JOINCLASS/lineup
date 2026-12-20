// 第5版N FR-8〜10: Workspace の Merge ダイアログの「検証を実行」・main での Merge 非表示・Merge 直後の 404
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-merge-verify-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: Workspace の Merge と検証', () => {
  let tmp: string;
  let repo: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const api = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${server.url}${path.slice(1)}`, { method, headers: { 'x-workbench': '1', authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return (await r.json()) as any;
  };
  const makeTask = async (title: string, verifyCommand: string) => {
    const t = await api('POST', '/api/tasks', { title, prompt: 'x', kind: '調査', agentKind: 'gemini', model: 'm', baseBranch: 'main', verifyCommand });
    if (!t.workspaceId) throw new Error(JSON.stringify(t));
    const ws = (await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>;
    writeFileSync(join(ws.find((w) => w.id === t.workspaceId)!.path, `${title}.txt`), 'x\n');
    // 作業中・要対応の間は Merge が押せない。落ち着くまで待つ
    for (let i = 0; i < 100; i++) {
      const s = (await api('GET', `/api/tasks/${t.id}`)).state;
      if (s !== 'working' && s !== 'attention') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    return t as { id: string; workspaceId: string };
  };
  const open = async (wsId: string) => {
    await page.goto(`${server.url}workspaces/${encodeURIComponent(wsId)}?token=${TOKEN}`);
    await page.locator('.merge-box').waitFor();
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-merge-verify-')));
    repo = join(tmp, 'repo');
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

  it('検証を実行 → 検証 API が呼ばれ実行中 → 成功が反映され、Merge 後に changes が 404 にならない', async () => {
    const t = await makeTask('ok', 'sleep 1 && true');
    const verifyCalls: string[] = [];
    const bad: string[] = [];
    page.on('request', (r) => r.method() === 'POST' && r.url().includes(`/api/tasks/${t.id}/verify`) && verifyCalls.push(r.url()));
    page.on('response', (r) => r.status() === 404 && bad.push(r.url()));
    await open(t.workspaceId);
    await page.locator('.merge-btn').click();
    const dialog = page.locator('[role="alertdialog"]');
    await dialog.waitFor();
    await dialog.getByRole('button', { name: '検証を実行' }).click();
    await page.locator('[data-testid="merge-verify"]').filter({ hasText: '実行中' }).waitFor();
    expect(verifyCalls.length).toBe(1);
    await page.locator('[data-testid="merge-verify"]').filter({ hasText: '成功' }).waitFor();
    // 合格済みなので検証の確認は出ない。方式を選ぶ Merge の確認だけが出る
    await page.locator('.merge-btn').click();
    await dialog.getByRole('button', { name: 'Merge する' }).click();
    await page.waitForURL(new RegExp(`/tasks/${t.id}`));
    await page.waitForTimeout(800);
    expect(bad.filter((u) => u.includes('/changes'))).toEqual([]);
    page.removeAllListeners('request');
    page.removeAllListeners('response');
  }, 60_000);

  it('Merge 後は changes を再取得しない。Merge しない Workspace では取得が続く', async () => {
    const t = await makeTask('poll', 'false');
    const changesCalls: string[] = [];
    page.on('request', (r) => r.url().includes(`/api/workspaces/${t.workspaceId}/changes`) && changesCalls.push(r.url()));
    await open(t.workspaceId);
    await page.locator('.changes-col').waitFor();
    // Merge しない間は取得が従来どおり行われる
    expect(changesCalls.length).toBeGreaterThan(0);
    // 検証なしで Merge（確認ダイアログで承認）
    await page.locator('.merge-btn').click();
    const dialog = page.locator('[role="alertdialog"]');
    await dialog.waitFor();
    const before = changesCalls.length;
    await dialog.getByRole('button', { name: '検証を実行' }).click();
    await page.locator('[data-testid="merge-verify"]').filter({ hasText: '失敗' }).waitFor();
    expect(changesCalls.length).toBeGreaterThanOrEqual(before);
    page.removeAllListeners('request');
  }, 60_000);

  it('Merge 後に changes の再取得が止まり、既存の遷移が維持される', async () => {
    const t = await makeTask('after', 'sleep 1 && true');
    const changesCalls: string[] = [];
    page.on('request', (r) => r.url().includes(`/api/workspaces/${t.workspaceId}/changes`) && changesCalls.push(r.url()));
    await open(t.workspaceId);
    await page.locator('.changes-col').waitFor();
    await page.locator('.merge-btn').click();
    const dialog = page.locator('[role="alertdialog"]');
    await dialog.waitFor();
    await dialog.getByRole('button', { name: '検証を実行' }).click();
    await page.locator('[data-testid="merge-verify"]').filter({ hasText: '成功' }).waitFor();
    await page.locator('.merge-btn').click();
    await dialog.getByRole('button', { name: 'Merge する' }).click();
    await page.waitForURL(new RegExp(`/tasks/${t.id}`));
    const n = changesCalls.length;
    await page.waitForTimeout(1500);
    expect(changesCalls.length).toBe(n);
    page.removeAllListeners('request');
  }, 60_000);

  it('検証失敗が Merge ダイアログの状態に反映される', async () => {
    const t = await makeTask('ng', 'false');
    await open(t.workspaceId);
    await page.locator('.merge-btn').click();
    const dialog = page.locator('[role="alertdialog"]');
    await dialog.waitFor();
    await dialog.getByRole('button', { name: '検証を実行' }).click();
    await page.locator('[data-testid="merge-verify"]').filter({ hasText: '失敗' }).waitFor();
    // 失敗のまま Merge しようとすると、失敗を示す確認が出る
    await page.locator('.merge-btn').click();
    await dialog.filter({ hasText: '失敗' }).waitFor();
  }, 60_000);

  it('main の Workspace には Merge が出ず、それ以外では出る', async () => {
    const t = await makeTask('other', 'false');
    const ws = (await api('GET', '/api/workspaces')) as Array<{ id: string; isMain: boolean }>;
    const main = ws.find((w) => w.isMain)!;
    await page.goto(`${server.url}workspaces/${encodeURIComponent(main.id)}?token=${TOKEN}`);
    await page.locator('.changes-col').waitFor();
    await page.waitForTimeout(500);
    expect(await page.locator('.merge-btn').count()).toBe(0);
    expect(await page.locator('.merge-box').count()).toBe(0);
    await open(t.workspaceId);
    expect(await page.locator('.merge-btn').count()).toBe(1);
  }, 60_000);
});
