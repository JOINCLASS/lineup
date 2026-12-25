// r19 E3・D1・D4: Editor の競合の印の行（札と字の重なり・波線・⌘K の並び・ボタン間隔）
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';
import { settle } from './settle';

const TOKEN = 'e2e-editor-conflict-r19-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

type R = { l: number; r: number; t: number; b: number };

describe.skipIf(!browser)('e2e: Editor の競合の印の行 (r19)', () => {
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
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-marks-r19-')));
    repo = join(tmp, 'repo');
    mkdirSync(repo);
    git(repo, 'init', '-b', 'main');
    git(repo, 'config', 'user.email', 't@example.com');
    git(repo, 'config', 'user.name', 't');
    git(repo, 'config', 'commit.gpgsign', 'false');
    writeFileSync(join(repo, 'a.ts'), 'export const a = 1;\nexport const b = 2;\nexport const c = 3;\n');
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
    const t = await api('POST', '/api/tasks', { title: 'Rのタスク', prompt: 'x', kind: '調査', agentKind: 'gemini', model: 'm', baseBranch: 'main' });
    if (!t.workspaceId) throw new Error(JSON.stringify(t));
    const path = ((await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>).find((w) => w.id === t.workspaceId)!.path;
    writeFileSync(join(path, 'a.ts'), 'export const a = 1;\nexport const b = 20;\nexport const c = 3;\n');
    writeFileSync(join(repo, 'a.ts'), 'export const a = 1;\nexport const b = 21;\nexport const c = 3;\n');
    git(repo, 'commit', '-am', 'main');
    for (let i = 0; i < 100; i++) {
      const s = (await api('GET', `/api/tasks/${t.id}`)).state;
      if (s !== 'working' && s !== 'attention') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    const r = await raw('POST', `/api/tasks/${t.id}/complete`, { acknowledgeUnverified: true });
    expect(r.status, await r.text()).toBe(409);
    expect((await api('POST', `/api/tasks/${t.id}/conflict/prepare`)).files).toEqual(['a.ts']);
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();    page.setDefaultTimeout(20_000);
    await page.goto(`${server.url}workspaces/${encodeURIComponent(t.workspaceId)}?token=${TOKEN}`);
    await page.getByRole('button', { name: /へ Merge$/ }).waitFor();
    await settle(page);
    await page.getByTestId('group-conflict').locator('xpath=following-sibling::ul//button[contains(@class,"change-name")]').first().click();
    await page.locator('.monaco-editor .conflict-mark-task').first().waitFor();
    await page.waitForTimeout(3000); // 診断（波線）が付く時間
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  /** 印の行の字の矩形と、札（labelText を含む最も内側の要素）の矩形 */
  const rects = (mark: string, labelText: string) =>
    page.evaluate(
      ({ mark, labelText }) => {
        const line = Array.from(document.querySelectorAll('.monaco-editor .view-line')).find((l) => (l.textContent ?? '').split(String.fromCharCode(160)).join(' ').startsWith(mark));
        if (!line) return { error: 'no line' };
        const range = document.createRange();
        // 字だけ（札の span は含めない）: マークの文字を持つ末端の span
        const leaf = Array.from(line.querySelectorAll('span')).find((s) => s.children.length === 0 && !s.classList.contains('conflict-label') && (s.textContent ?? '').trim().length > 0)!;
        range.selectNodeContents(leaf);
        const t = range.getBoundingClientRect();
        const cands = Array.from(document.querySelectorAll('.monaco-editor *')).filter((e) => e.classList.contains('conflict-label') && e.classList.contains(labelText));
        const lab = cands[0]?.getBoundingClientRect();
        return { text: { l: t.left, r: t.right, t: t.top, b: t.bottom }, label: lab ? { l: lab.left, r: lab.right, t: lab.top, b: lab.bottom } : null };
      },
      { mark, labelText },
    ) as Promise<{ text: R; label: R | null }>;
  const overlap = (a: R, b: R) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;

  it('札の矩形が <<<<<<< HEAD の字の矩形と重ならない', async () => {
    const r = await rects('<<<<<<< HEAD', 'task');
    expect(r.label, JSON.stringify(r)).toBeTruthy();
    expect(overlap(r.text, r.label!), JSON.stringify(r)).toBe(false);
  });

  it('札の矩形が >>>>>>> main の字の矩形と重ならない', async () => {
    const r = await rects('>>>>>>> main', 'main');
    expect(r.label, JSON.stringify(r)).toBeTruthy();
    expect(overlap(r.text, r.label!), JSON.stringify(r)).toBe(false);
  });

  it('印の行に赤い波線の装飾が無い', async () => {
    expect(await page.locator('.monaco-editor .squiggly-error').count()).toBe(0);
  });

  it('⌘K で一致した競合のコマンドが「で開始」系より前に並ぶ', async () => {
    await page.locator('.monaco-editor .view-lines').first().click();
    await page.keyboard.press('Meta+k');
    const input = page.getByRole('combobox');
    await input.waitFor();
    await input.fill('タスク側');
    const labels = await page.locator('#cmdk-list [role="option"] .label').allInnerTexts();
    const iConf = labels.findIndex((l) => l.includes('競合: タスク側を使う'));
    const iStart = labels.findIndex((l) => l.includes('で開始'));
    expect(iConf, labels.join('|')).toBeGreaterThanOrEqual(0);
    expect(iStart, labels.join('|')).toBeGreaterThan(iConf);
    await page.keyboard.press('Escape');
  });

  it('競合のボタンの間が 4px である', async () => {
    const gaps = await page.evaluate(() => {
      const bs = Array.from(document.querySelectorAll('.conflict-actions button')).map((b) => b.getBoundingClientRect());
      return bs.slice(1).map((r, i) => r.left - bs[i].right);
    });
    expect(gaps.length).toBe(2);
    for (const g of gaps) expect(Math.round(g)).toBe(4);
  });
});
