// 作業場の git 操作（stage / unstage / commit / diff / merge）。すべて引数配列の子プロセスで実行する。
import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { git, GitError } from './git';
import { safePath } from './files';
import { withRepo } from './repoMutex';

export interface DiffResult {
  text: string;
  truncated: boolean;
}
export type MergeResult = { ok: true; output: string } | { ok: false; reason: string; conflicts: string[] };

const DEFAULT_MAX_LINES = 5000;
const DEFAULT_MAX_BYTES = 1024 * 1024;

/** 作業場内（.git 以外）のパスだけを許可し、git に渡す相対パスへ正規化する */
async function checkedPaths(cwd: string, files: string[]): Promise<string[]> {
  if (!Array.isArray(files) || files.length === 0) throw new GitError('ファイルを指定してください');
  for (const f of files) {
    if (typeof f !== 'string' || f === '' || f.startsWith('-')) throw new GitError(`不正なパス: ${String(f)}`);
    await safePath(cwd, f); // 外・.git は PathError
  }
  return files;
}

export const stage = (cwd: string, files: string[]): Promise<void> => withRepo(cwd, () => stageUnlocked(cwd, files));
export async function stageUnlocked(cwd: string, files: string[]): Promise<void> {
  await git(cwd, ['--literal-pathspecs', 'add', '--', ...(await checkedPaths(cwd, files))]);
}

export const unstage = (cwd: string, files: string[]): Promise<void> => withRepo(cwd, () => unstageUnlocked(cwd, files));
async function unstageUnlocked(cwd: string, files: string[]): Promise<void> {
  const paths = await checkedPaths(cwd, files);
  const hasHead = await git(cwd, ['rev-parse', '--verify', '-q', 'HEAD']).then(() => true, () => false);
  if (hasHead) await git(cwd, ['reset', '-q', '--', ...paths]);
  else await git(cwd, ['rm', '--cached', '-r', '-q', '--', ...paths]);
}

export async function stagedFiles(cwd: string): Promise<string[]> {
  const out = await git(cwd, ['diff', '--cached', '--name-only', '-z']);
  return out.split('\0').filter(Boolean);
}

export const commit = (cwd: string, message: string): Promise<void> => withRepo(cwd, () => commitUnlocked(cwd, message));
export async function commitUnlocked(cwd: string, message: string): Promise<void> {
  if (typeof message !== 'string' || message.trim() === '') throw new GitError('コミットメッセージが空です');
  if ((await stagedFiles(cwd)).length === 0) throw new GitError('stage された変更がありません');
  await git(cwd, ['commit', '-q', '-m', message]);
}

/** 未コミット（stage 済み・未 stage・新規ファイル）を含む差分。base 指定時は base からの差分。上限超過は省略を明示する */
export async function diff(
  cwd: string,
  opts: { base?: string; maxLines?: number; maxBytes?: number } = {},
): Promise<DiffResult> {
  const { base, maxLines = DEFAULT_MAX_LINES, maxBytes = DEFAULT_MAX_BYTES } = opts;
  if (base !== undefined && (base === '' || base.startsWith('-'))) throw new GitError('不正な base');
  // 新規ファイルも差分に出すため、intent-to-add 相当を一時インデックスで行う
  const untracked = (await git(cwd, ['ls-files', '--others', '--exclude-standard', '-z'])).split('\0').filter(Boolean);
  const tmpIndex = await tempIndex(cwd);
  const env = { GIT_INDEX_FILE: tmpIndex };
  try {
    if (untracked.length) await gitEnv(cwd, env, ['--literal-pathspecs', 'add', '--', ...untracked]);
    const target = base ? await git(cwd, ['merge-base', base, 'HEAD']).then((s) => s.trim()) : 'HEAD';
    let text = await gitEnv(cwd, env, ['diff', '--no-color', target, '--']);
    let truncated = false;
    const lines = text.split('\n');
    if (lines.length > maxLines) {
      text = lines.slice(0, maxLines).join('\n');
      truncated = true;
    }
    if (Buffer.byteLength(text) > maxBytes) {
      text = Buffer.from(text).subarray(0, maxBytes).toString();
      truncated = true;
    }
    if (truncated) text += `\n... 差分が大きいため以降は省略しました（上限 ${maxLines} 行 / ${maxBytes} バイト）\n`;
    return { text, truncated };
  } finally {
    await fs.rm(dirname(tmpIndex), { recursive: true, force: true });
  }
}

async function tempIndex(cwd: string): Promise<string> {
  const dir = await fs.mkdtemp(join(tmpdir(), 'wb-idx-'));
  const path = join(dir, 'index');
  const real = (await git(cwd, ['rev-parse', '--git-path', 'index'])).trim();
  await fs.copyFile(resolve(cwd, real), path).catch(() => undefined);
  return path;
}

function gitEnv(cwd: string, env: Record<string, string>, args: string[]): Promise<string> {
  return new Promise((res, reject) => {
    execFile('git', args, { cwd, env: { ...process.env, ...env }, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new GitError(stderr.trim() || err.message));
      else res(stdout);
    });
  });
}

/** cwd の現在ブランチへ source を merge する。失敗時は必ず中止して作業ツリーを元に戻す */
export const merge = (cwd: string, source: string, mode: 'ff' | 'merge'): Promise<MergeResult> => withRepo(cwd, () => mergeUnlocked(cwd, source, mode));
export async function mergeUnlocked(cwd: string, source: string, mode: 'ff' | 'merge'): Promise<MergeResult> {
  if (source === '' || source.startsWith('-')) throw new GitError('不正なブランチ名');
  if (mode !== 'ff' && mode !== 'merge') throw new GitError('mode は ff か merge');
  const args = mode === 'ff' ? ['merge', '--ff-only', source] : ['merge', '--no-ff', '--no-edit', source];
  try {
    return { ok: true, output: await git(cwd, args) };
  } catch (e) {
    const conflicts = (await git(cwd, ['diff', '--name-only', '--diff-filter=U', '-z']).catch(() => ''))
      .split('\0')
      .filter(Boolean);
    const merging = await git(cwd, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']).then(() => true, () => false);
    if (merging) await git(cwd, ['merge', '--abort']);
    const msg = e instanceof Error ? e.message : String(e);
    return {
      ok: false,
      conflicts,
      reason: conflicts.length ? `衝突しました: ${conflicts.join(', ')}` : msg,
    };
  }
}
