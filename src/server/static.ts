// 静的ファイル配信のパス解決。root の外のファイルは決して返さない。
import { isAbsolute, join, relative, resolve } from 'node:path';

/** target が root 自身または root 配下なら true（区切り文字を考慮。dist/web-x は dist/web の外）。 */
export function isInside(root: string, target: string): boolean {
  const rel = relative(resolve(root), resolve(target));
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + '/') && !rel.startsWith('..\\') && !isAbsolute(rel));
}

/** URL の pathname（エンコードされたままでよい）を root 配下の絶対パスにする。外・不正なら null。 */
export function resolveInside(root: string, pathname: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const file = resolve(join(resolve(root), '.' + (decoded.startsWith('/') ? decoded : '/' + decoded)));
  return isInside(root, file) ? file : null;
}
