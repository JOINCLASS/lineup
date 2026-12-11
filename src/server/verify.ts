// 検証コマンドの実行（作業場を cwd にし、タイムアウトと出力サイズ上限を設ける）。
import { spawn } from 'node:child_process';

export interface VerifyResult {
  state: 'passed' | 'failed';
  exitCode: number | null;
  /** 出力の末尾（最大 64KB） */
  tail: string;
  durationMs: number;
  timedOut: boolean;
}

export const VERIFY_TAIL_BYTES = 64 * 1024;
/** 既定のタイムアウト（5 分） */
export const VERIFY_TIMEOUT_MS = 5 * 60 * 1000;

export function runVerify(cwd: string, command: string, timeoutMs = VERIFY_TIMEOUT_MS): Promise<VerifyResult> {
  return new Promise((resolve) => {
    const started = Date.now();
    let tail = Buffer.alloc(0);
    let timedOut = false;
    let done = false;
    const child = spawn('sh', ['-c', command], { cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const onData = (d: Buffer) => {
      tail = Buffer.concat([tail, d]);
      if (tail.length > VERIFY_TAIL_BYTES) tail = tail.subarray(tail.length - VERIFY_TAIL_BYTES);
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (child.pid) process.kill(-child.pid, 'SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
    }, timeoutMs);
    const finish = (exitCode: number | null, extra = '') => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (timedOut) extra = `${extra}\n[タイムアウト: ${timeoutMs}ms 超過]`;
      const text = Buffer.from(tail.toString('utf8') + extra).subarray(-VERIFY_TAIL_BYTES).toString('utf8');
      resolve({ state: exitCode === 0 && !timedOut ? 'passed' : 'failed', exitCode, tail: text, durationMs: Date.now() - started, timedOut });
    };
    child.on('error', (e) => finish(null, `\n${e.message}`));
    child.on('close', (code) => finish(code));
  });
}
