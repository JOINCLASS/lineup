// 第5版Q Q0b: Workspace の Commit メッセージ欄が複数行 textarea（⌘↵ で Commit・件名 72 文字超の警告・下書き）
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-commit-message-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: Commit メッセージ欄', () => {
  let tmp: string;
  let repo: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  let seq = 0;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const api = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${server.url}${path.slice(1)}`, { method, headers: { 'x-workbench': '1', authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return (await r.json()) as any;
  };
  /** タスクの Workspace を作り、ファイルを 1 つ書いて Stage する */
  const makeTask = async (prompt: string) => {
    const n = ++seq;
    const t = await api('POST', '/api/tasks', { title: `件名のタスク${n}`, prompt, kind: '調査', agentKind: 'gemini', model: 'm', baseBranch: 'main' });
    if (!t.workspaceId) throw new Error(JSON.stringify(t));
    const ws = (await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>;
    const path = ws.find((w) => w.id === t.workspaceId)!.path;
    mkdirSync(join(path, 'src'), { recursive: true });
    writeFileSync(join(path, 'src', `f${n}.ts`), 'x\n');
    await api('POST', `/api/workspaces/${t.workspaceId}/stage`, { files: [`src/f${n}.ts`] });
    return { ...(t as { id: string; workspaceId: string; title: string }), path, file: `src/f${n}.ts` };
  };
  // 同時に動かせるタスクは 4 件までなので、Commit しないテストは 1 つの Workspace を共有する
  let shared: Awaited<ReturnType<typeof makeTask>> | undefined;
  const sharedTask = async () => (shared ??= await makeTask('指示'));
  const open = async (wsId: string) => {
    await page.goto(`${server.url}workspaces/${encodeURIComponent(wsId)}?token=${TOKEN}`);
    await page.locator('.commit-box').waitFor();
  };
  const field = () => page.getByLabel('Commit メッセージ');
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-commit-msg-')));
    repo = join(tmp, 'repo');
    mkdirSync(repo);
    const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
    g('init', '-b', 'main');
    g('config', 'user.email', 't@example.com');
    g('config', 'user.name', 't');
    g('config', 'commit.gpgsign', 'false');
    writeFileSync(join(repo, 'README.md'), 'hi\n');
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

  it('欄は textarea で、3 行入力＋⌘↵ で 3 行が git log に残る', async () => {
    const t = await makeTask('指示');
    await open(t.workspaceId);
    expect(await field().evaluate((el) => el.tagName)).toBe('TEXTAREA');
    await field().click();
    await page.keyboard.type('一行目');
    await page.keyboard.press('Enter');
    await page.keyboard.type('二行目');
    await page.keyboard.press('Enter');
    await page.keyboard.type('三行目');
    await page.keyboard.press('Meta+Enter');
    await page.waitForFunction(() => !document.querySelector('.commit-box textarea') || (document.querySelector('.commit-box textarea') as HTMLTextAreaElement).value === '');
    expect(git(t.path, 'log', '-1', '--format=%B').trimEnd()).toBe('一行目\n二行目\n三行目');
  });

  it('Enter 単独では Commit されず改行になる', async () => {
    const t = await sharedTask();
    await open(t.workspaceId);
    const before = git(t.path, 'rev-list', '--count', 'HEAD').trim();
    await field().click();
    await page.keyboard.type('a');
    await page.keyboard.press('Enter');
    await page.keyboard.type('b');
    await page.waitForTimeout(400);
    expect(git(t.path, 'rev-list', '--count', 'HEAD').trim()).toBe(before);
    expect(await field().inputValue()).toBe('a\nb');
  });

  it('73 文字の件名で文字数が橙色で出る（72 文字では出ない）', async () => {
    const t = await sharedTask();
    await open(t.workspaceId);
    await field().fill('x'.repeat(72));
    expect(await page.getByTestId('subject-count').count()).toBe(0);
    await field().fill('x'.repeat(73) + '\n\n本文');
    const c = page.getByTestId('subject-count');
    await c.waitFor();
    expect(await c.textContent()).toContain('73');
    const [color, attn] = await page.evaluate(() => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--status-attention)';
      document.body.append(probe);
      const want = getComputedStyle(probe).color;
      probe.remove();
      return [getComputedStyle(document.querySelector('[data-testid="subject-count"]')!).color, want];
    });
    expect(color).toBe(attn);
  });

  it('字数表示は欄の外の下にあり、本文に重ならない', async () => {
    const t = await sharedTask();
    await open(t.workspaceId);
    await field().fill('x'.repeat(80) + '\n\n本文');
    await page.getByTestId('subject-count').waitFor();
    const m = await page.evaluate(() => {
      const ta = document.querySelector('.commit-box textarea')!.getBoundingClientRect();
      const c = document.querySelector('[data-testid="subject-count"]')!.getBoundingClientRect();
      return { below: c.top >= ta.bottom - 0.5, overlap: c.left < ta.right && c.right > ta.left && c.top < ta.bottom && c.bottom > ta.top };
    });
    expect(m.below).toBe(true);
    expect(m.overlap).toBe(false);
  });

  it('日本語を幅 2 で数えて件名の警告が出る（36 文字は出ず 37 文字で出る）', async () => {
    const t = await sharedTask();
    await open(t.workspaceId);
    await field().fill('あ'.repeat(36));
    expect(await page.getByTestId('subject-count').count()).toBe(0);
    await field().fill('あ'.repeat(37));
    const c = page.getByTestId('subject-count');
    await c.waitFor();
    expect(await c.textContent()).toContain('74');
  });

  it('欄の幅が変更欄いっぱいになる', async () => {
    const t = await sharedTask();
    await page.setViewportSize({ width: 1440, height: 900 });
    await open(t.workspaceId);
    const m = await page.evaluate(() => {
      const box = document.querySelector('.commit-box') as HTMLElement;
      const cs = getComputedStyle(box);
      const inner = box.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      return { inner, w: document.querySelector('.commit-box textarea')!.getBoundingClientRect().width };
    });
    expect(Math.abs(m.w - m.inner)).toBeLessThanOrEqual(1);
  });

  it('書きかけが Workspace ごとに保存され、再読み込み後も残る', async () => {
    const a = await sharedTask();
    const b = await makeTask('別の指示');
    await open(a.workspaceId);
    await field().fill('Aの書きかけ');
    await open(b.workspaceId);
    expect(await field().inputValue()).toBe('');
    await field().fill('Bの書きかけ');
    await page.reload();
    await page.locator('.commit-box').waitFor();
    expect(await field().inputValue()).toBe('Bの書きかけ');
    await open(a.workspaceId);
    expect(await field().inputValue()).toBe('Aの書きかけ');
    await field().fill('');
  });

  it('「下書き」で題名と Stage 済みファイル名が入り、指示の写しは入らない', async () => {
    const t = await makeTask('元の指示です');
    await open(t.workspaceId);
    await page.getByRole('button', { name: '下書き' }).click();
    await page.waitForFunction(() => (document.querySelector('.commit-box textarea') as HTMLTextAreaElement | null)?.value.length);
    const v = await field().inputValue();
    expect(v.split('\n')[0]).toBe(t.title);
    expect(v).toContain(t.file);
    expect(v).not.toContain('元の指示です');
    // 入力済みなら下書きボタンは出ない
    expect(await page.getByRole('button', { name: '下書き' }).count()).toBe(0);
  });

  it('S7: 下書き本文にステータス行が無く、ファイル名の箇条書きになる', async () => {
    const t = await sharedTask();
    await open(t.workspaceId);
    await field().fill('');
    await page.getByRole('button', { name: '下書き' }).click();
    await page.waitForFunction(() => (document.querySelector('.commit-box textarea') as HTMLTextAreaElement | null)?.value.length);
    const lines = (await field().inputValue()).split('\n');
    expect(lines.some((l) => /^[MADR?]\s+\S/.test(l))).toBe(false);
    expect(lines).toContain(`- ${t.file}`);
  });

  it('S7: 同一ファイルが Stage 済み群と未 Stage 群の両方に出る', async () => {
    const t = await sharedTask();
    writeFileSync(join(t.path, t.file), 'x\ny\n'); // Stage 後に更に編集
    await open(t.workspaceId);
    const names = (testId: string) =>
      page.locator(`[data-testid="${testId}"]`).locator('xpath=following-sibling::ul[1]').locator('.change-name').evaluateAll((els) => els.map((e) => (e as HTMLElement).title));
    await page.locator('[data-testid="group-staged"]').waitFor();
    expect(await names('group-staged')).toContain(t.file);
    expect(await names('group-unstaged')).toContain(t.file);
  });

  it('S7: Commit 欄の幅が変更の欄の幅と一致する', async () => {
    const t = await sharedTask();
    await page.setViewportSize({ width: 1024, height: 900 });
    await open(t.workspaceId);
    await field().fill('');
    const m = await page.evaluate(() => {
      const box = document.querySelector('.commit-box') as HTMLElement;
      const cs = getComputedStyle(box);
      return {
        box: box.getBoundingClientRect().width,
        col: document.querySelector('.git-panel .ws-scroll')!.getBoundingClientRect().width,
        inner: box.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
        kids: [...box.children].map((e) => e.getBoundingClientRect().width),
      };
    });
    expect(Math.abs(m.box - m.col)).toBeLessThanOrEqual(1);
    // 設計（review-r8 N103）: 変更の欄は 300px。ただし幅 1024 では Editor 560px のため 220px に詰める（review-r9 N136。ドラッグで変えた値は保存され、そのまま使う）
    expect(Math.abs(m.box - 220)).toBeLessThanOrEqual(2);
    // 欄・下書き・Commit・手引きがすべて幅いっぱい
    for (const w of m.kids) expect(Math.abs(w - m.inner)).toBeLessThanOrEqual(1);
  });

  it('S7: 手引きは「1 file」でなく日本語の件数で、複数でも同形式', async () => {
    const t = await sharedTask();
    await open(t.workspaceId);
    await field().fill('件名');
    const reason = () => page.getByTestId('commit-reason').textContent();
    await page.waitForFunction(() => /件/.test(document.querySelector('[data-testid="commit-reason"]')?.textContent ?? ''));
    expect(await reason()).toContain('1 件');
    expect(await reason()).not.toMatch(/files?\b/);
    writeFileSync(join(t.path, 'src', 'extra.ts'), 'z\n');
    await api('POST', `/api/workspaces/${t.workspaceId}/stage`, { files: ['src/extra.ts'] });
    await open(t.workspaceId);
    await field().fill('件名');
    await page.waitForFunction(() => /2 件/.test(document.querySelector('[data-testid="commit-reason"]')?.textContent ?? ''));
    expect(await reason()).not.toMatch(/files?\b/);
  });

  for (const width of [1024, 1440]) {
    for (const theme of ['light', 'dark'] as const) {
      it(`${width} ${theme}: 欄が切れず横スクロールも無い`, async () => {
        const t = await sharedTask();
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate((th) => localStorage.setItem('lineup.theme', th), theme);
        await open(t.workspaceId);
        await field().fill(Array.from({ length: 14 }, (_, i) => `行${i}`).join('\n'));
        const m = await page.evaluate(() => {
          const ta = document.querySelector('.commit-box textarea') as HTMLTextAreaElement;
          const box = document.querySelector('.commit-box')!.getBoundingClientRect();
          const r = ta.getBoundingClientRect();
          return {
            h: r.height,
            inside: r.left >= box.left - 1 && r.right <= box.right + 1,
            visible: r.bottom <= window.innerHeight && r.top >= 0,
            scrollX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
            scrolls: ta.scrollHeight > ta.clientHeight,
          };
        });
        expect(m.inside).toBe(true);
        expect(m.visible).toBe(true);
        expect(m.scrollX).toBe(false);
        expect(m.scrolls).toBe(true); // 10 行を超えたぶんはスクロール
        expect(m.h).toBeLessThan(260);
      });
    }
  }
});
