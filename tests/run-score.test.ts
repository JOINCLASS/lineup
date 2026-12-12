// T3: 候補の自動採点（固定式の純粋関数）
import { describe, expect, test } from 'vitest';
import { DIFF_MAX_LINES, DIFF_POINTS, scoreCandidate, VERIFY_POINTS } from '../src/server/runScore';
import type { VerifyResult } from '../src/server/verify';

const vr = (state: 'passed' | 'failed'): VerifyResult => ({ state, exitCode: state === 'passed' ? 0 : 1, tail: '', durationMs: 1, timedOut: false });

describe('scoreCandidate', () => {
  test('検証成功で差分が小さい候補は検証失敗の候補より高い', () => {
    expect(scoreCandidate({ verify: vr('passed'), diffLines: 10 }).total).toBeGreaterThan(scoreCandidate({ verify: vr('failed'), diffLines: 10 }).total);
  });

  test('検証成功で差分が小さい候補は差分が大きい候補より高い', () => {
    expect(scoreCandidate({ verify: vr('passed'), diffLines: 10 }).total).toBeGreaterThan(scoreCandidate({ verify: vr('passed'), diffLines: 150 }).total);
  });

  test('差分点の境界値（0 行・上限ちょうど・上限超過）', () => {
    expect(scoreCandidate({ verify: vr('passed'), diffLines: 0 }).breakdown.diff).toBe(DIFF_POINTS);
    expect(scoreCandidate({ verify: vr('passed'), diffLines: 0 }).total).toBe(VERIFY_POINTS + DIFF_POINTS);
    expect(scoreCandidate({ verify: vr('passed'), diffLines: DIFF_MAX_LINES }).breakdown.diff).toBe(0);
    expect(scoreCandidate({ verify: vr('passed'), diffLines: DIFF_MAX_LINES + 1 }).breakdown.diff).toBe(0);
    expect(scoreCandidate({ verify: vr('passed'), diffLines: DIFF_MAX_LINES / 2 }).breakdown.diff).toBe(DIFF_POINTS / 2);
  });

  test('検証が未実行なら検証点を 0 とせず「検証なし」を理由に残し差分点のみで算出する', () => {
    const s = scoreCandidate({ diffLines: 0 });
    expect(s.breakdown.verify).toBeNull();
    expect(s.total).toBe(DIFF_POINTS);
    expect(s.reasons.some((r) => r.includes('検証なし'))).toBe(true);
  });

  test('理由に検証結果と変更行数の根拠が含まれる', () => {
    const ok = scoreCandidate({ verify: vr('passed'), diffLines: 12 });
    expect(ok.reasons.some((r) => r.includes('検証') && r.includes('成功'))).toBe(true);
    expect(ok.reasons.some((r) => r.includes('12'))).toBe(true);
    expect(scoreCandidate({ verify: vr('failed'), diffLines: 3 }).reasons.some((r) => r.includes('検証') && r.includes('失敗'))).toBe(true);
  });

  test('点数は常に 0〜100 に収まる', () => {
    for (const verify of [undefined, vr('passed'), vr('failed')]) {
      for (const diffLines of [-5, 0, 1, 99, 200, 201, 1e9, Number.NaN]) {
        const s = scoreCandidate({ verify, diffLines });
        expect(s.total).toBeGreaterThanOrEqual(0);
        expect(s.total).toBeLessThanOrEqual(100);
      }
    }
  });
});
