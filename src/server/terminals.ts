// FR-4: Workspaceごとに複数の端末（PTY）とリングバッファをサーバーで保持する。
import { randomUUID } from 'node:crypto';
import type { IPty } from 'node-pty';
import type { PtyGroup } from './pty';
import { shellLaunchEnv } from './shellEnv';

export const TERMINAL_BUFFER_LIMIT = 1024 * 1024;

/** 文字数の上限つき出力バッファ。超えたら古い分から捨てる */
export class RingBuffer {
  private chunks: string[] = [];
  private len = 0;
  constructor(readonly limit = TERMINAL_BUFFER_LIMIT) {}

  push(data: string): void {
    this.chunks.push(data);
    this.len += data.length;
    while (this.len > this.limit) {
      const over = this.len - this.limit;
      const head = this.chunks[0];
      if (head.length <= over) {
        this.chunks.shift();
        this.len -= head.length;
      } else {
        this.chunks[0] = head.slice(over);
        this.len -= over;
      }
    }
  }

  get size(): number {
    return this.len;
  }

  toString(): string {
    return this.chunks.join('');
  }
}

export interface TerminalInfo {
  id: string;
  workspaceId: string;
  pid: number;
}

interface Term {
  info: TerminalInfo;
  proc: IPty;
  buffer: RingBuffer;
  subs: Set<(d: string) => void>;
  exits: Set<() => void>;
}

export class Terminals {
  private byWs = new Map<string, Map<string, Term>>();

  constructor(
    private ptys: PtyGroup,
    private bufferLimit = TERMINAL_BUFFER_LIMIT,
  ) {}

  list(workspaceId: string): TerminalInfo[] {
    return [...(this.byWs.get(workspaceId)?.values() ?? [])].map((t) => t.info);
  }

  create(workspaceId: string, cwd: string, shell = process.env.SHELL || '/bin/sh'): TerminalInfo {
    const env = shellLaunchEnv(shell, process.env, process.env.LINEUP_DEMO_AGENTS === '1'); // demo のときだけ
    const proc = this.ptys.spawn(shell, [], cwd, 100, 30, { workspaceId, kind: 'terminal' }, env);
    const term: Term = {
      info: { id: randomUUID().slice(0, 8), workspaceId, pid: proc.pid },
      proc,
      buffer: new RingBuffer(this.bufferLimit),
      subs: new Set(),
      exits: new Set(),
    };
    let map = this.byWs.get(workspaceId);
    if (!map) this.byWs.set(workspaceId, (map = new Map()));
    map.set(term.info.id, term);
    this.ptys.onData(proc, (d) => {
      term.buffer.push(d);
      for (const fn of term.subs) fn(d);
    });
    // onExit は PtyGroup が後始末中は呼ばない。一覧からの除去は素の onExit で必ず行う
    proc.onExit(() => this.drop(term));
    return term.info;
  }

  private drop(term: Term) {
    const map = this.byWs.get(term.info.workspaceId);
    map?.delete(term.info.id);
    if (map?.size === 0) this.byWs.delete(term.info.workspaceId);
    for (const fn of term.exits) {
      try {
        fn();
      } catch {
        /* 切断済みのソケット */
      }
    }
  }

  private find(workspaceId: string, id: string): Term | undefined {
    return this.byWs.get(workspaceId)?.get(id);
  }

  /** 接続。保持済みの出力を返し、以降の出力を onData へ流す。detach は購読だけ外す（端末は残る） */
  attach(workspaceId: string, id: string, onData: (d: string) => void, onExit: () => void = () => {}) {
    const t = this.find(workspaceId, id);
    if (!t) return undefined;
    t.subs.add(onData);
    t.exits.add(onExit);
    return {
      buffer: t.buffer.toString(),
      write: (d: string) => t.proc.write(d),
      resize: (c: number, r: number) => t.proc.resize(c, r),
      detach: () => {
        t.subs.delete(onData);
        t.exits.delete(onExit);
      },
    };
  }

  /** 個別に閉じる。他の端末は残る */
  close(workspaceId: string, id: string): boolean {
    const t = this.find(workspaceId, id);
    if (!t) return false;
    try {
      t.proc.kill();
    } catch {
      /* 既に終わっている */
    }
    return true;
  }
}
