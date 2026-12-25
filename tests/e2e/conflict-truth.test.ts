// 第5版Q Q1: 競合の Diff（左 main・右 タスク）と状態・変更数・解消後の表示が、実際の git の状態と一致する
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-conflict-truth-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: 競合の Diff と状態', () => {
  let tmp: string;
  let repo: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  let task: { id: string; workspaceId: string };
  let wsPath: string;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const api = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${server.url}${path.slice(1)}`, { method, headers: { 'x-workbench': '1', authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return (await r.json()) as any;
  };
  // サーバが同じリポジトリの状態を読む間は index.lock が一瞬残ることがある。そのときだけ少し待ってやり直す
  const git = (cwd: string, ...a: string[]): string => {
    for (let i = 0; ; i++) {
      try {
        return execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      } catch (e) {
        if (i >= 20 || !String((e as { stderr?: string }).stderr ?? e).includes('index.lock')) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
      }
    }
  };
  /** Diff の左右の本文（Monaco の描画行） */
  const sides = async () => {
    await page.locator('.monaco-diff-editor .editor.original .view-line').first().waitFor();
    const text = (sel: string) => page.locator(`.monaco-diff-editor ${sel} .view-lines`).evaluate((el) => (el.textContent ?? '').replace(/ /g, ' '));
    return { left: await text('.editor.original'), right: await text('.editor.modified') };
  };
  const openTask = async () => {
    await page.goto(`${server.url}tasks/${encodeURIComponent(task.id)}?token=${TOKEN}`);
    await page.locator('.task-grid').waitFor();
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-conflict-truth-')));
    repo = join(tmp, 'repo');
    mkdirSync(repo);
    const g = (...a: string[]) => git(repo, ...a);
    g('init', '-b', 'main');
    g('config', 'user.email', 't@example.com');
    g('config', 'user.name', 't');
    g('config', 'commit.gpgsign', 'false');
    writeFileSync(join(repo, 'f.txt'), 'one\ntwo\nthree\n');
    writeFileSync(join(repo, 'g.txt'), 'g\n');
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
    // D: タスク側。f.txt の 2 行目を変える
    task = await api('POST', '/api/tasks', { title: 'Dのタスク', prompt: 'x', kind: '調査', agentKind: 'gemini', model: 'm', baseBranch: 'main' });
    if (!task.workspaceId) throw new Error(JSON.stringify(task));
    wsPath = ((await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>).find((w) => w.id === task.workspaceId)!.path;
    writeFileSync(join(wsPath, 'f.txt'), 'one\nD-line\nthree\n');
    // A: main 側。f.txt の同じ行と、別ファイル g.txt を変える（先に main へ入る）
    writeFileSync(join(repo, 'f.txt'), 'one\nA-line\nthree\n');
    writeFileSync(join(repo, 'g.txt'), 'g\nA-only-1\nA-only-2\nA-only-3\n');
    g('commit', '-am', 'A');
    // 作業中・要対応の間は Merge できない。落ち着くまで待つ
    for (let i = 0; i < 100; i++) {
      const s = (await api('GET', `/api/tasks/${task.id}`)).state;
      if (s !== 'working' && s !== 'attention') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    // Merge は競合で失敗し、タスクは conflict になる
    const r = await fetch(`${server.url}api/tasks/${task.id}/complete`, { method: 'POST', headers: { 'x-workbench': '1', authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: JSON.stringify({ acknowledgeUnverified: true }) });
    const failure = await r.text();
    expect(r.status, failure).toBe(409);
    expect((await api('GET', `/api/tasks/${task.id}`)).status, failure).toBe('conflict');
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

  it('準備前: 左に A の行・右に D の行が出る', async () => {
    await openTask();
    const s = await sides();
    expect(s.left).toContain('A-line');
    expect(s.left).not.toContain('D-line');
    expect(s.right).toContain('D-line');
    expect(s.right).not.toContain('A-line');
    expect(await page.locator('.diff-pane').getByText('左 main 側 · 右 タスク側').count()).toBe(0);
  });

  it('準備後（マージ途中）も同じ。変更数は D の分のみ', async () => {
    const r = await api('POST', `/api/tasks/${task.id}/conflict/prepare`);
    expect(r.files).toEqual(['f.txt']);
    await openTask();
    const s = await sides();
    expect(s.left).toContain('A-line');
    expect(s.left).not.toContain('<<<<<<<');
    expect(s.right).toContain('D-line');
    expect(s.right).not.toContain('A-line');
    // 三点 diff: g.txt（A だけの変更）は数えない
    const t = await api('GET', `/api/tasks/${task.id}`);
    expect(t.changes).toEqual({ files: 1, added: 1, deleted: 1 });
    expect(t.changedFiles).toEqual(['f.txt']);
  });

  it('解消して Commit すると「競合」が消え「もう一度 Merge」が出る（タスク画面・左の欄・一覧）', async () => {
    writeFileSync(join(wsPath, 'f.txt'), 'one\nresolved\nthree\n');
    git(wsPath, 'add', '-A');
    git(wsPath, 'commit', '-m', 'resolve');
    await openTask();
    await page.getByRole('button', { name: 'もう一度 Merge' }).waitFor();
    await page.locator('.band').getByText('解消済み').waitFor();
    const task$ = await page.locator('#root, body').first().innerText();
    // 解消後の帯の文言（D5「競合を直しました」）は除く。競合の状態表示が残っていないことを見る
    expect(task$.replace('競合を直しました', '')).not.toContain('競合');
    // 左の欄
    expect(await page.locator('aside, nav, .sidebar').first().innerText()).not.toContain('競合');
    // 一覧
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.getByText('Dのタスク').first().waitFor();
    const home = await page.locator('body').innerText();
    expect(home).not.toContain('競合');
    expect(home).toContain('解消済み');
    expect(home).toContain('もう一度 Merge');
  });
});
