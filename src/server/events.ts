// イベント SSE（GET /api/events）の配信。ファイル監視は WatchManager の購読制（画面 SSE 接続 or プロセス稼働）。
import type { ServerResponse } from 'node:http';
import type { RunCompletedData } from '../shared/runCompletion';
import { WatchManager } from './watch';
import type { Workspaces } from './workspaces';

export type WorkbenchEvent =
  | { type: 'agent-state'; data: { id: string; state: string } }
  | { type: 'agent-warning'; data: { id: string; message: string } }
  | { type: 'files-changed'; data: { workspaceId: string; paths?: string[] } }
  | { type: 'run-completed'; data: RunCompletedData }
  | { type: 'workspace-added'; data: { id: string } }
  | { type: 'workspace-removed'; data: { id: string } };

/** クライアント1つあたりの未送信バイト数の上限。超えたら切断する（遅い相手でメモリを使い切らない） */
const MAX_QUEUE_BYTES = 1024 * 1024;

export class EventHub {
  private clients = new Set<ServerResponse>();
  private watcher: WatchManager;
  /** 作業場ごとに保持中の購読（画面・プロセス） */
  private held = new Map<string, { screen: boolean; proc: boolean }>();
  private closed = false;
  private syncing: Promise<void> = Promise.resolve();

  constructor(
    private workspaces: Workspaces,
    private hasProcess: (workspaceId: string) => boolean = () => false,
  ) {
    this.watcher = new WatchManager((workspaceId, paths) => this.emit({ type: 'files-changed', data: { workspaceId, paths } }));
  }

  listenerCount(): number {
    return this.clients.size;
  }
  watchedCount(): number {
    return this.watcher.watchedCount();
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
    void this.sync();
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    res.on('close', () => {
      clearInterval(ping);
      this.clients.delete(res);
      void this.sync();
    });
  }

  /** 作業場の一覧・画面接続・プロセス稼働に合わせて購読を増減する（直列化）。 */
  sync(): Promise<void> {
    this.syncing = this.syncing.then(() => this.doSync()).catch(() => undefined);
    return this.syncing;
  }

  private async doSync(): Promise<void> {
    if (this.closed) return;
    const list = await this.workspaces.list();
    if (this.closed) return;
    const screen = this.clients.size > 0;
    const alive = new Set(list.map((w) => w.id));
    for (const [id, h] of [...this.held]) {
      if (alive.has(id)) continue;
      if (h.screen) this.watcher.release(id);
      if (h.proc) this.watcher.release(id);
      this.held.delete(id);
    }
    for (const w of list) {
      const h = this.held.get(w.id) ?? { screen: false, proc: false };
      this.held.set(w.id, h);
      const proc = this.hasProcess(w.id);
      if (screen !== h.screen) {
        h.screen = screen;
        if (screen) await this.watcher.acquire(w.id, w.path);
        else this.watcher.release(w.id);
      }
      if (proc !== h.proc) {
        h.proc = proc;
        if (proc) await this.watcher.acquire(w.id, w.path);
        else this.watcher.release(w.id);
      }
    }
  }

  /** アプリ終了: 監視と接続をすべて解放する */
  close(): void {
    this.closed = true;
    this.watcher.close();
    for (const res of this.clients) res.destroy();
    this.clients.clear();
  }
}
