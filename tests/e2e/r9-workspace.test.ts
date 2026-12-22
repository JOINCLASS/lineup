// 第5版T T5: Workspace と画面の残り（r9 N132・N136・N130・N131、r15 上位7）
// ⌘K の Esc 後のフォーカス・1024 幅の Editor 560px・停止確認の本文・骨組みの余白・2 度目の 409 の帯内表示
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';
import { settle } from './settle';

const TOKEN = 'e2e-r9-workspace-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: r9 Workspace の残り', () => {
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
  const wsUrl = () => `${server.url}workspaces/${encodeURIComponent(task.workspaceId)}?token=${TOKEN}`;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-r9-ws-')));
    repo = join(tmp, 'repo');
    mkdirSync(repo);
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'user.email', 't@example.com');
    git(repo, 'config', 'user.name', 't');
    git(repo, 'config', 'commit.gpgsign', 'false');
    writeFileSync(join(repo, 'f.txt'), 'one\ntwo\nthree\n');
    writeFileSync(join(repo, 'big.txt'), Array.from({ length: 60 }, (_, i) => `line ${i}`).join('\n') + '\n');
    writeFileSync(
      join(repo, 'workbench.config.json'),
      JSON.stringify({ agents: [{ id: 'gemini', label: 'Fake', command: 'sh', args: ['-c', 'sleep 300'], promptMode: 'immediate' }], allowCustomModel: true }),
    );
    git(repo, 'add', '.');
    git(repo, 'commit', '-m', 'init');
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'user');
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo, port: 0, token: TOKEN, webRoot });
    const st = await api('GET', '/api/config-trust');
    if (st.required && !st.approved) await api('POST', '/api/config-trust', { hash: st.hash });
    task = await api('POST', '/api/tasks', { title: 'Rのタスク', prompt: 'x', kind: '調査', agentKind: 'gemini', model: 'm', baseBranch: 'main' });
    if (!task.workspaceId) throw new Error(JSON.stringify(task));
    wsPath = ((await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>).find((w) => w.id === task.workspaceId)!.path;
    // Stage 済みの大きな素の diff（60 行すべて書き換え）
    writeFileSync(join(wsPath, 'big.txt'), Array.from({ length: 60 }, (_, i) => `changed ${i}`).join('\n') + '\n');
    git(wsPath, 'add', 'big.txt');
    ctx = await browser!.newContext({ viewport: { width: 1024, height: 700 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) await rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  it('N132: ⌘K を Esc で閉じると、開く前にフォーカスのあった要素へ戻る', async () => {
    await page.goto(`${server.url}tasks/${task.id}?token=${TOKEN}`);
    await settle(page);
    const trigger = page.locator('.head-actions').getByRole('button').first();
    await trigger.waitFor();
    await trigger.focus();
    await trigger.evaluate((e) => e.setAttribute('data-focus-origin', '1'));
    await page.keyboard.press('ControlOrMeta+k');
    await page.getByRole('dialog', { name: 'コマンド' }).waitFor();
    await page.keyboard.type('ログ');
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: 'コマンド' }).waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.activeElement?.getAttribute('data-focus-origin') === '1');
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
  }, 60_000);

  it('N136: 幅 1024 の Workspace で Editor が 560px 以上。Stage 済みの素の diff が Editor の下半分を占めない', async () => {
    await page.goto(wsUrl());
    await page.locator('.hunk-panel').waitFor();
    await settle(page);
    const m = await page.evaluate(() => {
      const ed = document.querySelector('.editor-area')!.getBoundingClientRect();
      const hp = document.querySelector('.hunk-panel')!.getBoundingClientRect();
      return { w: ed.width, h: ed.height, hp: hp.height };
    });
    expect(m.w).toBeGreaterThanOrEqual(560);
    expect(m.hp).toBeLessThan(m.h / 2);
  }, 60_000);

  it('N130: 停止の確認の本文は見出しと別の文で、何が止まり何が残るかを述べる', async () => {
    await page.goto(wsUrl());
    await settle(page);
    await page.locator('.agent-tabs .tab-dot').first().waitFor();
    await page.locator('.agent-tabs button[aria-label="停止"]').first().click({ force: true });
    const d = page.getByRole('alertdialog');
    await d.waitFor();
    const title = (await d.getByRole('heading').first().innerText()).trim();
    const body = (await d.locator('p').first().innerText()).trim();
    expect(title).toContain('停止');
    expect(body).not.toContain(title.replace(/しますか$/, ''));
    expect(body).toMatch(/止まり|中断/);
    expect(body).toMatch(/残る|残り/);
    await d.getByRole('button', { name: /キャンセル/ }).click();
  }, 60_000);

  it('N131: 読み込み中の骨組みが欄の左右の余白の内側に収まる', async () => {
    const delay = async (r: import('playwright-core').Route) => { await new Promise((ok) => setTimeout(ok, 2500)); await r.continue().catch(() => undefined); };
    await page.route('**/api/workspaces/*/changes*', delay);
    await page.route('**/api/workspaces/*/tree*', delay);
    await page.goto(wsUrl());
    await page.locator('.chg-skeleton .skeleton').first().waitFor();
    const r = await page.evaluate(() => {
      const col = document.querySelector('.changes-col')!.getBoundingClientRect();
      return Array.from(document.querySelectorAll('.chg-skeleton .skeleton')).map((e) => {
        const b = e.getBoundingClientRect();
        return { l: b.left - col.left, r: col.right - b.right };
      });
    });
    expect(r.length).toBeGreaterThan(0);
    for (const x of r) {
      expect(x.l).toBeGreaterThanOrEqual(8);
      expect(x.r).toBeGreaterThanOrEqual(8);
    }
    await page.unroute('**/api/workspaces/*/changes*', delay);
    await page.unroute('**/api/workspaces/*/tree*', delay);
  }, 60_000);

  it('r15 上位7: 競合の帯が出ているとき、2 度目の 409 の文は帯の中に入り、枠の無い文は出ない', async () => {
    for (const a of (await api('GET', '/api/agents')) as Array<{ id: string; status: string }>) if (a.status !== 'exited') await api('POST', `/api/agents/${a.id}/stop`, {});
    // 競合のタスクを作る（main と Workspace が同じ行を変える）
    writeFileSync(join(wsPath, 'f.txt'), 'one\nD-line\nthree\n');
    git(wsPath, 'add', 'f.txt');
    git(wsPath, 'commit', '-m', 'D');
    writeFileSync(join(repo, 'f.txt'), 'one\nA-line\nthree\n');
    git(repo, 'commit', '-am', 'A');
    for (let i = 0; i < 100; i++) {
      const s = (await api('GET', `/api/tasks/${task.id}`)).state;
      if (s !== 'working' && s !== 'attention') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    const first = await fetch(`${server.url}api/tasks/${task.id}/complete`, { method: 'POST', headers, body: JSON.stringify({ acknowledgeUnverified: true }) });
    expect(first.status).toBe(409);
    // 「Agent に直させる」と同じく、競合を解消して Commit する。そのあと main が進む
    expect((await api('POST', `/api/tasks/${task.id}/conflict/prepare`)).files).toEqual(['f.txt']);
    writeFileSync(join(wsPath, 'f.txt'), 'one\nresolved\nthree\n');
    git(wsPath, 'add', 'f.txt');
    git(wsPath, 'commit', '-m', 'resolve');
    writeFileSync(join(repo, 'f.txt'), 'one\nB-line\nthree\n');
    git(repo, 'commit', '-am', 'B');
    // 2 度目の Merge は本物の 409。帯が出るので、文は帯の中に入る
    await page.goto(`${server.url}tasks/${task.id}?token=${TOKEN}`);
    await settle(page);
    await page.locator('.head-actions').getByRole('button', { name: /Merge/ }).first().click();
    const dlg = page.getByRole('alertdialog');
    if (await dlg.waitFor({ timeout: 3000 }).then(() => true, () => false)) await dlg.getByRole('button', { name: /^(Merge する|もう一度 Merge|検証せずに Merge)/ }).click();
    await page.locator('.band.conflict').waitFor();
    await page.getByText(/Base branch と競合しています/).first().waitFor();
    const where = await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll('*')).filter((e) => e.children.length === 0 && /Base branch と競合しています/.test(e.textContent ?? ''))[0];
      return { inBand: !!el?.closest('.band.conflict'), outside: Array.from(document.querySelectorAll('p.error')).length };
    });
    expect(where.inBand).toBe(true);
    expect(where.outside).toBe(0);
  }, 90_000);
});
