// 静的ファイル配信: root の外のファイルを返さないこと
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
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
