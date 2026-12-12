// PTY 出力から状態を判定する純粋関数（副作用なし）。ANSI 除去後の末尾だけを走査する。
import type { AgentStatusDetail } from '../shared/agentStatus';
import { DEFAULT_QUIET_SECONDS, type KindDefaults } from './agentKinds';
import { stripAnsi } from './agents';

/** 要対応（確認画面）の走査範囲。出力量に関わらずこの長さだけを見る */
export const TAIL_CHARS = 2000;
/** 処理中の印の走査範囲（確認画面より狭い。印が末尾から消えたかを見る） */
export const BUSY_TAIL_CHARS = 100;

export interface JudgeInput {
  /** 最後の出力からの経過ミリ秒 */
  quietMs: number;
}

/** 生の PTY 出力から状態を返す。exited は呼び出し側が扱う */
export function judgeOutput(kind: Pick<KindDefaults, 'busyPattern' | 'attentionPatterns' | 'quietSeconds'>, raw: string, input: JudgeInput): AgentStatusDetail {
  // ANSI 列が切れ目で分断されないよう、除去前に余裕を持って切り出す
  const tail = stripAnsi(raw.slice(-TAIL_CHARS * 4)).slice(-TAIL_CHARS);
  for (const a of kind.attentionPatterns ?? []) {
    if (new RegExp(a.pattern).test(tail)) return { status: 'needs-attention', attentionReason: a.reason };
  }
  if (kind.busyPattern && new RegExp(kind.busyPattern).test(tail.slice(-BUSY_TAIL_CHARS))) return { status: 'running' };
  const quietMs = (kind.quietSeconds ?? DEFAULT_QUIET_SECONDS) * 1000;
  return { status: input.quietMs >= quietMs ? 'idle' : 'running' };
}
