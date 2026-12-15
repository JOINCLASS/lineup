// 作業ツリーの状態（HEAD と、未 commit・未追跡を含むファイル内容のハッシュ）。
// 何も書き込まない: index・.git・リポジトリ外には触れず、git の読み取りコマンドとファイルの読み取りだけで求める。
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { git } from './git';

export interface WorktreeState {
  head: string;
  treeHash: string;
}

/** 追跡中＋未追跡（.gitignore 対象を除く）のファイルを、パス・種別・内容で決定的にハッシュする */
export async function worktreeState(cwd: string): Promise<WorktreeState> {
  const head = (await git(cwd, ['rev-parse', 'HEAD']).catch(() => '')).trim();
  const listed = await git(cwd, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  const paths = [...new Set(listed.split('\0').filter(Boolean))].sort();
  const h = createHash('sha256');
  for (const p of paths) {
    const full = join(cwd, p);
    let st;
    try {
      st = await fs.lstat(full);
    } catch {
      continue; // 追跡中だが削除済み
    }
    if (st.isDirectory()) continue; // submodule など
    const body = st.isSymbolicLink() ? await fs.readlink(full) : await fs.readFile(full);
    h.update(`${p}\0${st.isSymbolicLink() ? 'l' : st.mode & 0o111 ? 'x' : 'f'}\0`);
    h.update(createHash('sha256').update(body).digest());
  }
  return { head, treeHash: h.digest('hex') };
}
