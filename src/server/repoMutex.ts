// リポジトリ単位のミューテックス。メインWorkspace・共有 ref に触る git 操作を直列化する。
// キーはリポジトリの実パス（git-common-dir）。異なるリポジトリは互いを待たない。
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { git } from './git';

export const DEFAULT_LOCK_TIMEOUT_MS = 60_000;

const keyCache = new Map<string, string>();
const tails =new Map<string, Promise<unknown>>();

/** key のロックを取って fn を実行する。fn が例外でも解放する。待機が timeoutMs を超えたらエラー（fn は実行しない） */
export function withRepoLock<T>(key: string, fn: () => Promise<T>, opts: { timeoutMs?: number } = {}): Promise<T> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;
  const prev = tails.get(key) ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>((r) => (release = r));
  const tail = prev.then(() => mine);
  tails.set(key, tail);
  void tail.then(() => {
    if (tails.get(key) === tail) tails.delete(key);
  });

  return new Promise<T>((resolveOp, rejectOp) => {
    let state: 'waiting' | 'running' | 'timedout' = 'waiting';
    const timer = setTimeout(() => {
      if (state !== 'waiting') return;
      state = 'timedout';
      release(); // 自分の番が来たらすぐ次へ譲る
      rejectOp(new Error(`リポジトリのロック待ちがタイムアウトした（${timeoutMs}ms）`));
    }, timeoutMs);
    void prev.then(async () => {
      clearTimeout(timer);
      if (state === 'timedout') return;
      state = 'running';
      try {
        resolveOp(await fn());
      } catch (e) {
        rejectOp(e);
      } finally {
        release();
      }
    });
  });
}

/** cwd（メインWorkspaceでも worktree でも）が属するリポジトリの実パスをロックのキーにする */
export async function repoKey(cwd: string): Promise<string> {
  const hit = keyCache.get(cwd);
  if (hit) return hit;
  try {
    const common = (await git(cwd, ['rev-parse', '--git-common-dir'])).trim();
    const key = realpathSync(resolve(cwd, common));
    keyCache.set(cwd, key);
    return key;
  } catch {
    return cwd;
  }
}

/** cwd の属するリポジトリのロックを取って fn を実行する */
export async function withRepo<T>(cwd: string, fn: () => Promise<T>): Promise<T> {
  return withRepoLock(await repoKey(cwd), fn);
}
