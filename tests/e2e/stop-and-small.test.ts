// 第5版Q4 T1: Agent 停止の確認・stoppedBy の記録・停止表示・最後の出力の 1 行化・作業時間 ≤ 経過時間
// 実 PTY（sh）の擬似 Agent と実 Chrome で通す。Chrome が無い環境では skip。
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';
import { settle } from './settle';

const sh = promisify(execFile);
const TOKEN = 'stop-token-0123456789';

async function launchChrome(): Promise<Browser | null> {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 });
  } catch {
    return null;
  }
}
const browser = await launchChrome();
const git = (cwd: string, ...args: string[]) => sh('git', args, { cwd }).then((r) => r.stdout.trim());

describe.skipIf(!browser)('e2e: Agent の停止（確認・記録・表示）', () => {
  let tmp: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  let stoppedId = '';
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const headers = { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' };
  const api = async <T = any>(method: string, path: string, body?: unknown): Promise<T> => {
    const res = await fetch(`${server.url}${path.replace(/^\//, '')}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return (await res.json()) as T;
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-stop-')));
    const repo = join(tmp, 'repo');
    mkdirSync(repo);
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'userconfig');
    await git(repo, 'init', '-q', '-b', 'main');
    await git(repo, 'config', 'user.email', 'e2e@example.com');
    await git(repo, 'config', 'user.name', 'e2e');
    writeFileSync(join(repo, 'README.md'), '# e2e\n');
    // 進捗を \r で上書きして出し続ける擬似 Agent
    const script = 'printf "step 10%%\\rstep 50%%\\rfinal-line\\n"; sleep 300';
    writeFileSync(
      join(repo, 'workbench.config.json'),
      JSON.stringify({ agents: [{ id: 'claude', label: 'Fake Claude', command: 'sh', args: ['-c', script], promptMode: 'immediate' }], allowCustomModel: true, verifyCommands: ['true'] }, null, 2),
    );
    await git(repo, 'add', '-A');
    await git(repo, 'commit', '-q', '-m', 'init');
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1400, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) await rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  it('停止は確認ダイアログ経由。キャンセルでは止まらず、承認で止まって stoppedBy:user が残る', async () => {
    const st = await api<{ required: boolean; approved: boolean; hash: string | null }>('GET', '/api/config-trust');
    if (st.required && !st.approved) await api('POST', '/api/config-trust', { hash: st.hash });
    const t = await api<{ id: string }>('POST', '/api/tasks', { title: '停止の確認', prompt: 'do it', kind: '調査', baseBranch: 'main', verifyCommand: '', agentKind: 'claude', model: 'm' });
    const state = async () => (await api<any>('GET', `/api/tasks/${t.id}`)).state as string;
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline && (await api<any>('GET', `/api/tasks/${t.id}`)).agentId === undefined) await new Promise((r) => setTimeout(r, 200));

    await page.goto(`${server.url}tasks/${t.id}?token=${TOKEN}`);
    await settle(page);
    const openStop = async () => {
      await page.getByRole('button', { name: 'その他' }).click();
      await page.getByRole('menuitem', { name: 'Agent を停止' }).click();
      await page.getByRole('alertdialog').waitFor();
    };

    // キャンセル: ダイアログは出るが止まらない
    await openStop();
    await page.getByRole('alertdialog').getByRole('button', { name: /キャンセル/ }).click();
    await page.getByRole('alertdialog').waitFor({ state: 'detached' });
    await new Promise((r) => setTimeout(r, 800));
    expect(await state()).not.toBe('stopped');
    expect((await api<any[]>('GET', '/api/agents')).some((a) => a.status !== 'exited')).toBe(true);

    // 承認: 止まる
    await openStop();
    await page.getByRole('alertdialog').getByRole('button', { name: '停止する' }).click();
    await page.locator('.band.stopped').waitFor();

    // stoppedBy が残る。終了コード 0 とは出さない
    // 帯は Agent の終了の知らせで先に出て、stoppedBy はタスクの記録の更新で後から届く（負荷が高いと間が空く）
    await expect.poll(() => page.locator('.band.stopped').innerText(), { timeout: 15_000 }).toContain('停止しました（あなたが止めた）');
    const band = await page.locator('.band.stopped').innerText();
    expect(band).not.toContain('終了コード');
    expect((await api<any>('GET', `/api/tasks/${t.id}`)).stoppedBy).toBe('user');

    // 最後の出力は \r の最後の部分だけが 1 行
    const out = page.locator('.last-output');
    const text = await out.innerText();
    expect(text).toContain('final-line');
    expect(text).not.toContain('step 10%');
    expect(text).not.toContain('step 50%');
    expect(text.split('\n').filter((l) => l.includes('final-line'))).toEqual(['final-line']);
    expect(await out.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);

    // 作業時間 ≤ 経過時間
    const row = (await api<any[]>('GET', '/api/tasks')).find((r) => r.id === t.id);
    expect(row.workMs).toBeLessThanOrEqual(Date.now() - Date.parse(row.createdAt));
    stoppedId = t.id;
  }, 120_000);

  it('変更 0 のとき、タスク画面と Workspace の Merge が disabled', async () => {
    const t = await api<any>('GET', `/api/tasks/${stoppedId}`);
    await page.goto(`${server.url}tasks/${stoppedId}?token=${TOKEN}`);
    await settle(page);
    const merge = page.locator('.head-actions').getByRole('button', { name: 'Merge', exact: true });
    await merge.waitFor();
    expect(await merge.isDisabled()).toBe(true);
    await page.goto(`${server.url}workspaces/${encodeURIComponent(t.workspaceId)}?token=${TOKEN}`);
    await settle(page);
    const wsMerge = page.locator('.merge-btn');
    await wsMerge.waitFor();
    expect(await wsMerge.isDisabled()).toBe(true);
    // タスクの Workspace に方式の切り替えは無い
    expect(await page.getByRole('radiogroup', { name: 'Merge の方式' }).count()).toBe(0);
  }, 60_000);

  it('確認ダイアログを閉じた後、フォーカスは押したボタンへ戻る', async () => {
    await page.goto(`${server.url}tasks/${stoppedId}?token=${TOKEN}`);
    await settle(page);
    const discard = page.locator('.head-actions').getByRole('button', { name: 'Discard', exact: true });
    await discard.click();
    await page.getByRole('alertdialog').waitFor();
    await page.getByRole('alertdialog').getByRole('button', { name: /キャンセル/ }).click();
    await page.getByRole('alertdialog').waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Discard').catch(async (e) => { throw new Error(`${e.message} active=${await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 200))}`); });
    expect(await page.evaluate(() => document.activeElement?.textContent?.trim())).toBe('Discard');
  }, 60_000);
});

describe.skipIf(!browser)('e2e: 幅 1024 のホームでモデル名が切れない', () => {
  let tmp: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;
  const TOKEN2 = 'stop-home-token-0123456789';

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-small-')));
    const demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN2, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1024, height: 700 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (prevFlag === undefined) delete process.env.LINEUP_DEMO_AGENTS;
    else process.env.LINEUP_DEMO_AGENTS = prevFlag;
    if (tmp) await rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  it('モデル名の要素は scrollWidth <= clientWidth（Agent 名は省く）', async () => {
    await page.goto(`${server.url}?token=${TOKEN2}`);
    await page.locator('.row[data-id]').first().waitFor();
    // 第5版U U7（N139）: 1024 では Agent 名を残し、モデル名を省く。Agent 名は切れない
    const r = await page.evaluate(() => {
      const names = Array.from(document.querySelectorAll<HTMLElement>('.row .cell.agent b'));
      const models = Array.from(document.querySelectorAll<HTMLElement>('.row .cell.agent .agent-model'));
      return { n: names.length, bad: names.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent), model: models.every((e) => e.offsetWidth === 0) };
    });
    expect(r.n).toBeGreaterThan(0);
    expect(r.bad).toEqual([]);
    expect(r.model).toBe(true);
  }, 60_000);
});

afterAll(async () => {
  await browser?.close().catch(() => undefined);
});
