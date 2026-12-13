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

/** 状態機械が前の出力の末尾から持ち越す長さ（確認文がチャンク境界で割れても検出するため）。判定範囲ではない */
const CARRY_CHARS = 1024;

/**
 * 要対応の状態機械: 確認文の検出 → 利用者の入力 → 確認文が消えた／新しい出力で解除。
 * 解除は「入力があったか」と「入力後の出力に確認文が残るか」だけで決める。
 * 入力が無い間は、確認文が末尾 TAIL_CHARS より前に流れても要対応を維持する。自動で入力は送らない。
 */
export class AttentionTracker {
  /** none: 要対応でない / awaiting: 確認文検出済み・入力待ち / answered: 入力済み・解除待ち */
  phase: 'none' | 'awaiting' | 'answered' = 'none';
  reason?: string;
  private carry = '';
  constructor(private patterns: ReadonlyArray<{ pattern: string; reason: string }> = []) {}

  get active(): boolean {
    return this.phase !== 'none';
  }

  private match(text: string): string | undefined {
    for (const a of this.patterns) if (new RegExp(a.pattern).test(text)) return a.reason;
    return undefined;
  }

  /** 新しい出力を渡す */
  feed(chunk: string) {
    if (this.phase === 'awaiting') return; // 入力があるまで何が流れても維持する
    if (this.phase === 'answered') {
      // 入力後の新しい出力。確認文がまだ描かれているなら残り、そうでなければ解除
      const reason = this.match(stripAnsi(chunk));
      if (reason) this.reason = reason;
      else this.reset();
      return;
    }
    const raw = this.carry + chunk;
    const reason = this.match(stripAnsi(raw));
    if (reason) {
      this.phase = 'awaiting';
      this.reason = reason;
      this.carry = '';
    } else {
      this.carry = raw.slice(-CARRY_CHARS);
    }
  }

  /** 利用者の入力があった */
  input() {
    if (this.phase === 'awaiting') this.phase = 'answered';
  }

  private reset() {
    this.phase = 'none';
    this.reason = undefined;
    this.carry = '';
  }
}
