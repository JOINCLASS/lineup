// 第5版Q Q0c: Workspace のエディタで Markdown をソース／プレビュー／並べるで見る
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-markdown-preview-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

const DOC = [
  '# 見出しです',
  '',
  '本文 ![外部](https://evil.example/x.png) ![相対](img/a.svg)',
  '',
  '<script>window.__pwned = 1</script>',
  '',
  '<img src="x.png" onerror="window.__pwned = 2">',
  '',
  '| 列A | 列B |',
  '|-----|-----|',
  '| 1 | 2 |',
  '',
  '- [x] 済み',
  '- [ ] 未',
  '',
  '```ts',
  'const a: number = 1;',
  '```',
  '',
  '```sh',
  'echo one',
  'echo two',
  'echo three',
  '```',
  '',
  '[他の文書](other.md)',
  '',
].join('\n');

describe.skipIf(!browser)('e2e: Markdown プレビュー', () => {
  let tmp: string;
  let repo: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  let wsId = '';
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const api = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${server.url}${path.slice(1)}`, { method, headers: { 'x-workbench': '1', authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return (await r.json()) as any;
  };
  const open = async (file: string) => {
    await page.goto(`${server.url}workspaces/${encodeURIComponent(wsId)}?token=${TOKEN}`);
    await page.locator(`.file-tree [data-path="${file}"]`).click();
  };
  const bar = (name: string) => page.locator('.md-bar').getByRole('button', { name });

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-md-')));
    repo = join(tmp, 'repo');
    mkdirSync(repo);
    const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
    g('init', '-b', 'main');
    g('config', 'user.email', 't@example.com');
    g('config', 'user.name', 't');
    g('config', 'commit.gpgsign', 'false');
    writeFileSync(join(repo, 'README.md'), DOC);
    writeFileSync(join(repo, 'other.md'), '# 他\n');
    writeFileSync(join(repo, 'code.ts'), 'export {};\n');
    mkdirSync(join(repo, 'img'));
    writeFileSync(join(repo, 'img', 'a.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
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
    const t = await api('POST', '/api/tasks', { title: 'md', prompt: '指示', kind: '調査', agentKind: 'gemini', model: 'm', baseBranch: 'main' });
    if (!t.workspaceId) throw new Error(JSON.stringify(t));
    wsId = t.workspaceId;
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

  it('既定でプレビュー：h1・table・checkbox・色付きコードがあり、script・外部画像・on* は無い', async () => {
    await open('README.md');
    const pv = page.locator('.md-preview');
    await pv.waitFor();
    expect(await pv.locator('h1').count()).toBe(1);
    expect(await pv.locator('table').count()).toBe(1);
    expect(await pv.locator('input[type=checkbox]').count()).toBe(2);
    await pv.locator('pre code span[class*="mtk"]').first().waitFor();
    expect(await pv.locator('script').count()).toBe(0);
    expect(await pv.locator('img[src*="evil.example"]').count()).toBe(0);
    expect(await pv.locator('[onerror], [onclick], [onload]').count()).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
    expect(await pv.locator('img').count()).toBe(1); // 相対画像は残る
    expect(await page.locator('.monaco-editor').count()).toBe(0);
  });

  it('リポジトリ内 .md のリンクは Workspace で開く', async () => {
    await open('README.md');
    await page.locator('.md-preview a', { hasText: '他の文書' }).click();
    await page.locator('.md-preview h1', { hasText: '他' }).waitFor();
    expect(await page.locator('.md-preview h1').textContent()).toBe('他');
  });

  it('切替で Monaco に戻り、⌘⇧V でも切り替わり、選択を記憶する', async () => {
    await open('README.md');
    await page.locator('.md-preview').waitFor();
    await bar('ソース').click();
    await page.locator('.monaco-editor').first().waitFor();
    expect(await page.locator('.md-preview').count()).toBe(0);
    await page.keyboard.press('Meta+Shift+V');
    await page.locator('.md-preview').waitFor();
    expect(await page.locator('.monaco-editor').count()).toBe(0);
    await page.keyboard.press('Meta+Shift+V');
    await page.locator('.monaco-editor').first().waitFor();
    await page.reload();
    await page.locator('.file-tree [data-path="README.md"]').click();
    await page.locator('.monaco-editor').first().waitFor();
    expect(await bar('ソース').getAttribute('aria-pressed')).toBe('true');
    await bar('プレビュー').click();
  });

  it('表示切替後も code ブロックの改行が保たれる', async () => {
    await open('README.md');
    await page.locator('.md-preview').waitFor();
    await bar('ソース').click();
    await page.locator('.monaco-editor').first().waitFor();
    await bar('プレビュー').click();
    const code = page.locator('.md-preview pre code[data-lang="sh"]');
    await code.waitFor();
    await code.locator('span[class*="mtk"]').first().waitFor();
    expect(await code.evaluate((el) => el.textContent)).toBe('echo one\necho two\necho three');
    expect(await code.evaluate((el) => el.getBoundingClientRect().height)).toBeGreaterThan(40);
  });

  it('外部画像は読み込まれず「外部画像（読み込まない）」の印が出る', async () => {
    const reqs: string[] = [];
    page.on('request', (r) => reqs.push(r.url()));
    await open('README.md');
    const pv = page.locator('.md-preview');
    await pv.waitFor();
    expect(await pv.getByText('外部画像（読み込まない）').count()).toBe(1);
    expect(await pv.locator('img[src*="evil.example"]').count()).toBe(0);
    expect(reqs.some((u) => u.includes('evil.example'))).toBe(false);
  });

  it('相対パス画像がリポジトリから読み込まれる', async () => {
    await open('README.md');
    await page.locator('.md-preview img').waitFor();
    await page.waitForFunction(() => (document.querySelector('.md-preview img') as HTMLImageElement | null)?.src.startsWith('data:image/svg'));
    await page.waitForFunction(() => (document.querySelector('.md-preview img') as HTMLImageElement | null)?.naturalWidth === 10);
  });

  it('md 以外のファイルでは切替の帯が出ない', async () => {
    await open('code.ts');
    await page.locator('.monaco-editor').first().waitFor();
    expect(await page.locator('.md-bar').count()).toBe(0);
  });

  it('並べるで編集が 150ms 以内にプレビューへ反映される', async () => {
    await open('README.md');
    await page.locator('.md-bar').waitFor();
    await bar('並べる').click();
    await page.locator('.md-preview').waitFor();
    await page.locator('.monaco-editor .view-lines').first().click();
    await page.keyboard.press('Meta+ArrowUp');
    await page.evaluate(() => {
      const w = window as unknown as { __dt?: number };
      let t0 = 0;
      document.addEventListener('keydown', () => (t0 ||= performance.now()), true);
      const pv = document.querySelector('.md-preview')!;
      new MutationObserver(() => {
        if (t0 && !w.__dt && pv.textContent?.includes('ZZMARK')) w.__dt = performance.now() - t0;
      }).observe(pv, { childList: true, subtree: true, characterData: true });
    });
    await page.keyboard.type('ZZMARK');
    await page.waitForFunction(() => (window as unknown as { __dt?: number }).__dt !== undefined);
    const dt = await page.evaluate(() => (window as unknown as { __dt: number }).__dt);
    expect(dt).toBeLessThanOrEqual(150);
    await bar('プレビュー').click();
  });

  for (const width of [1024, 1440]) {
    for (const theme of ['light', 'dark'] as const) {
      it(`${width} ${theme}: 横スクロールが無い`, async () => {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate((th) => localStorage.setItem('lineup.theme', th), theme);
        await open('README.md');
        await bar('プレビュー').click();
        await page.locator('.md-preview').waitFor();
        const r = await page.evaluate(() => {
          const pv = document.querySelector('.md-preview') as HTMLElement;
          return { doc: document.documentElement.scrollWidth <= document.documentElement.clientWidth, pv: pv.scrollWidth <= pv.clientWidth, w: pv.querySelector('.md-body')?.getBoundingClientRect().width ?? 0 };
        });
        expect(r.doc).toBe(true);
        expect(r.pv).toBe(true);
        expect(r.w).toBeLessThanOrEqual(760);
      });
    }
  }
});
