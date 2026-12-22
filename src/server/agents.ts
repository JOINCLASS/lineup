// エージェントセッション（PTY）。出力はメモリ上の上限付きバッファに保持する。
import { randomUUID } from 'node:crypto';
import { appendFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { IPty } from 'node-pty';
import type { AgentKind } from './config';
import type { AgentStatus } from '../shared/agentStatus';
import { AttentionTracker, judgeOutput } from './agentJudge';
import { DEFAULT_QUIET_SECONDS, modelArgs } from './agentKinds';
import { PtyGroup } from './pty';

const MAX_BUFFER = 256 * 1024;
/** ready モードで readyPattern を待つ上限（ミリ秒）。Agents.readyTimeoutMs で変更できる */
export const READY_TIMEOUT_MS = 15_000;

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
  status: AgentStatus;
  /** needs-attention のときだけ設定する固定の日本語文言 */
  attentionReason?: string;
  exitCode: number | null;
  /** 利用者が停止 API で止めたとき 'user' */
  stoppedBy?: 'user';
  startedAt: number;
  /** 終了時刻（exited のとき） */
  endedAt?: number;
  lastOutput: string;
  /** Agent プロセスの PID（使用量のセッション結び付けに使う） */
  pid?: number;
}

// ANSI 制御列（CSI・OSC・DCS 等・その他の ESC 列）と制御文字を除く
const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[PX^_][^\x1b]*\x1b\\|\x1b[@-Z\\-_]/g;
export function stripAnsi(text: string): string {
  return text
    .replace(ANSI, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '');
}

function compilePattern(src: string | undefined): RegExp | undefined {
  if (!src) return undefined;
  try {
    return new RegExp(src);
  } catch {
    return undefined; // 不正な正規表現は秒数判定にフォールバック
  }
}

export interface Launch {
  command: string;
  args: string[];
  /** 実際に使うモード。arg が使えない種別は ready に落とす */
  mode: 'arg' | 'ready' | 'immediate';
}

/**
 * 起動コマンド・引数配列・モードを決める純粋関数。シェルは通さず、指示文は引数配列の 1 要素になる。
 *
 * 各 CLI の引数の確認結果（確認日: 2026-12-12）
 * - この無人セッションでは各 CLI の --help を実行できなかったため、公式ドキュメントの記載に基づく。
 *   版は未確認（実機の版は README の fixture 記述に追記すること）。
 * - claude: `claude [options] [prompt]`。prompt を位置引数で渡すと対話セッションが開始する
 *   （非対話は -p/--print なので使わない）。先頭が - の指示は commander の `--` 以降が位置引数になる性質を使う。
 * - gemini: `-i, --prompt-interactive` は指示を実行した後も対話を続ける（-p は非対話なので使わない）。
 *   yargs は `-i <値>` の値が - で始まると別オプションと解釈し得るため、その場合は `--prompt-interactive=<値>` で渡す。
 * - codex: `codex [PROMPT]` で対話が始まるが、既定は ready（agentKinds の既定値）。arg に上書きされた場合のみ位置引数。
 *   先頭が - の場合は claude と同じく `--` を挿入する。`codex exec` は非対話なので使わない。
 * - aider: `--message` は処理後に終了する非対話の形なので採用しない。対話継続の形が無いため arg は ready に落とす。
 * - その他（ollama 等）: 対話継続の引数が確認できないので arg は ready に落とす。
 */
export function buildLaunch(kind: Pick<AgentKind, 'id' | 'command' | 'args' | 'promptMode'>, prompt?: string, model?: string, sessionId?: string): Launch {
  const base = model === undefined ? [...kind.args] : modelArgs(kind, model);
  if (sessionId && kind.id === 'claude') base.push('--session-id', sessionId); // 使用量をこのセッションの jsonl だけから数える
  const mode = kind.promptMode;
  if (mode !== 'arg') return { command: kind.command, args: base, mode };
  if (!prompt) return { command: kind.command, args: base, mode };
  const dash = prompt.startsWith('-');
  switch (kind.id) {
    case 'claude':
    case 'codex':
      return { command: kind.command, args: dash ? [...base, '--', prompt] : [...base, prompt], mode };
    case 'gemini':
      return {
        command: kind.command,
        args: dash ? [...base, `--prompt-interactive=${prompt}`] : [...base, '-i', prompt],
        mode,
      };
    default:
      return { command: kind.command, args: base, mode: 'ready' };
  }
}

interface Internal {
  idle?: RegExp;
  /** busyPattern・attentionPattern による判定を使う種別（claude・gemini 等） */
  judge?: Pick<AgentKind, 'busyPattern' | 'attentionPatterns' | 'quietSeconds'>;
  /** 要対応の状態機械（judge を使う種別のみ） */
  attention?: AttentionTracker;
  info: AgentSession;
  proc: IPty;
  buffer: string;
  /** これまでに受け取った出力の総量（文字数）。単調増加で、出力の位置として使う */
  total: number;
  listeners: Set<(data: string) => void>;
  timer?: NodeJS.Timeout;
  /** ready 待ちの指示文を書き込む関数（書き込み済みなら undefined） */
  deliver?: (timedOut: boolean) => void;
  readyTimer?: NodeJS.Timeout;
}

export class Agents {
  private sessions = new Map<string, Internal>();
  private waiters = new Set<(info: AgentSession) => void>();
  /** 状態（running/idle/exited）が変わったときの通知先 */
  onState?: (id: string, state: AgentStatus) => void;
  /** 警告（ready 待ちのタイムアウト等）の通知先 */
  onWarning?: (id: string, message: string) => void;
  /** ready モードの待機上限（ミリ秒） */
  readyTimeoutMs = READY_TIMEOUT_MS;
  constructor(
    private idleMs: number,
    private logRoot?: string,
    readonly ptys: PtyGroup = new PtyGroup(),
  ) {}

  start(kind: AgentKind | undefined, workspaceId: string, cwd: string, prompt?: string, logName = workspaceId, model?: string, sessionId?: string): AgentSession {
    if (!kind) throw new AgentError('不明なエージェント種別');
    if (!kind.installed) throw new AgentError(`未導入: ${kind.command}`);
    const launch = buildLaunch(kind, prompt, model, sessionId);
    const judge = !!(kind.busyPattern || kind.attentionPatterns?.length);
    const proc = this.ptys.spawn(launch.command, launch.args, cwd, 100, 30, { workspaceId, kind: 'agent' });
    const s: Internal = {
      proc,
      idle: judge ? undefined : compilePattern(kind.idlePattern),
      judge: judge ? kind : undefined,
      attention: judge ? new AttentionTracker(kind.attentionPatterns) : undefined,
      buffer: '',
      total: 0,
      listeners: new Set(),
      info: {
        id: randomUUID(),
        workspaceId,
        kindId: kind.id,
        status: 'running',
        exitCode: null,
        startedAt: Date.now(),
        lastOutput: '',
        ...(proc.pid ? { pid: proc.pid } : {}),
      },
    };
    // FR-13: 出力を <logRoot>/<Workspace>/<種別>-<日時>.log に追記する（環境変数の値は書かない）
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
      s.total += d.length;
      s.info.lastOutput = s.buffer.slice(-1000);
      s.attention?.feed(d);
      if (s.info.status !== 'exited' && s.judge) {
        this.evaluate(s, 0);
        clearTimeout(s.timer);
        if (s.info.status !== 'needs-attention') {
          const ms = (s.judge.quietSeconds ?? DEFAULT_QUIET_SECONDS) * 1000;
          s.timer = setTimeout(() => this.evaluate(s, ms), ms);
        }
      } else if (s.info.status !== 'exited') {
        if (s.idle?.test(stripAnsi(s.buffer.slice(-500)))) {
          clearTimeout(s.timer);
          this.setState(s, 'idle');
        } else {
          this.setState(s, 'running');
          if (!s.idle) arm();
        }
      }
      s.deliver?.(false);
      for (const l of s.listeners) l(d);
    });
    this.ptys.onExit(proc, ({ exitCode }) => {
      clearTimeout(s.timer);
      clearTimeout(s.readyTimer);
      s.deliver = undefined;
      s.info.exitCode = exitCode;
      s.info.endedAt = Date.now();
      this.setState(s, 'exited');
    });
    if (!s.idle && !s.judge) arm(); // idlePattern を持つ種別は無出力秒数では idle にしない
    this.sessions.set(s.info.id, s);
    if (prompt && launch.mode !== 'arg') {
      const ready = launch.mode === 'ready' ? compilePattern(kind.readyPattern) : undefined;
      if (!ready) {
        proc.write(prompt + '\r'); // immediate（readyPattern が無い／不正な ready も同様）
      } else {
        // 待機はタイマーと出力イベントで行うので、他の処理をブロックしない
        s.deliver = (timedOut) => {
          // FR-4: 確認画面の間は書き込まない。解消後の出力で再判定する
          if (s.info.status === 'needs-attention') {
            if (timedOut) s.readyTimer = setTimeout(() => s.deliver?.(true), this.readyTimeoutMs);
            return;
          }
          if (!timedOut && !ready.test(stripAnsi(s.buffer.slice(-2000)))) return;
          s.deliver = undefined;
          clearTimeout(s.readyTimer);
          if (s.info.status === 'exited') return;
          proc.write(prompt + '\r');
          if (timedOut) this.onWarning?.(s.info.id, `readyPattern に一致する出力が ${this.readyTimeoutMs}ms 以内に出なかったため、指示文を書き込みました（${kind.id}）`);
        };
        s.readyTimer = setTimeout(() => s.deliver?.(true), this.readyTimeoutMs);
      }
    }
    return s.info;
  }

  /** 判定関数で状態を更新する（quietMs は最後の出力からの経過） */
  private evaluate(s: Internal, quietMs: number) {
    if (!s.judge || s.info.status === 'exited') return;
    if (s.attention?.active) return this.setState(s, 'needs-attention', s.attention.reason);
    // 要対応は状態機械が決める。ここでは処理中／入力待ちだけを判定する
    const r = judgeOutput({ ...s.judge, attentionPatterns: undefined }, s.buffer, { quietMs });
    this.setState(s, r.status, r.attentionReason);
  }

  private setState(s: Internal, state: AgentStatus, reason?: string) {
    s.info.attentionReason = state === 'needs-attention' ? reason : undefined;
    if (s.info.status === state) return;
    s.info.status = state;
    for (const w of [...this.waiters]) w(s.info);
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
  /** 入力を送り、送った時点の出力の位置を返す（wait の since に渡すと入力後の出力のみ得られる） */
  input(id: string, data: string): number {
    const s = this.get(id);
    if (s.info.status === 'exited') throw new AgentError('終了済み');
    const position = s.total;
    s.attention?.input();
    s.proc.write(data);
    return position;
  }
  /** 現在の出力の位置 */
  position(id: string): number {
    return this.get(id).total;
  }
  /** 位置 since 以降の出力（ANSI 除去後）。バッファから失われた分は最古から返し truncated: true */
  outputSince(id: string, since: number): { output: string; position: number; truncated: boolean } {
    const s = this.get(id);
    const oldest = s.total - s.buffer.length;
    const from = Math.min(Math.max(since, oldest), s.total);
    return { output: stripAnsi(s.buffer.slice(from - oldest)), position: s.total, truncated: since < oldest };
  }
  resize(id: string, cols: number, rows: number) {
    const s = this.get(id);
    if (s.info.status !== 'exited') s.proc.resize(cols, rows);
  }
  stop(id: string) {
    const s = this.get(id);
    if (s.info.status !== 'exited') {
      s.info.stoppedBy = 'user';
      s.proc.kill();
    }
  }
  output(id: string, tail = 4000, plain = false): string {
    const buf = this.get(id).buffer;
    return plain ? stripAnsi(buf).slice(-tail) : buf.slice(-tail);
  }
  /** until の状態になるまで待つ（idle は exited でも成立）。timeoutMs 内に成立しなければ timedOut: true */
  wait(id: string, until: 'idle' | 'exited', timeoutMs: number): Promise<{ timedOut: boolean; session: AgentSession }> {
    const s = this.get(id);
    const ok = () => s.info.status === 'exited' || (until === 'idle' && (s.info.status === 'idle' || s.info.status === 'needs-attention'));
    if (ok()) return Promise.resolve({ timedOut: false, session: { ...s.info } });
    return new Promise((resolve) => {
      const done = (timedOut: boolean) => {
        clearTimeout(timer);
        this.waiters.delete(check);
        resolve({ timedOut, session: { ...s.info } });
      };
      const check = (info: AgentSession) => {
        if (info.id === id && ok()) done(false);
      };
      const timer = setTimeout(() => done(true), timeoutMs);
      this.waiters.add(check);
    });
  }
  /** 出力（ANSI 除去後・末尾 MAX_BUFFER 文字）が re に一致するまで待つ。exited なら即返る */
  waitPattern(id: string, re: RegExp, timeoutMs: number, since?: number): Promise<{ timedOut: boolean; session: AgentSession }> {
    const s = this.get(id);
    const ok = () => s.info.status === 'exited' || re.test(since === undefined ? stripAnsi(s.buffer) : this.outputSince(id, since).output);
    if (ok()) return Promise.resolve({ timedOut: false, session: { ...s.info } });
    return new Promise((resolve) => {
      const done = (timedOut: boolean) => {
        clearTimeout(timer);
        s.listeners.delete(check);
        this.waiters.delete(check);
        resolve({ timedOut, session: { ...s.info } });
      };
      const check = () => {
        if (ok()) done(false);
      };
      const timer = setTimeout(() => done(true), timeoutMs);
      s.listeners.add(check); // 出力のたびに判定
      this.waiters.add(check); // exited への遷移でも判定
    });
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
