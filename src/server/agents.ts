// エージェントセッション（PTY）。出力はメモリ上の上限付きバッファに保持する。
import { randomUUID } from 'node:crypto';
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { IPty } from 'node-pty';
import type { AgentKind } from './config';
import { PtyGroup } from './pty';

const MAX_BUFFER = 256 * 1024;

export class AgentError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export interface AgentSession {
  id: string;
  workspaceId: string;
  kindId: string;
  status: 'running' | 'idle' | 'exited';
  exitCode: number | null;
  startedAt: number;
  lastOutput: string;
}

interface Internal {
  info: AgentSession;
  proc: IPty;
  buffer: string;
  listeners: Set<(data: string) => void>;
  timer?: NodeJS.Timeout;
}

export class Agents {
  private sessions = new Map<string, Internal>();
  /** 状態（running/idle/exited）が変わったときの通知先 */
  onState?: (id: string, state: AgentSession['status']) => void;
  constructor(
    private idleMs: number,
    private logRoot?: string,
    readonly ptys: PtyGroup = new PtyGroup(),
  ) {}

  start(kind: AgentKind | undefined, workspaceId: string, cwd: string, prompt?: string, logName = workspaceId): AgentSession {
    if (!kind) throw new AgentError('不明なエージェント種別');
    if (!kind.installed) throw new AgentError(`未導入: ${kind.command}`);
    const proc = this.ptys.spawn(kind.command, kind.args, cwd);
    const s: Internal = {
      proc,
      buffer: '',
      listeners: new Set(),
      info: {
        id: randomUUID(),
        workspaceId,
        kindId: kind.id,
        status: 'running',
        exitCode: null,
        startedAt: Date.now(),
        lastOutput: '',
      },
    };
    // FR-13: 出力を <logRoot>/<作業場>/<種別>-<日時>.log に追記する（環境変数の値は書かない）
    let logFile: string | undefined;
    let logQueue: Promise<unknown> = Promise.resolve();
    if (this.logRoot) {
      const dir = join(this.logRoot, logName.replace(/[^\w.-]+/g, '_'));
      logFile = join(dir, `${kind.id}-${new Date().toISOString().replace(/[:.]/g, '-')}-${s.info.id.slice(0, 6)}.log`);
      logQueue = mkdir(dir, { recursive: true }).catch(() => undefined);
    }
    const arm = () => {
      clearTimeout(s.timer);
      s.timer = setTimeout(() => {
        if (s.info.status === 'running') this.setState(s, 'idle');
      }, this.idleMs);
    };
    this.ptys.onData(proc, (d) => {
      if (logFile) {
        const f = logFile;
        logQueue = logQueue.then(() => appendFile(f, d)).catch(() => undefined);
      }
      s.buffer = (s.buffer + d).slice(-MAX_BUFFER);
      s.info.lastOutput = s.buffer.slice(-1000);
      if (s.info.status !== 'exited') {
        this.setState(s, 'running');
        arm();
      }
      for (const l of s.listeners) l(d);
    });
    this.ptys.onExit(proc, ({ exitCode }) => {
      clearTimeout(s.timer);
      s.info.exitCode = exitCode;
      this.setState(s, 'exited');
    });
    arm();
    this.sessions.set(s.info.id, s);
    if (prompt) proc.write(prompt + '\r');
    return s.info;
  }

  private setState(s: Internal, state: AgentSession['status']) {
    if (s.info.status === state) return;
    s.info.status = state;
    this.onState?.(s.info.id, state);
  }

  private get(id: string): Internal {
    const s = this.sessions.get(id);
    if (!s) throw new AgentError('エージェントが見つからない', 404);
    return s;
  }

  list(workspaceId?: string): AgentSession[] {
    return [...this.sessions.values()].map((s) => s.info).filter((i) => !workspaceId || i.workspaceId === workspaceId);
  }
  has(id: string): boolean {
    return this.sessions.has(id);
  }
  input(id: string, data: string) {
    const s = this.get(id);
    if (s.info.status === 'exited') throw new AgentError('終了済み');
    s.proc.write(data);
  }
  resize(id: string, cols: number, rows: number) {
    const s = this.get(id);
    if (s.info.status !== 'exited') s.proc.resize(cols, rows);
  }
  stop(id: string) {
    const s = this.get(id);
    if (s.info.status !== 'exited') s.proc.kill();
  }
  output(id: string, tail = 4000): string {
    return this.get(id).buffer.slice(-tail);
  }
  subscribe(id: string, fn: (d: string) => void): () => void {
    const s = this.get(id);
    s.listeners.add(fn);
    return () => s.listeners.delete(fn);
  }
  /** 全 PTY（エージェント・端末）を終わらせて、終了を待つ */
  stopAll(): Promise<void> {
    return this.ptys.closeAll();
  }
}
