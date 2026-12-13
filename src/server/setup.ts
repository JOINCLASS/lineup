// Workspace作成後の準備コマンド。承認済み（ConfigTrust のハッシュ照合）の内容だけをシェルに渡す。
import { execFile } from 'node:child_process';
import { setupHash, type ConfigTrust } from './configTrust';

export interface SetupStep {
  command: string;
  exitCode: number | null;
  output: string;
}

export interface SetupResult {
  /** none: 指定なし / pending: 承認待ち（未実行） / running / succeeded / failed */
  state: 'none' | 'pending' | 'running' | 'succeeded' | 'failed';
  commands: string;
  hash: string | null;
  steps: SetupStep[];
}

const STEP_TIMEOUT_MS = 10 * 60 * 1000;
const OUTPUT_LIMIT = 100_000;

export class SetupRunner {
  private results = new Map<string, SetupResult>();

  constructor(private trust: ConfigTrust | undefined) {}

  get(id: string): SetupResult {
    return this.results.get(id) ?? { state: 'none', commands: '', hash: null, steps: [] };
  }

  /** 正規化済みの commands を受け取る。承認済みなら実行を始め、そうでなければ承認待ちを記録する */
  submit(id: string, cwd: string, commands: string): SetupResult {
    if (!commands) {
      this.results.set(id, { state: 'none', commands: '', hash: null, steps: [] });
    } else if (this.trust?.setupApproved(commands)) {
      this.start(id, cwd, commands);
    } else {
      this.results.set(id, { state: 'pending', commands, hash: setupHash(commands), steps: [] });
    }
    return this.get(id);
  }

  /** 承認待ちの内容のハッシュが expected と一致するときだけ承認を記録して実行する。不一致なら null */
  approve(id: string, cwd: string, expected: string): SetupResult | null {
    const cur = this.results.get(id);
    if (!this.trust || cur?.state !== 'pending' || cur.hash !== expected || !this.trust.approveSetup(cur.commands, expected)) return null;
    this.start(id, cwd, cur.commands);
    return this.get(id);
  }

  private start(id: string, cwd: string, commands: string): void {
    const result: SetupResult = { state: 'running', commands, hash: setupHash(commands), steps: [] };
    this.results.set(id, result);
    void this.run(result, cwd);
  }

  private async run(result: SetupResult, cwd: string): Promise<void> {
    for (const command of result.commands.split('\n')) {
      // 実行の直前にもう一度、承認済みの内容かを照合する（シェルへ渡る唯一の経路）
      if (!this.trust?.setupApproved(result.commands)) {
        result.state = 'failed';
        result.steps.push({ command, exitCode: null, output: '承認されていないため実行しない' });
        return;
      }
      const step = await runLine(command, cwd);
      result.steps.push(step);
      if (step.exitCode !== 0) {
        result.state = 'failed';
        return;
      }
    }
    result.state = 'succeeded';
  }
}

function runLine(command: string, cwd: string): Promise<SetupStep> {
  return new Promise((resolve) => {
    execFile('/bin/sh', ['-c', command], { cwd, timeout: STEP_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      const output = `${stdout}${stderr}`.slice(-OUTPUT_LIMIT);
      const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? ((err as { code: number }).code) : -1) : 0;
      resolve({ command, exitCode: code, output: err && code === -1 ? `${output}${err.message}` : output });
    });
  });
}
