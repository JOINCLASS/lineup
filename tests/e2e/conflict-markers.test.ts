// R5 e2e: 競合マーカーが残る間は「競合」のまま再 Merge 不可。帯・確認の文言と、解消済みで入力待ち帯が出ないこと
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-conflict-markers-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: 競合マーカーと表示', () => {
  let tmp: string;
  let repo: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  let task: { id: string; workspaceId: string };
  let wsPath: string;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const headers = { 'x-workbench': '1', authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };
  const api = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${server.url}${path.slice(1)}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
    return (await r.json()) as any;
  };
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });
  const openTask = async () => {
    await page.goto(`${server.url}tasks/${encodeURIComponent(task.id)}?token=${TOKEN}`);
    await page.locator('.task-grid').waitFor();
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-conflict-markers-')));
    repo = join(tmp, 'repo');
    mkdirSync(repo);
    const g = (...a: string[]) => git(repo, ...a);
    g('init', '-b', 'main');
    g('config', 'user.email', 't@example.com');
    g('config', 'user.name', 't');
    g('config', 'commit.gpgsign', 'false');
    writeFileSync(join(repo, 'f.txt'), 'one\ntwo\nthree\n');
    writeFileSync(
      join(repo, 'workbench.config.json'),
      JSON.stringify({ agents: [{ id: 'gemini', label: 'Fake', command: 'sh', args: ['-c', 'cat'], promptMode: 'immediate' }], allowCustomModel: true }),
    );
    g('add', '.');
    g('commit', '-m', 'init');
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'user');
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo, port: 0, token: TOKEN, webRoot });
    const st = await api('GET', '/api/config-trust');
    if (st.required && !st.approved) await api('POST', '/api/config-trust', { hash: st.hash });
    task = await api('POST', '/api/tasks', { title: 'Mのタスク', prompt: 'x', kind: '調査', agentKind: 'gemini', model: 'm', baseBranch: 'main' });
    if (!task.workspaceId) throw new Error(JSON.stringify(task));
    wsPath = ((await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>).find((w) => w.id === task.workspaceId)!.path;
    writeFileSync(join(wsPath, 'f.txt'), 'one\nD-line\nthree\n');
    writeFileSync(join(repo, 'f.txt'), 'one\nA-line\nthree\n');
    g('commit', '-am', 'A');
    for (let i = 0; i < 100; i++) {
      const s = (await api('GET', `/api/tasks/${task.id}`)).state;
      if (s !== 'working' && s !== 'attention') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    const r = await fetch(`${server.url}api/tasks/${task.id}/complete`, { method: 'POST', headers, body: JSON.stringify({ acknowledgeUnverified: true }) });
    expect(r.status, await r.text()).toBe(409);
    expect((await api('POST', `/api/tasks/${task.id}/conflict/prepare`)).files).toEqual(['f.txt']);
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

  /** 競合 Diff の左右の枠が実際に横並びか（true）縦積みか（false） */
  const laidSideBySide = async () => {
    return page.locator('.monaco-diff-editor').first().evaluate((el) => el.classList.contains('side-by-side'));
  };

  it('Diff の帯に「左 main 側 · 右 タスク側」の見出しを出さない', async () => {
    for (const width of [1600, 760]) {
      await page.setViewportSize({ width, height: 900 });
      await openTask();
      await page.locator('.monaco-diff-editor .editor.original .view-line').first().waitFor();
      await page.waitForTimeout(500);
      const bar = await page.locator('.diff-pane').innerText();
      await laidSideBySide();
      expect(bar).not.toContain('左 main 側');
      expect(bar).not.toContain('上 main 側');
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  it('マーカーを残したまま Commit しても「競合」のままで、「もう一度 Merge」は押せない', async () => {
    git(wsPath, 'add', '-A');
    git(wsPath, 'commit', '-m', 'markers remain');
    await openTask();
    await page.locator('.band.conflict').waitFor();
    const merge = page.getByRole('button', { name: 'もう一度 Merge' });
    await merge.waitFor();
    expect(await merge.isDisabled()).toBe(true);
    expect(await page.locator('.band').getByText('解消済み').count()).toBe(0);
    const t = await api('GET', `/api/tasks/${task.id}`);
    expect(t.conflictResolved).toBeUndefined();
  });

  it('マーカーを消して Commit すると解消済み。入力待ち帯は出ず、Merge の確認に競合のことが書かれる', async () => {
    writeFileSync(join(wsPath, 'f.txt'), 'one\nresolved\nthree\n');
    git(wsPath, 'add', '-A');
    git(wsPath, 'commit', '-m', 'resolve');
    await openTask();
    const merge = page.getByRole('button', { name: 'もう一度 Merge' });
    await merge.waitFor();
    await page.locator('.band').getByText('解消済み').waitFor();
    expect(await merge.isDisabled()).toBe(false);
    expect(await page.locator('body').innerText()).not.toContain('Agent が入力を待っています');
    await merge.click();
    const d = page.getByRole('alertdialog');
    await d.waitFor();
    expect(await d.innerText()).toContain('競合');
    await d.getByRole('button', { name: 'キャンセル' }).click();
  });

  it('Workspace で直すを押しただけ（Base が素直に取り込める）では解消済みにならず、印が残る間は押せない', async () => {
    writeFileSync(join(wsPath, 'f.txt'), 'one\n<<<<<<< HEAD\nD\n=======\nA\n>>>>>>> main\nthree\n');
    git(wsPath, 'add', '-A');
    git(wsPath, 'commit', '-m', 'markers again');
    await api('POST', `/api/tasks/${task.id}/conflict/prepare`);
    const t = await api('GET', `/api/tasks/${task.id}`);
    expect(t.conflictResolved).toBeUndefined();
    expect(t.conflictFiles).toEqual(['f.txt']);
    expect(t.conflictMarkers).toBe(true);
    await openTask();
    const merge = page.getByRole('button', { name: 'もう一度 Merge' });
    await merge.waitFor();
    expect(await merge.isDisabled()).toBe(true);
    const body = await page.locator('body').innerText();
    expect(body.includes('解消済み') && body.includes('競合しています')).toBe(false);
  });

  it('もう一度 Merge で再競合したら状態が競合に戻り、帯が出て解消済みと同時に出ない', async () => {
    writeFileSync(join(wsPath, 'f.txt'), 'one\nresolved2\nthree\n');
    git(wsPath, 'add', '-A');
    git(wsPath, 'commit', '-m', 'resolve2');
    expect((await api('GET', `/api/tasks/${task.id}`)).conflictResolved).toBe(true);
    writeFileSync(join(repo, 'f.txt'), 'one\nB-line\nthree\n');
    git(repo, 'commit', '-am', 'B');
    const r = await fetch(`${server.url}api/tasks/${task.id}/complete`, { method: 'POST', headers, body: JSON.stringify({ acknowledgeUnverified: true }) });
    const rt = await r.text();
    expect(r.status, rt).toBe(409);
    const t = await api('GET', `/api/tasks/${task.id}`);
    expect(t.status).toBe('conflict');
    expect(t.conflictResolved, rt + JSON.stringify(t)).toBeUndefined();
    expect(t.conflictFiles).toEqual(['f.txt']);
    await openTask();
    await page.locator('.band.conflict').waitFor();
    const body = await page.locator('body').innerText();
    expect(body).toContain('競合しています');
    expect(body).not.toContain('解消済み · もう一度 Merge できます');
    expect(await page.getByRole('button', { name: 'もう一度 Merge' }).isDisabled()).toBe(true);
  });

  it('印を残したまま Commit しようとすると止まり、理由が確認に出る（API も 409）', async () => {
    const prep = await api('POST', `/api/tasks/${task.id}/conflict/prepare`);
    expect(prep.files, JSON.stringify(prep)).toEqual(['f.txt']);
    writeFileSync(join(wsPath, 'f.txt'), 'one\n<<<<<<< HEAD\nx\n=======\ny\n>>>>>>> main\nthree\n');
    git(wsPath, 'add', '-A');
    const cur = await api('GET', `/api/tasks/${task.id}`);
    expect(cur.conflictMarkers, JSON.stringify({ s: cur.status, f: cur.conflictFiles, r: cur.conflictResolved, g: git(wsPath, 'status', '--short') })).toBe(true);
    await page.goto(`${server.url}workspaces/${encodeURIComponent(task.workspaceId)}?token=${TOKEN}`);
    await page.getByRole('button', { name: /^Commit/ }).first().waitFor();
    const msg = page.getByLabel('Commit メッセージ');
    await msg.fill('try-commit');
    const commitBtn = page.getByRole('button', { name: /^Commit/ }).first();
    if (await commitBtn.isDisabled()) {
      // 画面は未解決が残る間は確定を押させない（第5版W3b D2）。サーバーも同じ理由で 409 にする
      expect(await page.getByTestId('commit-reason').innerText()).toContain('f.txt');
      const r = await fetch(`${server.url}api/workspaces/${task.workspaceId}/commit`, { method: 'POST', headers, body: JSON.stringify({ message: 'try-commit' }) });
      expect(r.status).toBe(409);
      expect(await r.text()).toContain('競合マーカー');
    } else {
      await commitBtn.click();
      const d = page.getByRole('alertdialog');
      await d.waitFor();
      expect(await d.innerText()).toContain('競合マーカー');
    }
    expect(git(wsPath, 'log', '-1', '--format=%s').trim()).not.toBe('try-commit');
  });
});
