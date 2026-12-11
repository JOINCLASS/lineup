// パス制限付きのファイル操作。ルート外（.. / 絶対パス / シンボリックリンク経由）を拒否する。
import { promises as fs } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

export class PathError extends Error {}

/** ルートからの相対パスのどこかに .git があるか（大文字小文字の違いも同一視する） */
function touchesGit(realRoot: string, full: string): boolean {
  return relative(realRoot, full).split(sep).some((s) => s.toLowerCase() === '.git');
}

export async function safePath(root: string, rel: string): Promise<string> {
  if (isAbsolute(rel) || rel.includes('\0')) throw new PathError('不正なパス');
  const realRoot = await fs.realpath(root);
  const full = resolve(realRoot, rel);
  if (full !== realRoot && !full.startsWith(realRoot + sep)) throw new PathError('作業場の外は扱えない');
  // .git（フォルダでも worktree の .git ファイルでも）とその配下は読み書きとも拒否
  if (touchesGit(realRoot, full)) throw new PathError('.git は扱えない');
  // 存在する最も深い祖先の実体パスがルート内か確認する（シンボリックリンク対策）
  let probe = full;
  for (;;) {
    try {
      const real = await fs.realpath(probe);
      if (real !== realRoot && !real.startsWith(realRoot + sep)) throw new PathError('作業場の外は扱えない');
      if (touchesGit(realRoot, real)) throw new PathError('.git は扱えない');
      break;
    } catch (e) {
      if (e instanceof PathError) throw e;
      const parent = dirname(probe);
      if (parent === probe) throw new PathError('不正なパス');
      probe = parent;
    }
  }
  return full;
}

const MAX_BYTES = 2 * 1024 * 1024;

export async function readFile(root: string, rel: string): Promise<string> {
  const p = await safePath(root, rel);
  const st = await fs.stat(p);
  if (st.size > MAX_BYTES) throw new PathError('ファイルが大きすぎる');
  const buf = await fs.readFile(p);
  if (buf.includes(0)) throw new PathError('バイナリは開けない');
  return buf.toString('utf8');
}

export async function writeFile(root: string, rel: string, content: string): Promise<void> {
  const p = await safePath(root, rel);
  await fs.mkdir(dirname(p), { recursive: true });
  await fs.writeFile(p, content);
}

export async function listTree(root: string, rel: string) {
  const dir = await safePath(root, rel || '.');
  const entries = await fs.readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.name !== '.git')
    .map((e) => ({ name: e.name, path: join(rel || '', e.name), type: e.isDirectory() ? 'dir' : 'file' }))
    .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
}
