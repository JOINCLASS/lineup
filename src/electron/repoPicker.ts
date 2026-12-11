// リポジトリ選択まわりの、Electron に依存しない部品（テスト対象）。
import { execFile } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const PICK_PROMPT = 'git リポジトリのフォルダを選んでください';
export const NOT_REPO_MESSAGE = 'このフォルダは git リポジトリではありません。.git のあるフォルダを選んでください';

const isDir = (p: string): boolean => {
  try {
    return existsSync(p) && statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/** フォルダ選択ダイアログの最初の場所: 最後に開いたリポジトリの親 → ~/workspace → ホーム */
export function defaultPickerDir(opts: { lastRepo?: string; home?: string } = {}): string {
  const home = opts.home ?? homedir();
  if (opts.lastRepo) {
    const parent = dirname(opts.lastRepo);
    if (isDir(parent)) return parent;
  }
  const ws = join(home, 'workspace');
  return isDir(ws) ? ws : home;
}

type RunGit = (cwd: string) => Promise<string>;

const runGitToplevel: RunGit = (cwd) =>
  new Promise((resolve, reject) => {
    execFile('git', ['rev-parse', '--show-toplevel'], { cwd, timeout: 10_000 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
  });

/** dir が git リポジトリ内ならそのルート（git rev-parse --show-toplevel）。そうでなければ undefined */
export async function findRepoRoot(dir: string, run: RunGit = runGitToplevel): Promise<string | undefined> {
  try {
    const out = (await run(dir)).trim();
    return out || undefined;
  } catch {
    return undefined;
  }
}
