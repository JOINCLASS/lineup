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
  if (full !== realRoot && !full.startsWith(realRoot + sep)) throw new PathError('Workspaceの外は扱えない');
  // .git（フォルダでも worktree の .git ファイルでも）とその配下は読み書きとも拒否
  if (touchesGit(realRoot, full)) throw new PathError('.git は扱えない');
  // 存在する最も深い祖先の実体パスがルート内か確認する（シンボリックリンク対策）
  let probe = full;
  for (;;) {
    try {
      const real = await fs.realpath(probe);
      if (real !== realRoot && !real.startsWith(realRoot + sep)) throw new PathError('Workspaceの外は扱えない');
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

const IMAGE_MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };

/** Markdown の相対画像用。リポジトリ内（safePath）の PNG・JPEG・GIF・WebP だけ data URL にして返す */
export async function readImageDataUrl(root: string, rel: string): Promise<string> {
  const mime = IMAGE_MIME[(rel.split('.').pop() ?? '').toLowerCase()];
  if (!mime) throw new PathError('画像ではない');
  const p = await safePath(root, rel);
  const st = await fs.stat(p);
  if (st.size > MAX_BYTES) throw new PathError('ファイルが大きすぎる');
  return `data:${mime};base64,${(await fs.readFile(p)).toString('base64')}`;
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
  if (p === (await fs.realpath(root))) throw new PathError('Workspaceのルートは削除できない');
  if ((await fs.lstat(p)).isDirectory()) throw new PathError('フォルダは削除できない');
  await fs.unlink(p);
}

/** 名前変更（ファイル・フォルダ）。事前に移動元の存在と移動先の非存在を確認し fs.rename で行う */
export async function renameFile(root: string, from: string, to: string): Promise<void> {
  const src = await safePath(root, from);
  const dst = await safePath(root, to);
  if (src === (await fs.realpath(root))) throw new PathError('Workspaceのルートは変更できない');
  const srcStat = await fs.lstat(src); // 無ければ ENOENT（404）
  const dstStat = await fs.lstat(dst).catch((e) => {
    if ((e as { code?: string }).code === 'ENOENT') return null;
    throw e;
  });
  if (dstStat) {
    // 大小文字を区別しない FS では、大小文字だけが違う名前は同一ファイル扱いとして許可する
    const sameFile = dstStat.ino === srcStat.ino && dstStat.dev === srcStat.dev;
    if (!(sameFile && src !== dst && src.toLowerCase() === dst.toLowerCase())) throw new FileExistsError('同名が既に存在する');
  }
  await fs.mkdir(dirname(dst), { recursive: true });
  await fs.rename(src, dst);
}

async function resolveFolder(root: string, rel: string): Promise<string> {
  const p = await safePath(root, rel);
  if (p === (await fs.realpath(root))) throw new PathError('Workspaceのルートは対象外');
  if (!(await fs.lstat(p)).isDirectory()) throw new PathError('フォルダではない');
  return p;
}

/** フォルダの中身の数（再帰的なファイル数とフォルダ数。シンボリックリンクは辿らずファイル扱い） */
export async function folderSummary(root: string, rel: string): Promise<{ files: number; folders: number }> {
  const walk = async (dir: string): Promise<{ files: number; folders: number }> => {
    const out = { files: 0, folders: 0 };
    for (const e of await fs.readdir(dir, { withFileTypes: true })) {
      if (e.isDirectory()) {
        const r = await walk(join(dir, e.name));
        out.folders += 1 + r.folders;
        out.files += r.files;
      } else out.files += 1;
    }
    return out;
  };
  return walk(await resolveFolder(root, rel));
}

/** フォルダを中身ごと削除する */
export async function deleteFolder(root: string, rel: string): Promise<void> {
  await fs.rm(await resolveFolder(root, rel), { recursive: true });
}
