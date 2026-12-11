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
  } catch {
    /* 権限を直せなくても spawn 側のエラーに任せる */
  }
}

/**
 * PTY の集まり（サーバー1つ分）。エージェントも WebSocket の端末もここに登録し、終了時は closeAll で全部を片付ける。
 * 後始末を始めた PTY の onData / onExit は何もしない（Node の環境を片付ける最中に JS を呼んで落ちるのを避ける）。
 */
export class PtyGroup {
  private live = new Map<pty.IPty, Promise<void>>();
  private closing = new WeakSet<pty.IPty>();

  spawn(command: string, args: string[], cwd: string, cols = 100, rows = 30): pty.IPty {
    ensureHelperExecutable();
    const proc = pty.spawn(command, args, { name: 'xterm-256color', cols, rows, cwd, env: process.env as Record<string, string> });
    const exited = new Promise<void>((resolve) => {
      proc.onExit(() => {
        this.live.delete(proc);
        resolve();
      });
    });
    this.live.set(proc, exited);
    return proc;
  }

  /** onData の登録。後始末が始まったら何もせず、例外はログだけにして投げない */
  onData(proc: pty.IPty, fn: (data: string) => void): void {
    proc.onData((d) => {
      if (this.closing.has(proc)) return;
      try {
        fn(d);
      } catch (e) {
        console.error('AI Workbench: PTY の出力処理で例外', e);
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
        console.error('AI Workbench: PTY の終了処理で例外', err);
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

export function spawnPty(command: string, args: string[], cwd: string, cols = 100, rows = 30, group: PtyGroup = defaultGroup): pty.IPty {
  return group.spawn(command, args, cwd, cols, rows);
}
