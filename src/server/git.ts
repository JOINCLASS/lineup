// git をシェルを介さず引数配列で実行する。
// - 読むだけのコマンドは GIT_OPTIONAL_LOCKS=0（status などが index を書き換えて他の操作の index.lock と衝突しない）
// - 同じ worktree（cwd）の add・commit・status はプロセス内で直列にする
// - index.lock で失敗したら短く待って数回やり直す（別プロセスとの衝突の補い）
import { execFile } from 'node:child_process';

export class GitError extends Error {}

const READ_ONLY = new Set(['status', 'diff', 'show', 'log', 'rev-parse', 'rev-list', 'merge-base', 'ls-files', 'cat-file', 'check-ref-format', 'for-each-ref', 'ls-tree', 'blame']);
const SERIAL = new Set(['add', 'commit', 'status']);
export const INDEX_LOCK_RETRIES = 5;
export const INDEX_LOCK_WAIT_MS = 40;

const tails = new Map<string, Promise<unknown>>();

/** worktree（cwd）ごとの直列化。fn の成否に関わらず次へ譲る */
function withWorktreeLock<T>(cwd: string, fn: () => Promise<T>): Promise<T> {
  const prev = tails.get(cwd) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.catch(() => undefined);
  tails.set(cwd, tail);
  void tail.then(() => {
    if (tails.get(cwd) === tail) tails.delete(cwd);
  });
  return run;
}

/** `-c k=v` や `--literal-pathspecs` などの前置オプションを飛ばしたサブコマンド名 */
function subcommand(args: string[]): string {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '-c' || args[i] === '-C') i++;
    else if (!args[i].startsWith('-')) return args[i];
  }
  return '';
}

function once(cwd: string, args: string[], env: NodeJS.ProcessEnv): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, env, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new GitError(stderr.trim() || err.message));
      else resolve(stdout);
    });
  });
}

async function withRetry(cwd: string, args: string[], env: NodeJS.ProcessEnv): Promise<string> {
  for (let n = 0; ; n++) {
    try {
      return await once(cwd, args, env);
    } catch (e) {
      if (n >= INDEX_LOCK_RETRIES || !(e instanceof Error) || !e.message.includes('index.lock')) throw e;
      await new Promise((r) => setTimeout(r, INDEX_LOCK_WAIT_MS * (n + 1)));
    }
  }
}

export function git(cwd: string, args: string[], extraEnv: Record<string, string> = {}): Promise<string> {
  const sub = subcommand(args);
  const env: NodeJS.ProcessEnv = { ...process.env, ...extraEnv };
  if (READ_ONLY.has(sub)) env.GIT_OPTIONAL_LOCKS = '0';
  const run = () => withRetry(cwd, args, env);
  // 別の GIT_INDEX_FILE を使う操作は本物の index に触れないので直列にしない
  return SERIAL.has(sub) && !extraEnv.GIT_INDEX_FILE ? withWorktreeLock(cwd, run) : run();
}
