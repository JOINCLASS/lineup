// イベント SSE（GET /api/events）の配信と、作業場ごとのファイル監視。
import { readdir, stat } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { Workspaces } from './workspaces';

export type WorkbenchEvent =
  | { type: 'agent-state'; data: { id: string; state: string } }
  | { type: 'files-changed'; data: { workspaceId: string; paths?: string[] } }
  | { type: 'workspace-added'; data: { id: string } }
  | { type: 'workspace-removed'; data: { id: string } };

/** クライアント1つあたりの未送信バイト数の上限。超えたら切断する（遅い相手でメモリを使い切らない） */
const MAX_QUEUE_BYTES = 1024 * 1024;
/** 走査の間隔。1 回の走査で見つけた変更は 1 つのイベントにまとめる（debounce） */
const POLL_MS = 250;
const MAX_PATHS = 200;
const IGNORED = new Set(['node_modules', '.git']);

export const ignoredPath = (rel: string) => rel.split(/[\\/]/).some((s) => IGNORED.has(s));

/**
 * 除外（node_modules・.git）以外を走査して「相対パス → mtime:size」を返す。
 * fs.watch は環境によって EMFILE で使えず、再帰監視は除外もできないため、依存なしの定期走査にしている。
 */
async function snapshot(root: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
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
      try {
        const s = await stat(join(root, p));
        out.set(p, s.mtimeMs + ':' + s.size);
        if (e.isDirectory()) await walk(p);
      } catch {
        /* 走査中に消えた */
      }
    }
  };
  await walk('');
  return out;
}

interface Watch {
  timer?: NodeJS.Timeout;
  stopped: boolean;
}

export class EventHub {
  private clients = new Set<ServerResponse>();
  private watches = new Map<string, Watch>();
  private closed = false;
  private syncing: Promise<void> = Promise.resolve();

  constructor(private workspaces: Workspaces) {}

  listenerCount(): number {
    return this.clients.size;
  }
  watchedCount(): number {
    return this.watches.size;
  }

  emit(ev: WorkbenchEvent): void {
    const frame = `event: ${ev.type}\ndata: ${JSON.stringify(ev.data)}\n\n`;
    for (const res of this.clients) {
      if (res.writableLength > MAX_QUEUE_BYTES) {
        res.destroy(); // close イベントでリスナーが外れる
        continue;
      }
      res.write(frame);
    }
  }

  /** SSE 接続を登録する。切断（close）で必ず解放する。 */
  attach(res: ServerResponse): void {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    res.write(': connected\n\n');
    this.clients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    res.on('close', () => {
      clearInterval(ping);
      this.clients.delete(res);
    });
  }

  /** 作業場の一覧に合わせて監視を増減する（直列化）。 */
  sync(): Promise<void> {
    this.syncing = this.syncing.then(() => this.doSync()).catch(() => undefined);
    return this.syncing;
  }

  private async doSync(): Promise<void> {
    if (this.closed) return;
    const list = await this.workspaces.list();
    if (this.closed) return;
    const ids = new Set(list.map((w) => w.id));
    for (const id of [...this.watches.keys()]) if (!ids.has(id)) this.unwatch(id);
    await Promise.all(list.filter((w) => !this.watches.has(w.id)).map((w) => this.watchWorkspace(w.id, w.path)));
  }

  private async watchWorkspace(id: string, root: string): Promise<void> {
    const w: Watch = { stopped: false };
    this.watches.set(id, w);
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
        if (changed.length) this.emit({ type: 'files-changed', data: { workspaceId: id, paths: changed.slice(0, MAX_PATHS) } });
      } catch {
        /* 次の周期でやり直す */
      }
      if (!w.stopped) w.timer = setTimeout(tick, POLL_MS).unref();
    };
    w.timer = setTimeout(tick, POLL_MS).unref();
  }

  private unwatch(id: string): void {
    const w = this.watches.get(id);
    if (!w) return;
    w.stopped = true;
    clearTimeout(w.timer);
    this.watches.delete(id);
  }

  /** アプリ終了: 監視と接続をすべて解放する */
  close(): void {
    this.closed = true;
    for (const id of [...this.watches.keys()]) this.unwatch(id);
    for (const res of this.clients) res.destroy();
    this.clients.clear();
  }
}
