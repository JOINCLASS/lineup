// 静的ファイル配信: root の外のファイルを返さないこと
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { CSP } from '../src/server/app';
import { startServer } from '../src/server/start';
import { isInside, resolveInside } from '../src/server/static';

function setup() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-static-')));
  const root = join(base, 'web');
  const sibling = join(base, 'web-x');
  mkdirSync(root);
  mkdirSync(sibling);
  writeFileSync(join(root, 'index.html'), 'ok');
  writeFileSync(join(sibling, 'secret.js'), 'secret');
  writeFileSync(join(base, 'outside.js'), 'outside');
  return { base, root, sibling };
}

describe('resolveInside', () => {
  test('root 配下は解決する', () => {
    const { root } = setup();
    expect(resolveInside(root, '/index.html')).toBe(join(root, 'index.html'));
    expect(resolveInside(root, '/')).toBe(root);
  });

  test('兄弟ディレクトリ（web-x）のファイルは返さない', () => {
    const { root, sibling } = setup();
    expect(isInside(root, join(sibling, 'secret.js'))).toBe(false);
    expect(resolveInside(root, '/../web-x/secret.js')).toBeNull();
    expect(resolveInside(root, '/%2e%2e/web-x/secret.js')).toBeNull();
  });

  test('エンコードされた .. でも root の外は返さない', () => {
    const { root } = setup();
    for (const p of ['/%2e%2e/outside.js', '/%2E%2E/outside.js', '/..%2foutside.js', '/%2e%2e%2foutside.js', '/a/../../outside.js', '/..\\outside.js']) {
      const r = resolveInside(root, p);
      // バックスラッシュは POSIX では通常の文字なので root 内の別名になるだけ。外には出ない
      if (r !== null) expect(isInside(root, r)).toBe(true);
      if (p !== '/..\\outside.js') expect(r).toBeNull();
    }
  });

  test('不正なエンコードと NUL は拒否する', () => {
    const { root } = setup();
    expect(resolveInside(root, '/%E0%A4%A')).toBeNull();
    expect(resolveInside(root, '/a%00b')).toBeNull();
  });
});

// T9 (FR-12): /workspaces は inline script を持たず、外部 JS が配信される
const SCRIPT_RE = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;

describe('/workspaces の外部 JS 化', () => {
  test('index.html に inline script が無く、script は src 付きだけ', () => {
    const html = readFileSync(join(process.cwd(), 'src/web/index.html'), 'utf8');
    const scripts = [...html.matchAll(SCRIPT_RE)];
    expect(scripts.length).toBeGreaterThan(0);
    for (const [, attrs, body] of scripts) {
      expect(attrs).toMatch(/\bsrc=/);
      expect(body.trim()).toBe('');
    }
    expect(html).not.toMatch(/\son[a-z]+\s*=/i);
  });

  test('/workspaces は inline script 無しの HTML と従来の CSP を返し、外部 JS も配信される', async () => {
    const { root } = setup();
    mkdirSync(join(root, 'assets'));
    writeFileSync(join(root, 'assets', 'app.js'), 'window.__ok = 1;');
    writeFileSync(join(root, 'index.html'), readFileSync(join(process.cwd(), 'src/web/index.html'), 'utf8').replace('./main.tsx', '/assets/app.js'));
    const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-static-repo-'))), 'repo');
    mkdirSync(repo);
    const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
    git('init', '-b', 'main');
    git('config', 'user.email', 't@example.com');
    git('config', 'user.name', 't');
    writeFileSync(join(repo, 'a'), 'a');
    git('add', '.');
    git('commit', '-m', 'init');
    const s = await startServer({ repo, port: 0, webRoot: root });
    try {
      const page = await fetch(`${s.url}workspaces`);
      const html = await page.text();
      expect(page.status).toBe(200);
      expect(page.headers.get('content-security-policy')).toBe(CSP);
      for (const m of html.matchAll(SCRIPT_RE)) {
        expect(m[1]).toMatch(/\bsrc=/);
        expect(m[2].trim()).toBe('');
      }
      const js = await fetch(`${s.url}assets/app.js`);
      expect(js.status).toBe(200);
      expect(await js.text()).toContain('__ok');
    } finally {
      await s.close();
    }
  });
});
