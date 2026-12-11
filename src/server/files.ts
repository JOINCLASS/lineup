// パス制限付きのファイル操作。ルート外（.. / 絶対パス / シンボリックリンク経由）を拒否する。
import { createHash } from 'node:crypto';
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

/** 版は内容の hash（同一 ms 内の同サイズ変更も検出できる） */
export const versionOf = (content: string): string => createHash('sha1').update(content).digest('hex');

export interface VersionedFile {
  content: string;
  version: string;
}

/** baseVersion が現在のディスクの版と違うときの衝突。現在の内容と版を持つ */
export class VersionConflictError extends Error {
  constructor(
    readonly content: string,
    readonly version: string,
  ) {
    super('ディスクの内容が変わりました');
  }
}

export async function readFile(root: string, rel: string): Promise<string> {
  return (await readFileVersioned(root, rel)).content;
}

export async function readFileVersioned(root: string, rel: string): Promise<VersionedFile> {
  const p = await safePath(root, rel);
  const st = await fs.stat(p);
  if (st.size > MAX_BYTES) throw new PathError('ファイルが大きすぎる');
  const buf = await fs.readFile(p);
  if (buf.includes(0)) throw new PathError('バイナリは開けない');
  const content = buf.toString('utf8');
  return { content, version: versionOf(content) };
}

/** baseVersion を渡すと、ディスクの版が違えば VersionConflictError で保存しない。新しい版を返す */
export async function writeFile(root: string, rel: string, content: string, baseVersion?: string): Promise<string> {
  const p = await safePath(root, rel);
  if (baseVersion !== undefined) {
    const cur = await readFileVersioned(root, rel).catch((e) => {
      if ((e as { code?: string }).code === 'ENOENT') return null; // 新規作成は衝突なし
      throw e;
    });
    if (cur && cur.version !== baseVersion) throw new VersionConflictError(cur.content, cur.version);
  }
  await fs.mkdir(dirname(p), { recursive: true });
  await fs.writeFile(p, content);
  return versionOf(content);
}

export async function listTree(root: string, rel: string) {
  const dir = await safePath(root, rel || '.');
  const entries = await fs.readdir(dir, { withFileTypes: true });
  return entries
    .filter((e) => e.name !== '.git')
    .map((e) => ({ name: e.name, path: join(rel || '', e.name), type: e.isDirectory() ? 'dir' : 'file' }))
    .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
}

/** 作成・名前変更先が既に存在する（409） */
export class FileExistsError extends PathError {}

/** 新規作成。既存パスは上書きせず FileExistsError。親フォルダは作る */
export async function createFile(root: string, rel: string, content = ''): Promise<void> {
  const p = await safePath(root, rel);
  await fs.mkdir(dirname(p), { recursive: true });
  try {
    await fs.writeFile(p, content, { flag: 'wx' });
  } catch (e) {
    if ((e as { code?: string }).code === 'EEXIST') throw new FileExistsError('既に存在する');
    throw e;
  }
}

/** ファイルの削除（フォルダは対象外。無ければ ENOENT で 404） */
export async function deleteFile(root: string, rel: string): Promise<void> {
  const p = await safePath(root, rel);
  if (p === (await fs.realpath(root))) throw new PathError('作業場のルートは削除できない');
  if ((await fs.lstat(p)).isDirectory()) throw new PathError('フォルダは削除できない');
  await fs.unlink(p);
}

/** 名前変更。移動先が存在すれば上書きせず FileExistsError */
export async function renameFile(root: string, from: string, to: string): Promise<void> {
  const src = await safePath(root, from);
  const dst = await safePath(root, to);
  if (src === (await fs.realpath(root))) throw new PathError('作業場のルートは変更できない');
  if ((await fs.lstat(src)).isDirectory()) throw new PathError('フォルダの名前変更は未対応');
  await fs.mkdir(dirname(dst), { recursive: true });
  try {
    await fs.link(src, dst); // 既存なら EEXIST（上書きしない）
  } catch (e) {
    if ((e as { code?: string }).code === 'EEXIST') throw new FileExistsError('同名が既に存在する');
    throw e;
  }
  await fs.unlink(src);
}
