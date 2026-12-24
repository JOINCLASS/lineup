// 第5版T FR-1: 競合マーカー（または MERGE_HEAD）が残るタスクの Merge をサーバーと画面の両方で止める
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-ws-merge-conflict-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: 競合マーカー残りの Merge 阻止', () => {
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
  const complete = (ack: boolean) => fetch(`${server.url}api/tasks/${task.id}/complete`, { method: 'POST', headers, body: JSON.stringify(ack ? { acknowledgeUnverified: true } : {}) });
  const openWs = async () => {
    await page.goto(`${server.url}workspaces/${encodeURIComponent(task.workspaceId)}?token=${TOKEN}`);
    await page.locator('.merge-btn').waitFor();
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-ws-merge-conflict-')));
    repo = join(tmp, 'repo');
    mkdirSync(repo);
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'user.email', 't@example.com');
    git(repo, 'config', 'user.name', 't');
    git(repo, 'config', 'commit.gpgsign', 'false');
    writeFileSync(join(repo, 'f.txt'), 'one\ntwo\nthree\n');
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
    task = await api('POST', '/api/tasks', { title: 'Cのタスク', prompt: 'x', kind: '調査', agentKind: 'gemini', model: 'm', baseBranch: 'main' });
    if (!task.workspaceId) throw new Error(JSON.stringify(task));
    wsPath = ((await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>).find((w) => w.id === task.workspaceId)!.path;
    writeFileSync(join(wsPath, 'f.txt'), 'one\nD-line\nthree\n');
    writeFileSync(join(repo, 'f.txt'), 'one\nA-line\nthree\n');
    git(repo, 'commit', '-am', 'A');
    for (let i = 0; i < 100; i++) {
      const s = (await api('GET', `/api/tasks/${task.id}`)).state;
      if (s !== 'working' && s !== 'attention') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    expect((await complete(true)).status).toBe(409); // 競合になる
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

  it('マーカーが残るタスクは complete が 409（acknowledgeUnverified でも）。main のファイルは不変', async () => {
    const before = readFileSync(join(repo, 'f.txt'), 'utf8');
    for (const ack of [false, true]) {
      const r = await complete(ack);
      const text = await r.text();
      expect(r.status, text).toBe(409);
      expect(text).toContain('競合マーカーが残っています');
      expect(text).toContain('f.txt');
    }
    expect(readFileSync(join(repo, 'f.txt'), 'utf8')).toBe(before);
    expect(git(repo, 'log', '--oneline', '-1').includes('A')).toBe(true);
  });

  it('Workspace の「main へ Merge」は押せず、理由 1 行が title とボタンの下に出る。競合ファイルは「競合 N」群', async () => {
    await openWs();
    const btn = page.locator('.merge-btn');
    // 読み込み直後は変更一覧が届く前で、まだ押せる瞬間がある。無効になるまで待つ
    await expect.poll(async () => btn.isDisabled(), { timeout: 10_000 }).toBe(true);
    const reason = page.getByTestId('merge-reason');
    await reason.waitFor();
    // 印の有無は変更一覧とは別に届く。負荷が高いと最初は「競合を直すと押せます」のままなので、長めに待つ
    await expect.poll(async () => reason.innerText(), { timeout: 20_000 }).toContain('競合が');
    const text = (await reason.innerText()).trim();
    expect(text).toContain('競合が');
    expect(text.includes('\n')).toBe(false);
    expect(await btn.getAttribute('title')).toBe(text);
    const group = page.getByTestId('group-conflict');
    await group.waitFor();
    expect(await group.innerText()).toContain('競合');
    expect((await group.locator('.n').innerText()).trim()).toBe('1');
    expect(await page.locator('.git-changes-head .count-pill').innerText()).toBe('1');
    // 競合群が最上段
    const first = await page.locator('.chg-group').first().getAttribute('data-testid');
    expect(first).toBe('group-conflict');
  });

  it('マーカーを消して Commit すると Merge が押せ、確認ダイアログの初期フォーカスはキャンセル。Merge 後に 404 の通知が出ない', async () => {
    writeFileSync(join(wsPath, 'f.txt'), 'one\nresolved\nthree\n');
    await openWs();
    const box = page.getByRole('checkbox', { name: /f\.txt (を|の) Stage/ });
    await box.click();
    await expect.poll(async () => box.isChecked()).toBe(true);
    await page.getByLabel('Commit メッセージ').fill('resolve');
    await page.getByRole('button', { name: /^Commit/ }).first().click();
    await page.waitForFunction(() => !document.querySelector('.merge-btn')?.hasAttribute('disabled'));
    const bad: string[] = [];
    page.on('response', (r) => r.status() === 404 && bad.push(r.url()));
    await page.locator('.merge-btn').click();
    const d = page.getByRole('alertdialog');
    await d.waitFor();
    expect(await page.evaluate(() => document.activeElement?.textContent ?? '')).toContain('キャンセル');
    await d.getByRole('button', { name: /^(Merge する|もう一度 Merge)/ }).click();
    await page.waitForURL(new RegExp(`/tasks/${task.id}`));
    await page.waitForTimeout(1500);
    expect(bad).toEqual([]);
    expect(await page.locator('body').innerText()).not.toContain('Workspaceが見つからない');
    expect(readFileSync(join(repo, 'f.txt'), 'utf8')).toBe('one\nresolved\nthree\n');
  }, 60_000);
});
