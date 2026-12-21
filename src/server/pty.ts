// node-pty の spawn。npm の展開によっては prebuilds の spawn-helper に実行権限が無く
// posix_spawnp が失敗するため、初回に権限を補ってから起動する。
import { chmodSync, existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import * as pty from 'node-pty';

let fixed = false;
function ensureHelperExecutable() {
  if (fixed) return;
  fixed = true;
  try {
    const dir = join(dirname(createRequire(import.meta.url).resolve('node-pty/package.json')), 'prebuilds');
    if (!existsSync(dir)) return;
    for (const d of readdirSync(dir)) {
      const helper = join(dir, d, 'spawn-helper');
      if (existsSync(helper)) chmodSync(helper, 0o755);
    }
  } catch (e) {
    // 起動は spawn 側のエラーに任せるが、原因を追えるよう理由は残す
    console.warn('Lineup: node-pty の spawn-helper に実行権限を付けられない', e);
  }
}

/** PTY がどのWorkspaceの何か（Workspaceの削除時に稼働中の一覧を出すため） */
export interface PtyMeta {
  workspaceId: string;
  kind: 'agent' | 'terminal';
}

/**
 * PTY の集まり（サーバー1つ分）。エージェントも WebSocket の端末もここに登録し、終了時は closeAll で全部を片付ける。
 * 後始末を始めた PTY の onData / onExit は何もしない（Node の環境を片付ける最中に JS を呼んで落ちるのを避ける）。
 */
export class PtyGroup {
  private live = new Map<pty.IPty, Promise<void>>();
  private closing = new WeakSet<pty.IPty>();

  private meta = new Map<pty.IPty, PtyMeta>();
  /** PTY の起動・終了のたびに呼ばれる（ファイル監視の購読同期に使う） */
  onLiveChange?: () => void;

  /** 稼働中の PTY のうち、Workspace ID が一致するものの（種別・pid） */
  liveOf(workspaceId: string): Array<{ kind: PtyMeta['kind']; pid: number }> {
    return [...this.live.keys()]
      .map((p) => ({ p, m: this.meta.get(p) }))
      .filter(({ m }) => m?.workspaceId === workspaceId)
      .map(({ p, m }) => ({ kind: m!.kind, pid: p.pid }));
  }

  /** Workspaceの PTY を全部 kill して終了を待つ（onExit は通常どおり呼ばれる）。残れば SIGKILL */
  async killWorkspace(workspaceId: string, timeoutMs = 2500): Promise<void> {
    const targets = [...this.live].filter(([p]) => this.meta.get(p)?.workspaceId === workspaceId);
    await Promise.all(
      targets.map(async ([proc, exited]) => {
        const wait = (ms: number) =>
          new Promise<boolean>((resolve) => {
            const t = setTimeout(() => resolve(false), ms);
            void exited.then(() => {
              clearTimeout(t);
              resolve(true);
            });
          });
        try {
          proc.kill();
        } catch {
          /* 既に終わっている */
        }
        if (await wait(timeoutMs)) return;
        try {
          process.kill(proc.pid, 'SIGKILL');
        } catch {
          /* 既に終わっている */
        }
        await wait(500);
      }),
    );
  }

  spawn(command: string, args: string[], cwd: string, cols = 100, rows = 30, meta?: PtyMeta, env: Record<string, string | undefined> = process.env): pty.IPty {
    ensureHelperExecutable();
    const proc = pty.spawn(command, args, { name: 'xterm-256color', cols, rows, cwd, env: env as Record<string, string> });
    if (meta) this.meta.set(proc, meta);
    const exited = new Promise<void>((resolve) => {
      proc.onExit(() => {
        this.live.delete(proc);
        this.meta.delete(proc);
        resolve();
        this.onLiveChange?.();
      });
    });
    this.live.set(proc, exited);
    this.onLiveChange?.();
    return proc;
  }

  /** onData の登録。後始末が始まったら何もせず、例外はログだけにして投げない */
  onData(proc: pty.IPty, fn: (data: string) => void): void {
    proc.onData((d) => {
      if (this.closing.has(proc)) return;
      try {
        fn(d);
      } catch (e) {
        console.error('Lineup: PTY の出力処理で例外', e);
      }
    });
  }

  /** onExit の登録。onData と同じく、後始末中は何もせず例外は握りつぶす */
  onExit(proc: pty.IPty, fn: (e: { exitCode: number; signal?: number }) => void): void {
    proc.onExit((e) => {
      if (this.closing.has(proc)) return;
      try {
        fn(e);
      } catch (err) {
        console.error('Lineup: PTY の終了処理で例外', err);
      }
    });
  }

  get size(): number {
    return this.live.size;
  }

  /** 全 PTY を kill して onExit を待つ。timeoutMs を過ぎても残っていれば SIGKILL（その後も短く待つ） */
  async closeAll(timeoutMs = 2500): Promise<void> {
    const wait = (p: Promise<void>, ms: number) =>
      new Promise<boolean>((resolve) => {
        const t = setTimeout(() => resolve(false), ms);
        void p.then(() => {
          clearTimeout(t);
          resolve(true);
        });
      });
    await Promise.all(
      [...this.live].map(async ([proc, exited]) => {
        this.closing.add(proc);
        try {
          proc.kill();
        } catch {
          /* 既に終わっている */
        }
        if (await wait(exited, timeoutMs)) return;
        try {
          process.kill(proc.pid, 'SIGKILL');
        } catch {
          /* 既に終わっている */
        }
        await wait(exited, 500);
      }),
    );
  }
}

const defaultGroup = new PtyGroup();

export function spawnPty(command: string, args: string[], cwd: string, cols = 100, rows = 30, group: PtyGroup = defaultGroup, meta?: PtyMeta): pty.IPty {
  return group.spawn(command, args, cwd, cols, rows, meta);
}
