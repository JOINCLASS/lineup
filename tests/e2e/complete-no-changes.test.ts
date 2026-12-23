// R2 e2e: 変更 0 のタスクを、上部の帯・⋯メニュー・⌘K の 3 か所から、確認を経て完了にできる
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';
import { settle } from './settle';

const sh = promisify(execFile);
const TOKEN = 'complete-nochg-token-0123456789';

async function launchChrome(): Promise<Browser | null> {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 });
  } catch {
    return null;
  }
}
const browser = await launchChrome();
const git = (cwd: string, ...args: string[]) => sh('git', args, { cwd }).then((r) => r.stdout.trim());

describe.skipIf(!browser)('e2e: 変更 0 のタスクの完了', () => {
  let tmp: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const headers = { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' };
  const api = async <T = any>(method: string, path: string, body?: unknown): Promise<T> => {
    const res = await fetch(`${server.url}${path.replace(/^\//, '')}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return (await res.json()) as T;
  };
  const status = async (id: string) => (await api<any>('GET', `/api/tasks/${id}`)).status as string;

  async function newTask(title: string): Promise<string> {
    const t = await api<{ id: string }>('POST', '/api/tasks', { title, prompt: 'do it', kind: '調査', baseBranch: 'main', verifyCommand: '', agentKind: 'claude', model: 'm' });
    await page.goto(`${server.url}tasks/${t.id}?token=${TOKEN}`);
    await settle(page);
    // Agent がすぐ終わると停止の帯にまとまる。どちらの帯でも右に「完了にする」がある
    await page.locator('.band').getByRole('button', { name: '完了にする' }).waitFor();
    return t.id;
  }
  const confirmDialog = async () => {
    const d = page.getByRole('alertdialog');
    await d.waitFor();
    expect(await d.innerText()).toContain('変更なしで完了にしますか');
    return d;
  };
  /** 取り消すと完了にならず、承認すると完了になる */
  async function cancelThenApprove(id: string, open: () => Promise<void>) {
    await open();
    let d = await confirmDialog();
    await d.getByRole('button', { name: /キャンセル/ }).click();
    await d.waitFor({ state: 'detached' });
    await new Promise((r) => setTimeout(r, 800));
    expect(await status(id)).toBe('active');
    await open();
    d = await confirmDialog();
    await d.getByRole('button', { name: '完了にする' }).click();
    await expect.poll(() => status(id), { timeout: 20_000 }).toBe('completed');
  }

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-nochg-')));
    const repo = join(tmp, 'repo');
    mkdirSync(repo);
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'userconfig');
    await git(repo, 'init', '-q', '-b', 'main');
    await git(repo, 'config', 'user.email', 'e2e@example.com');
    await git(repo, 'config', 'user.name', 'e2e');
    writeFileSync(join(repo, 'README.md'), '# e2e\n');
    writeFileSync(
      join(repo, 'workbench.config.json'),
      JSON.stringify({ agents: [{ id: 'claude', label: 'Fake Claude', command: 'sh', args: ['-c', 'exit 0'], promptMode: 'immediate' }], allowCustomModel: true }, null, 2),
    );
    await git(repo, 'add', '-A');
    await git(repo, 'commit', '-q', '-m', 'init');
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo, port: 0, token: TOKEN, webRoot });
    const st = await api<{ required: boolean; approved: boolean; hash: string | null }>('GET', '/api/config-trust');
    if (st.required && !st.approved) await api('POST', '/api/config-trust', { hash: st.hash });
    ctx = await browser!.newContext({ viewport: { width: 1400, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) await rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  it('上部の帯に「完了にする」が出て、確認を経て完了になる。取り消すと完了にならない', async () => {
    const id = await newTask('帯から完了');
    const btn = page.locator('.band').getByRole('button', { name: '完了にする' });
    await cancelThenApprove(id, () => btn.click());
  });

  it('⋯メニューから、確認を経て完了にできる。取り消すと完了にならない', async () => {
    const id = await newTask('メニューから完了');
    await cancelThenApprove(id, async () => {
      await page.getByRole('button', { name: 'その他' }).click();
      await page.getByRole('menuitem', { name: '完了にする' }).click();
    });
  });

  it('⌘K から、確認を経て完了にできる。取り消すと完了にならない', async () => {
    const id = await newTask('⌘K から完了');
    await cancelThenApprove(id, async () => {
      await page.keyboard.press('Meta+k');
      await page.getByRole('option', { name: /完了にする/ }).click();
    });
  });
});
