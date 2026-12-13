// GUI アプリは端末の PATH を引き継がない。ログインシェル（$SHELL -ilc）から PATH を取り、claude / gemini / aider / ollama などを見つけられるようにする。
import { execFile } from 'node:child_process';
import { delimiter } from 'node:path';

const START = '__WB_PATH_START__';
const END = '__WB_PATH_END__';

export type RunShell = (shell: string, args: string[], timeoutMs: number) => Promise<string>;

const defaultRun: RunShell = (shell, args, timeoutMs) =>
  new Promise((resolve, reject) => {
    execFile(shell, args, { timeout: timeoutMs, encoding: 'utf8', env: { ...process.env, TERM: 'dumb' } }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
  });

/** シェルの起動時の出力（motd 等）に紛れないよう、目印で挟んだ PATH だけを取り出す。 */
export function parseShellPath(stdout: string): string | undefined {
  const m = new RegExp(`${START}([\\s\\S]*?)${END}`).exec(stdout);
  const value = m?.[1].trim();
  return value ? value : undefined;
}

/** 先頭の PATH を優先し、重複なしで連結する。 */
export function mergePaths(...paths: Array<string | undefined>): string {
  const seen = new Set<string>();
  for (const p of paths) for (const d of (p ?? '').split(delimiter)) if (d) seen.add(d);
  return [...seen].join(delimiter);
}

/** `$SHELL -ilc` で PATH を取得する。失敗したら現在の PATH に主要な場所を足して返す。 */
export async function resolveLoginPath(opts: { shell?: string; currentPath?: string; home?: string; run?: RunShell; timeoutMs?: number } = {}): Promise<string> {
  const shell = opts.shell ?? process.env.SHELL ?? '/bin/zsh';
  const current = opts.currentPath ?? process.env.PATH;
  const home = opts.home ?? process.env.HOME;
  try {
    const out = await (opts.run ?? defaultRun)(shell, ['-ilc', `printf '%s' "${START}\${PATH}${END}"`], opts.timeoutMs ?? 5000);
    const fromShell = parseShellPath(out);
    if (fromShell) return mergePaths(fromShell, current);
  } catch {
    // フォールバックへ
  }
  const common = ['/opt/homebrew/bin', '/opt/homebrew/sbin', '/usr/local/bin', home ? `${home}/.local/bin` : undefined, home ? `${home}/.claude/local` : undefined];
  return mergePaths(current, ...common);
}
