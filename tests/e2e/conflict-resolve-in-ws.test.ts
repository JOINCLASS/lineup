// 第5版U U2: 競合を Workspace で解決できる（Commit・Merge ボタン・競合行・2 度目の競合の帯・サーバーの断り文）
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';
import { settle } from './settle';

const TOKEN = 'e2e-conflict-resolve-ws-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

type T = { id: string; workspaceId: string; path: string; file: string };

describe.skipIf(!browser)('e2e: 競合を Workspace で解決する', () => {
  let tmp: string;
  let repo: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const headers = { 'x-workbench': '1', authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };
  const raw = (method: string, path: string, body?: unknown) =>
    fetch(`${server.url}${path.slice(1)}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const api = async (method: string, path: string, body?: unknown) => (await raw(method, path, body)).json() as Promise<any>;
  const git = (cwd: string, ...a: string[]) => {
    for (let i = 0; ; i++) {
      try {
        return execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      } catch (e) {
        if (i >= 20 || !String((e as { stderr?: string }).stderr ?? e).includes('index.lock')) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
      }
    }
  };
  const tasks: Record<string, T> = {};

  /** ファイル file を main 側とタスク側で別々に変えて、Merge の競合（最初の競合の状態）にする */
  const makeConflict = async (key: string, file: string): Promise<T> => {
    const t = await api('POST', '/api/tasks', { title: `${key}のタスク`, prompt: 'x', kind: '調査', agentKind: 'gemini', model: 'm', baseBranch: 'main' });
    if (!t.workspaceId) throw new Error(JSON.stringify(t));
    const path = ((await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>).find((w) => w.id === t.workspaceId)!.path;
    writeFileSync(join(path, file), `one\n${key}-task\nthree\n`);
    writeFileSync(join(repo, file), `one\n${key}-main\nthree\n`);
    git(repo, 'commit', '-am', `main ${key}`);
    for (let i = 0; i < 100; i++) {
      const s = (await api('GET', `/api/tasks/${t.id}`)).state;
      if (s !== 'working' && s !== 'attention') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    const r = await raw('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true });
    expect(r.status, await r.text()).toBe(409);
    expect((await api('GET', `/api/tasks/${t.id}`)).status).toBe('conflict');
    return { id: t.id, workspaceId: t.workspaceId, path, file };
  };

  const openWs = async (t: T, q = '') => {
    await page.goto(`${server.url}workspaces/${encodeURIComponent(t.workspaceId)}?token=${TOKEN}${q}`);
    await page.getByRole('button', { name: /へ Merge$/ }).waitFor();
    await settle(page);
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-conflict-ws-')));
    repo = join(tmp, 'repo');
    mkdirSync(repo);
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'user.email', 't@example.com');
    git(repo, 'config', 'user.name', 't');
    git(repo, 'config', 'commit.gpgsign', 'false');
    for (const f of ['a.txt', 'b.txt', 'c.txt']) writeFileSync(join(repo, f), 'one\ntwo\nthree\n');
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
    // 作業中の間は Merge できないので、タスクごとに落ち着くのを待って競合にする
    tasks.A = await makeConflict('A', 'a.txt');
    tasks.B = await makeConflict('B', 'b.txt');
    tasks.C = await makeConflict('C', 'c.txt');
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

  it('最初の競合状態（Workspace で直す前）で「main へ Merge」が disabled。サーバーは conflictMarkers を返す', async () => {
    const t = tasks.A;
    const d = await api('GET', `/api/tasks/${t.id}`);
    expect(d.conflictMarkers).toBe(false);
    await openWs(t);
    const merge = page.getByRole('button', { name: 'main へ Merge' });
    expect(await merge.isDisabled()).toBe(true);
    await page.waitForTimeout(1000);
    expect(await merge.isDisabled()).toBe(true);
  });

  it('競合の行を押すとファイルが開き、装飾 2 塊とボタン 3 つが出る', async () => {
    const t = tasks.A;
    const r = await api('POST', `/api/tasks/${t.id}/conflict/prepare`);
    expect(r.files).toEqual(['a.txt']);
    expect((await api('GET', `/api/tasks/${t.id}`)).conflictMarkers).toBe(true);
    await openWs(t);
    await page.getByTestId('group-conflict').locator('xpath=following-sibling::ul//button[contains(@class,"change-name")]').first().click();
    await page.locator('.monaco-editor .view-line').first().waitFor();
    // ファイルそのものが開く（差分タブではない）
    expect(await page.locator('.monaco-diff-editor').count()).toBe(0);
    await page.locator('.monaco-editor .conflict-main').first().waitFor();
    await page.locator('.monaco-editor .conflict-task').first().waitFor();
    for (const name of ['main 側を使う', 'タスク側を使う', '両方']) {
      // Monaco の view zone は aria-hidden なので、role ではなく塊の上の行から引く
      expect(await page.locator('.conflict-actions button', { hasText: new RegExp(`^${name}$`) }).count(), name).toBe(1);
    }
  });

  it('サーバーの断り文: マーカーありとマーカーなしの merge 途中', async () => {
    const t = tasks.B;
    await api('POST', `/api/tasks/${t.id}/conflict/prepare`);
    let r = await raw('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true });
    let body = await r.json();
    expect(r.status).toBe(409);
    expect(body.error).toContain('競合マーカーが残っています（b.txt）');
    expect(body.conflictMarkers).toBe(true);
    // マーカーを消しても merge の途中（Commit していない）
    writeFileSync(join(t.path, 'b.txt'), 'one\nB-task\nthree\n');
    r = await raw('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true });
    body = await r.json();
    expect(r.status).toBe(409);
    expect(body.error).toContain('merge の途中です。Commit して確定してから Merge します');
    expect(body.error).not.toContain('競合マーカーが残っています');
  });

  it('マーカーなしの merge 途中は、Stage 0 件でも Commit できる（マーカーが残るうちは断る）', async () => {
    const t = tasks.B;
    // 先にマーカーを戻して Commit を試す → 断られる
    writeFileSync(join(t.path, 'b.txt'), 'one\n<<<<<<< HEAD\nx\n=======\ny\n>>>>>>> main\nthree\n');
    let r = await raw('POST', `/api/workspaces/${t.workspaceId}/commit`, { message: 'try' });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(await r.json())).toContain('競合マーカー');
    // タスク側を残す（HEAD と同じ内容）。Stage は 0 件
    writeFileSync(join(t.path, 'b.txt'), 'one\nB-task\nthree\n');
    r = await raw('POST', `/api/workspaces/${t.workspaceId}/commit`, { message: 'Merge を確定する' });
    expect(r.status, JSON.stringify(await r.clone().json())).toBe(200);
    expect(git(t.path, 'log', '-1', '--format=%P').trim().split(' ')).toHaveLength(2);
    const d = await api('GET', `/api/tasks/${t.id}`);
    expect(d.conflictResolved).toBe(true);
    expect(d.conflictMarkers).toBe(false);
  });

  it('自分の側（タスク側）を残す → Commit → Merge が通る', async () => {
    const t = tasks.A;
    await openWs(t);
    await page.getByTestId('group-conflict').locator('xpath=following-sibling::ul//button[contains(@class,"change-name")]').first().click();
    await page.locator('.monaco-editor .conflict-main').first().waitFor();
    await page.locator('.conflict-actions button', { hasText: /^タスク側を使う$/ }).click();
    await page.locator('.monaco-editor .conflict-main').first().waitFor({ state: 'detached' });
    await page.keyboard.press('ControlOrMeta+s');
    await expect.poll(() => readFileSync(join(t.path, 'a.txt'), 'utf8')).toBe('one\nA-task\nthree\n');
    await settle(page);
    // 未 Stage が 0 になるまで確定できない（第5版W3b D2）。案内の「Stage」で Stage してから Commit する
    await page.getByLabel('Commit メッセージ').fill('Merge を確定する');
    const commit = page.getByRole('button', { name: 'Merge を確定する' });
    expect(await commit.isDisabled()).toBe(true);
    await page.getByTestId('conflict-file').getByRole('button', { name: 'Stage', exact: true }).click();
    await expect.poll(() => commit.isDisabled()).toBe(false);
    await commit.click();
    await expect.poll(async () => (await api('GET', `/api/tasks/${t.id}`)).conflictResolved, { timeout: 15000 }).toBe(true);
    await settle(page);
    const merge = page.getByRole('button', { name: 'main へ Merge' });
    await expect.poll(() => merge.isDisabled()).toBe(false);
    await merge.click();
    const dlg = page.getByRole('alertdialog');
    await dlg.waitFor();
    await dlg.getByRole('button', { name: 'Merge する' }).click();
    await expect.poll(async () => (await api('GET', `/api/tasks/${t.id}`)).status, { timeout: 15000 }).toBe('completed');
    expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('one\nA-task\nthree\n');
  });

  it('2 度目の競合の帯で、指示は 1 回だけ出て 409 の文は出ない', async () => {
    const t = tasks.C;
    await api('POST', `/api/tasks/${t.id}/conflict/prepare`);
    writeFileSync(join(t.path, 'c.txt'), 'one\nC-resolved\nthree\n');
    const c = await raw('POST', `/api/workspaces/${t.workspaceId}/commit`, { message: 'resolve' });
    expect(c.status, JSON.stringify(await c.clone().json())).toBe(200);
    expect((await api('GET', `/api/tasks/${t.id}`)).conflictResolved).toBe(true);
    // main がさらに進み、もう一度 Merge すると再び競合する
    writeFileSync(join(repo, 'c.txt'), 'one\nC-main-2\nthree\n');
    git(repo, 'commit', '-am', 'main C2');
    await page.goto(`${server.url}tasks/${encodeURIComponent(t.id)}?token=${TOKEN}`);
    await page.locator('.task-grid').waitFor({ timeout: 30_000 });
    await page.getByRole('button', { name: 'もう一度 Merge' }).click({ timeout: 30_000 });
    const dlg = page.getByRole('alertdialog');
    await dlg.waitFor({ timeout: 30_000 });
    await dlg.getByRole('button', { name: 'Merge する' }).click();
    await page.locator('.band.conflict').waitFor({ timeout: 30_000 });
    await settle(page);
    const body = await page.locator('body').innerText();
    expect(body.split('Workspace で直してから').length - 1).toBe(1);
    expect(body).not.toContain('取り込みに失敗');
    expect(body).not.toContain('競合を解消してください');
    expect(body).not.toContain('もう一度 Merge してください');
    expect(body).not.toContain('Base branch と競合しています');
  });
});
