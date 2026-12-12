// 候補の自動採点（固定式の純粋関数）。
// 総合点 = 検証点（通過 VERIFY_POINTS / 失敗 0 / 未実行 null）＋ 差分点（DIFF_POINTS を変更行数に応じ線形に減点、DIFF_MAX_LINES 以上で 0）
import type { VerifyResult } from './verify';

export const VERIFY_POINTS = 60;
export const DIFF_POINTS = 40;
/** この行数以上の変更で差分点は 0 */
export const DIFF_MAX_LINES = 200;

export interface RunScore {
  /** 総合点（0〜100 の整数） */
  total: number;
  /** 内訳。verify は未実行なら null（0 とみなさない）。LLM 点は別項目として後続で追加する */
  breakdown: { verify: number | null; diff: number };
  reasons: string[];
}

export function scoreCandidate(input: { verify?: VerifyResult; diffLines: number }): RunScore {
  const lines = Number.isFinite(input.diffLines) ? Math.max(0, Math.floor(input.diffLines)) : DIFF_MAX_LINES;
  const diff = Math.round(DIFF_POINTS * (1 - Math.min(lines, DIFF_MAX_LINES) / DIFF_MAX_LINES));
  const reasons: string[] = [];
  let verify: number | null = null;
  if (!input.verify) {
    reasons.push('検証なし（検証点は付けず、差分点のみで算出）');
  } else if (input.verify.state === 'passed') {
    verify = VERIFY_POINTS;
    reasons.push(`検証成功（+${VERIFY_POINTS}）`);
  } else {
    verify = 0;
    reasons.push(input.verify.timedOut ? '検証失敗（タイムアウト、+0）' : `検証失敗（終了コード ${input.verify.exitCode ?? '不明'}、+0）`);
  }
  reasons.push(`変更 ${lines} 行（差分点 ${diff}/${DIFF_POINTS}、${DIFF_MAX_LINES} 行以上で 0）`);
  const total = Math.min(100, Math.max(0, (verify ?? 0) + diff));
  return { total, breakdown: { verify, diff }, reasons };
}
