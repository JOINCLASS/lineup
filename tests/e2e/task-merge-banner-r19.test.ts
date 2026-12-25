// 第5版W3b FR-6 (D5・E7・E8・E9): タスク画面の merge の途中と解消後の帯・primary と小さな指摘
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { meaningfulLine } from '../../src/shared/task';
import { versionTitle } from '../../src/web/components/AgentsView';
import { draftMessage, ownChangedFiles } from '../../src/web/gitPanelState';
import { buildWeb } from './buildWeb';
import { settle } from './settle';

const TOKEN = 'e2e-task-merge-banner-r19-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe('小さな指摘（E7・E8・E9）', () => {
  it('版が取れている Agent の「不明」に理由の title が付く', () => {
    expect(versionTitle('claude code (build abc)', null)).toContain('abc');
    expect(versionTitle('mystery', null)).toMatch(/版/);
    expect(versionTitle(null, null)).toBeUndefined();
  });

  it('再起動で止まった帯の 2 行目に「? for shortcuts」が出ない', () => {
    expect(meaningfulLine(['error: 落ちました', '? for shortcuts'])).toBe('error: 落ちました');
    expect(meaningfulLine(['? for shortcuts'])).toBe('');
    expect(meaningfulLine(['hello', '  ? for shortcuts   '])).toBe('hello');
  });

  it('Merge の確定の下書きの「変えたファイル」に main 側から入ったファイルが含まれない', () => {
    const staged = [{ path: 'src/own.ts', status: 'M' }, { path: 'src/from-main.ts', status: 'M' }];
    const own = [{ path: 'src/own.ts', status: 'M' }];
    const d = draftMessage('題', ownChangedFiles(staged, own));
    expect(d).toContain('src/own.ts');
    expect(d).not.toContain('from-main');
    expect(ownChangedFiles(staged, undefined)).toEqual(staged);
  });
});

describe.skipIf(!browser)('e2e: タスク画面の merge の途中と解消後（見本 demo-01）', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  let wsPath: string;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const git = (...a: string[]) => execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', ...a], { cwd: wsPath, encoding: 'utf8' });
  const open = async () => {
    await page.goto(`${server.url}tasks/demo-01?token=${TOKEN}`);
    await page.locator('.task-head').waitFor();
    await settle(page);
  };
  const primaries = async () => (await page.locator('.task-head .btn.primary, .band .btn.primary').allInnerTexts()).map((s) => s.trim());

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-r19-banner-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    wsPath = demo.workspaces['demo-01'].path;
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

  it('merge の途中: 帯は 1 本「Workspace で競合を直しています（残り 2 ファイル）」、primary は「Workspace を開く」', async () => {
    await open();
    expect(await page.locator('.band').count()).toBe(1);
    const band = await page.locator('.band').innerText();
    expect(band).toContain('Workspace で競合を直しています（残り 2 ファイル）');
    expect(await primaries()).toEqual(['Workspace を開く']);
  });

  it('merge の解消後: 帯は 1 本「競合を直しました。main へ Merge できます」、primary は「もう一度 Merge」', async () => {
    writeFileSync(join(wsPath, 'src/router.ts'), 'export const router = 1;\n');
    writeFileSync(join(wsPath, 'src/app.ts'), 'export const app = 1;\n');
    git('add', 'src/router.ts', 'src/app.ts');
    git('commit', '-m', 'Merge main');
    await open();
    await page.getByRole('button', { name: 'もう一度 Merge' }).waitFor();
    expect(await page.locator('.band').count()).toBe(1);
    expect(await page.locator('.band').innerText()).toContain('競合を直しました。main へ Merge できます');
    expect(await primaries()).toEqual(['もう一度 Merge']);
  }, 90_000);
});
