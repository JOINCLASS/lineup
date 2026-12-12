// T9: 失敗 → 右下のトースト → 作業場バーのボタンが押せる、を本物の Chrome・実サーバーで通す。
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';

const sh = promisify(execFile);
const TOKEN = 'toast-token-0123456789';

async function launchChrome(): Promise<Browser | null> {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 });
  } catch {
    return null;
  }
}
const browser = await launchChrome();
const git = (cwd: string, ...args: string[]) => sh('git', args, { cwd }).then((r) => r.stdout.trim());

describe.skipIf(!browser)('e2e: 失敗のトーストと作業場バー', () => {
  let tmp: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  let wsId: string;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const headers = { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-toast-')));
    const repo = join(tmp, 'repo');
    mkdirSync(repo);
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'userconfig');
    await git(repo, 'init', '-q', '-b', 'main');
    await git(repo, 'config', 'user.email', 'e2e@example.com');
    await git(repo, 'config', 'user.name', 'e2e');
    writeFileSync(join(repo, 'README.md'), '# e2e\n');
    await git(repo, 'add', '-A');
    await git(repo, 'commit', '-q', '-m', 'init');
    const webRoot = join(tmp, 'web');
    await sh(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'build', '--outDir', webRoot, '--emptyOutDir'], { cwd: resolve('.'), maxBuffer: 64 * 1024 * 1024 });
    server = await startServer({ repo, port: 0, token: TOKEN, webRoot });
    const res = await fetch(`${server.url}api/workspaces`, { method: 'POST', headers, body: JSON.stringify({ branch: 'feature-toast' }) });
    wsId = ((await res.json()) as { id: string }).id;
    ctx = await browser!.newContext({ viewport: { width: 1400, height: 900 } });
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

  it('API の失敗で右下にトーストが出て、詳細は既定で閉じ、バーのボタンが押せる', async () => {
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.getByRole('button', { name: '＋作業場' }).waitFor();
    await page.route('**/api/repo', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"boom"}' }));
    await page.goto(`${server.url}workspaces/${encodeURIComponent(wsId)}`);
    const toast = page.locator('.toast.error').first();
    await toast.waitFor();
    expect(await toast.innerText()).toMatch(/[ぁ-んァ-ン一-龥]/);

    const details = toast.locator('details');
    expect(await details.evaluate((d) => (d as HTMLDetailsElement).open)).toBe(false);
    await details.locator('summary').click();
    expect(await details.evaluate((d) => (d as HTMLDetailsElement).open)).toBe(true);

    const vp = page.viewportSize()!;
    const t = (await toast.boundingBox())!;
    expect(t.x + t.width / 2).toBeGreaterThan(vp.width / 2);
    expect(t.y + t.height / 2).toBeGreaterThan(vp.height / 2);

    for (const name of ['検索', '設定']) {
      const btn = page.locator('.ws-bar').getByRole('button', { name, exact: true });
      const b = (await btn.boundingBox())!;
      const overlap = b.x < t.x + t.width && b.x + b.width > t.x && b.y < t.y + t.height && b.y + b.height > t.y;
      expect(overlap, `${name} がトーストと交差`).toBe(false);
      const hitsButton = await btn.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return el === top || el.contains(top);
      });
      expect(hitsButton, `${name} が覆われている`).toBe(true);
    }
    // 作業場バーに「比較」ボタンが無い
    expect(await page.locator('.ws-bar').getByRole('button', { name: '比較', exact: true }).count()).toBe(0);
    expect(await page.getByText('並列で試す').count()).toBe(0);
  }, 120_000);

  it('ダッシュボード・作業場・旧 URL の画面に「並列で試す」「比較」「試行」が出ない', async () => {
    const urls = ['', `workspaces/${encodeURIComponent(wsId)}`, 'runs', 'runs/r1', 'compare?left=a&right=b'];
    for (const u of urls) {
      await page.unroute('**/api/repo').catch(() => undefined);
      await page.goto(`${server.url}${u}${u.includes('?') ? '&' : '?'}token=${TOKEN}`);
      await page.getByRole('button', { name: '＋作業場' }).waitFor();
      await page.waitForTimeout(300);
      const text = await page.locator('body').innerText();
      for (const word of ['並列で試す', '比較', '試行']) expect(text, `${u || '/'} に ${word}`).not.toContain(word);
    }
  }, 120_000);
});
