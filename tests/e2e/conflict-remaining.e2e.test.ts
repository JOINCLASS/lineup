// 第5版W4 T5: 競合画面の残り（札の行位置・Unmerged path・Stage 後の一覧・merge 確定後の状態と知らせ）
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';
import { settle } from './settle';

const TOKEN = 'e2e-conflict-remaining-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: 競合画面の残り', () => {
  let tmp: string;
  let repo: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  let task: { id: string; workspaceId: string; path: string };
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
  /** 右欄の「一覧」の見出し（群の名前）ごとの a.txt の所在 */
  const listsOf = (file: string) =>
    page.evaluate((f) => {
      const out: string[] = [];
      for (const el of Array.from(document.querySelectorAll('[data-testid="conflict-guide"], .chg-section'))) {
        if ((el as HTMLElement).innerText.includes(f)) out.push(el.getAttribute('data-testid') ?? (el.querySelector('.chg-group') as HTMLElement | null)?.innerText.split('\n')[0] ?? '?');
      }
      return out;
    }, file);
  const dump = async (tag: string) => console.log(`PROBE-${tag}\n` + (await page.locator('body').innerText()));

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-conflict-rem-')));
    repo = join(tmp, 'repo');
    mkdirSync(repo);
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'user.email', 't@example.com');
    git(repo, 'config', 'user.name', 't');
    git(repo, 'config', 'commit.gpgsign', 'false');
    writeFileSync(join(repo, 'a.txt'), 'one\ntwo\nthree\n');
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
    const t = await api('POST', '/api/tasks', { title: '競合のタスク', prompt: 'x', kind: '調査', agentKind: 'gemini', model: 'm', baseBranch: 'main' });
    const path = ((await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>).find((w) => w.id === t.workspaceId)!.path;
    writeFileSync(join(path, 'a.txt'), 'one\nA-task\nthree\n');
    writeFileSync(join(repo, 'a.txt'), 'one\nA-main\nthree\n');
    git(repo, 'commit', '-am', 'main A');
    for (let i = 0; i < 100; i++) {
      const s = (await api('GET', `/api/tasks/${t.id}`)).state;
      if (s !== 'working' && s !== 'attention') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    const r = await raw('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true });
    expect(r.status, await r.text()).toBe(409);
    task = { id: t.id, workspaceId: t.workspaceId, path };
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

  it('タスク画面から「Workspace で直す」で入っても「* Unmerged path」が出ない', async () => {
    await page.goto(`${server.url}tasks/${encodeURIComponent(task.id)}?token=${TOKEN}`);
    await page.locator('.task-grid').waitFor({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Workspace で直す' }).click();
    await page.getByRole('button', { name: /へ Merge$/ }).waitFor();
    await settle(page);
    await page.waitForTimeout(1500);
    await dump('ENTER');
    expect(await page.locator('body').innerText()).not.toContain('Unmerged path');
  });

  it('「main 側」の札が >>>>>>> main の行にある', async () => {
    await page.locator('.monaco-editor .conflict-mark-main').first().waitFor();
    await page.waitForTimeout(1000);
    const r = await page.evaluate(() => {
      const nb = String.fromCharCode(160);
      const lines = Array.from(document.querySelectorAll('.monaco-editor .view-line')).map((l) => ({ el: l as HTMLElement, text: (l.textContent ?? '').split(nb).join(' ') }));
      const line = lines.find((l) => l.text.startsWith('>>>>>>> main'));
      const lab = Array.from(document.querySelectorAll('.monaco-editor .conflict-label')).find((e) => !e.classList.contains('task'));
      if (!line || !lab) return { error: 'missing', hasLine: !!line, hasLab: !!lab };
      const a = line.el.getBoundingClientRect();
      const b = lab.getBoundingClientRect();
      const mid = (b.top + b.bottom) / 2;
      return { lineTop: a.top, lineBottom: a.bottom, labelMid: mid, ok: mid >= a.top && mid <= a.bottom };
    });
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
  });

  it('Stage 前後で同じファイルが同じ 1 つの一覧内に留まり、群をまたいで動かない', async () => {
    // 操作の最中も 30ms ごとに a.txt の所在を見る（一瞬でも Stage 済み・未 Stage の群に現れたら動いたことになる）
    await page.evaluate(() => {
      const w = window as unknown as { __seen: string[][] };
      w.__seen = [];
      const where = () => {
        const out: string[] = [];
        for (const el of Array.from(document.querySelectorAll('[data-testid="conflict-guide"], .chg-section'))) {
          if ((el as HTMLElement).innerText.includes('a.txt')) out.push(el.getAttribute('data-testid') ?? (el.querySelector('.chg-group') as HTMLElement | null)?.innerText.split('\n')[0] ?? '?');
        }
        return out;
      };
      setInterval(() => w.__seen.push(where()), 30);
    });
    await page.locator('.conflict-actions button', { hasText: /^タスク側を使う$/ }).click();
    await page.keyboard.press('ControlOrMeta+s');
    await settle(page);
    await page.getByTestId('conflict-file').getByRole('button', { name: 'Stage', exact: true }).click();
    await settle(page);
    await page.waitForTimeout(1500);
    const seen = await page.evaluate(() => (window as unknown as { __seen: string[][] }).__seen);
    const kinds = new Set(seen.flat());
    console.log('SEEN', JSON.stringify([...kinds]), JSON.stringify(seen.filter((v, i) => i === 0 || JSON.stringify(v) !== JSON.stringify(seen[i - 1]))));
    expect([...kinds].filter((k) => k !== 'conflict-guide' && k !== '競合')).toEqual([]);
    // 解決・Stage 後の一覧は 1 つ（案内の一覧）だけ
    expect(await listsOf('a.txt')).toEqual(['conflict-guide']);
  });

  it('merge 確定後、見出しと左の欄に「停止」「入力待ち」が残らず、知らせは merge の確定を述べる', async () => {
    await page.getByLabel('Commit メッセージ').fill('Merge を確定する');
    await page.getByRole('button', { name: 'Merge を確定する' }).click();
    await expect.poll(async () => (await api('GET', `/api/tasks/${task.id}`)).conflictResolved, { timeout: 15000 }).toBe(true);
    await settle(page);
    await dump('COMMITTED');
    const toast = await page.locator('[role="status"], [role="alert"], .toast').allInnerTexts();
    console.log('TOASTS', JSON.stringify(toast));
    const head = await page.locator('.page-head, header, h1').allInnerTexts();
    const side = await page.locator('nav, aside, .sidebar').allInnerTexts();
    const shown = [...head, ...side].join('\n');
    expect(shown).not.toMatch(/停止|入力待ち/);
    expect(toast.join('\n')).not.toContain('Commit しました');
    expect(toast.join('\n')).toMatch(/Merge を確定/);
  });
});
