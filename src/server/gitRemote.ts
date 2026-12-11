// リモート・gh の有無判定と、confirm 必須の push / PR 作成。git・gh は引数配列で実行する。
import { execFile } from 'node:child_process';
import { git, GitError } from './git';

export interface Capabilities {
  remote: boolean;
  gh: boolean;
}
export interface GhOptions {
  /** gh の実行ファイル（テスト用に差し替え可能） */
  ghCommand?: string;
}

const run = (cmd: string, args: string[], cwd: string): Promise<string> =>
  new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new GitError(String(stderr).trim() || err.message));
      else resolve(stdout);
    });
  });

export async function capabilities(cwd: string, opts: GhOptions = {}): Promise<Capabilities> {
  const remote = await git(cwd, ['remote']).then((o) => o.trim() !== '', () => false);
  const gh = await run(opts.ghCommand ?? 'gh', ['--version'], cwd).then(() => true, () => false);
  return { remote, gh };
}

function requireConfirm(confirm: unknown, what: string): void {
  if (confirm !== true) throw new GitError(`${what} には confirm: true が必要です`);
}

/** 現在のブランチを origin へ push する（upstream を設定） */
export async function push(cwd: string, opts: { confirm: boolean; remote?: string }): Promise<string> {
  requireConfirm(opts.confirm, 'push');
  const remote = opts.remote ?? 'origin';
  // 設定済みのリモート名だけを許可する（URL・パスは拒否）
  const names = (await git(cwd, ['remote'])).split('\n').map((s) => s.trim()).filter(Boolean);
  if (!names.includes(remote)) throw new GitError(`設定されていないリモート: ${remote}`);
  const branch = (await git(cwd, ['symbolic-ref', '--short', 'HEAD'])).trim();
  return git(cwd, ['push', '-u', remote, '--', `refs/heads/${branch}:refs/heads/${branch}`]);
}

/** gh pr create を実行する。base には元ブランチ名を渡す */
export async function createPr(
  cwd: string,
  opts: { title: string; body?: string; base: string; confirm: boolean },
  gh: GhOptions = {},
): Promise<string> {
  requireConfirm(opts.confirm, 'PR 作成');
  if (typeof opts.title !== 'string' || opts.title.trim() === '') throw new GitError('PR のタイトルを入力してください');
  if (typeof opts.base !== 'string' || opts.base.trim() === '') throw new GitError('base ブランチを指定してください');
  const args = ['pr', 'create', '--title', opts.title, '--body', opts.body ?? '', '--base', opts.base];
  return (await run(gh.ghCommand ?? 'gh', args, cwd)).trim();
}
