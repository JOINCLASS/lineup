// T4: LLM 審査（任意・既定オフ）
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { AgentKind } from '../src/server/config';
import { scoreCandidate } from '../src/server/runScore';
import { withLlmReview } from '../src/server/runLlmReview';

const fake = join(__dirname, 'fixtures', 'fake-reviewer.mjs');
const approved: AgentKind = { id: 'fake', label: 'Fake', command: process.execPath, args: [fake], promptMode: 'immediate', installed: true };
let dir: string;
let mark: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'llm-review-'));
  mark = join(dir, 'mark');
  process.env.REVIEW_MARK = mark;
});
afterEach(() => {
  delete process.env.REVIEW_MARK;
  rmSync(dir, { recursive: true, force: true });
});
const base = () => scoreCandidate({ diffLines: 10 });
const ctx = { cwd: process.cwd(), prompt: 'review this diff' };

describe('withLlmReview', () => {
  test('既定では LLM 審査が呼ばれない', async () => {
    const s = await withLlmReview(base(), { ...ctx, approvedKinds: [approved], kindId: 'fake' });
    expect(existsSync(mark)).toBe(false);
    expect(s.llm).toBeNull();
    expect(s.reasons).toContain('審査なし');
  });

  test('有効化しても未承認の種別では呼ばれず「審査なし」が残る', async () => {
    const s = await withLlmReview(base(), { ...ctx, enabled: true, approvedKinds: [approved], kindId: 'other' });
    expect(existsSync(mark)).toBe(false);
    expect(s.llm).toBeNull();
    expect(s.reasons.some((r) => r.includes('審査なし'))).toBe(true);
  });

  test('設定が無効のときも審査されず「審査なし」になる', async () => {
    const s = await withLlmReview(base(), { ...ctx, enabled: false, approvedKinds: [approved], kindId: 'fake' });
    expect(existsSync(mark)).toBe(false);
    expect(s.reasons.some((r) => r.includes('審査なし'))).toBe(true);
  });

  test('承認済み種別では偽 CLI により LLM 点が別項目で付く', async () => {
    const s = await withLlmReview(base(), { ...ctx, enabled: true, approvedKinds: [approved], kindId: 'fake' });
    expect(existsSync(mark)).toBe(true);
    expect(s.llm).toEqual({ kind: 'fake', score: 85 });
  });

  test('LLM 点は総合点に混ざらない', async () => {
    const before = base();
    const s = await withLlmReview(before, { ...ctx, enabled: true, approvedKinds: [approved], kindId: 'fake' });
    expect(s.total).toBe(before.total);
    expect(s.breakdown).toEqual(before.breakdown);
  });

  test('審査は承認済み種別の既存の起動経路（buildLaunch の command/args）だけを使う', async () => {
    const withArgs: AgentKind = { ...approved, args: [fake, '--flag'] };
    const calls: Array<{ command: string; args: string[] }> = [];
    const s = await withLlmReview(base(), {
      ...ctx,
      enabled: true,
      approvedKinds: [withArgs],
      kindId: 'fake',
      exec: async (command, args) => {
        calls.push({ command, args });
        return 'SCORE: 70';
      },
    });
    expect(calls).toEqual([{ command: process.execPath, args: [fake, '--flag'] }]);
    expect(s.llm?.score).toBe(70);
  });

  test('出力から点が読めないときは審査なしの理由を残す', async () => {
    const s = await withLlmReview(base(), { ...ctx, enabled: true, approvedKinds: [approved], kindId: 'fake', exec: async () => 'no score' });
    expect(s.llm).toBeNull();
    expect(s.reasons.some((r) => r.includes('審査なし'))).toBe(true);
  });
});
