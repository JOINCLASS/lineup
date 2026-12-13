// FR-5: Workspaceごとの購読カウントによるファイル監視。
// 画面で開いている／プロセスが動いているWorkspaceだけを監視し、git 管理下では ls-files の対象（.gitignore 尊重）のみ見る。
import { execFile } from 'node:child_process';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

/** 走査の間隔。1 回の走査で見つけた変更は 1 つの通知にまとめる（debounce） */
const POLL_MS = 250;
const MAX_PATHS = 200;
const IGNORED = new Set(['node_modules', '.git']);

export const ignoredPath = (rel: string) => rel.split(/[\\/]/).some((s) => IGNORED.has(s));

function gitLsFiles(root: string): Promise<string[] | null> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['--literal-pathspecs', 'ls-files', '-co', '--exclude-standard', '-z'],
      { cwd: root, maxBuffer: 256 * 1024 * 1024 },
      (err, stdout) => (err ? resolve(null) : resolve(String(stdout).split('\0').filter(Boolean))),
    );
  });
}

async function walkExcluding(root: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (rel: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(rel ? join(root, rel) : root, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (IGNORED.has(e.name)) continue;
      const p = rel ? rel + '/' + e.name : e.name;
      if (e.isDirectory()) await walk(p);
      else out.push(p);
    }
  };
  await walk('');
  return out;
}

/** 監視対象の相対パス一覧。git なら ls-files（追跡＋未追跡で ignore 除外）、そうでなければ除外付き走査 */
export async function listWatchTargets(root: string): Promise<string[]> {
  const files = await gitLsFiles(root);
  return files ?? (await walkExcluding(root));
}

async function snapshot(root: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const targets = (await listWatchTargets(root)).filter((p) => !ignoredPath(p));
  await Promise.all(
    targets.map(async (p) => {
      try {
        const s = await stat(join(root, p));
        out.set(p, s.mtimeMs + ':' + s.size);
      } catch {
        /* 消えた */
      }
    }),
  );
  return out;
}

interface Watch {
  count: number;
  timer?: NodeJS.Timeout;
  stopped: boolean;
}

export class WatchManager {
  private watches = new Map<string, Watch>();
  private closed = false;

  constructor(private onChange: (workspaceId: string, paths: string[]) => void) {}

  watchedCount(): number {
    return this.watches.size;
  }
  isWatching(id: string): boolean {
    return this.watches.has(id);
  }

  /** 購読を 1 つ増やす。最初の購読で監視を始める */
  async acquire(id: string, root: string): Promise<void> {
    if (this.closed) return;
    const w = this.watches.get(id);
    if (w) {
      w.count++;
      return;
    }
    const nw: Watch = { count: 1, stopped: false };
    this.watches.set(id, nw);
    await this.start(id, root, nw);
  }

  /** 購読を 1 つ減らす。0 になったら監視を止める */
  release(id: string): void {
    const w = this.watches.get(id);
    if (!w) return;
    if (--w.count > 0) return;
    this.stop(id);
  }

  private async start(id: string, root: string, w: Watch): Promise<void> {
    let prev = await snapshot(root);
    const tick = async () => {
      if (w.stopped) return;
      try {
        const cur = await snapshot(root);
        if (w.stopped) return;
        const changed: string[] = [];
        for (const [p, v] of cur) if (prev.get(p) !== v) changed.push(p);
        for (const p of prev.keys()) if (!cur.has(p)) changed.push(p);
        prev = cur;
        if (changed.length) this.onChange(id, changed.slice(0, MAX_PATHS));
      } catch {
        /* 次の周期でやり直す */
      }
      if (!w.stopped) w.timer = setTimeout(tick, POLL_MS).unref();
    };
    if (!w.stopped) w.timer = setTimeout(tick, POLL_MS).unref();
  }

  private stop(id: string): void {
    const w = this.watches.get(id);
    if (!w) return;
    w.stopped = true;
    clearTimeout(w.timer);
    this.watches.delete(id);
  }

  close(): void {
    this.closed = true;
    for (const id of [...this.watches.keys()]) this.stop(id);
  }
}
