// git をシェルを介さず引数配列で実行する。
import { execFile } from 'node:child_process';

export class GitError extends Error {}

export function git(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new GitError(stderr.trim() || err.message));
      else resolve(stdout);
    });
  });
}
