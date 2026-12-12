// 任意の LLM 審査（既定オフ）。承認済み種別（loadConfig の結果）の起動経路 buildLaunch だけを使い、
// LLM 点は機械採点の総合点に混ぜず `llm` として別項目で保持する。
import { spawn } from 'node:child_process';
import { buildLaunch } from './agents';
import type { AgentKind } from './config';
import type { RunScore } from './runScore';

export const REVIEW_TIMEOUT_MS = 2 * 60 * 1000;
export const NO_REVIEW = '審査なし';

export interface ScoreWithLlm extends RunScore {
  /** LLM 点（0〜100）。審査していなければ null。総合点 total には含めない */
  llm: { kind: string; score: number } | null;
}

export type ReviewExec = (command: string, args: string[], input: string, cwd: string) => Promise<string>;

export interface ReviewOptions {
  /** 既定 false（オフ） */
  enabled?: boolean;
  kindId?: string;
  /** 承認済みの設定から得た種別。ここに無い種別は審査しない */
  approvedKinds: AgentKind[];
  cwd: string;
  prompt: string;
  exec?: ReviewExec;
}

const defaultExec: ReviewExec = (command, args, input, cwd) =>
  new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ['pipe', 'pipe', 'ignore'] });
    let out = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), REVIEW_TIMEOUT_MS);
    child.stdout.on('data', (d: Buffer) => (out += d.toString('utf8')));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', () => {
      clearTimeout(timer);
      resolve(out);
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });

export function parseReviewScore(output: string): number | null {
  const m = /SCORE:\s*(\d{1,3})\b/i.exec(output);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 0 && n <= 100 ? n : null;
}

export async function withLlmReview(score: RunScore, opts: ReviewOptions): Promise<ScoreWithLlm> {
  const skip = (why: string): ScoreWithLlm => ({ ...score, reasons: [...score.reasons, why === NO_REVIEW ? NO_REVIEW : `${NO_REVIEW}（${why}）`], llm: null });
  if (!opts.enabled) return skip(NO_REVIEW);
  const kind = opts.kindId ? opts.approvedKinds.find((k) => k.id === opts.kindId) : undefined;
  if (!kind) return skip('未承認の種別');
  const launch = buildLaunch(kind, opts.prompt);
  try {
    const output = await (opts.exec ?? defaultExec)(launch.command, launch.args, opts.prompt, opts.cwd);
    const n = parseReviewScore(output);
    if (n === null) return skip('審査結果を読み取れない');
    return { ...score, reasons: [...score.reasons, `LLM 審査 ${n}/100（${kind.id}、総合点には含めない）`], llm: { kind: kind.id, score: n } };
  } catch {
    return skip('審査の実行に失敗');
  }
}
