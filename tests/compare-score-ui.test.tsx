import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { CompareBoard } from '../src/web/components/CompareBoard';
import { ToastStack } from '../src/web/components/Toasts';
import { createToastStore, TOAST_TTL_MS } from '../src/web/toastState';
import type { CompareCandidate, RunCompareData } from '../src/web/types';

const cand = (o: Partial<CompareCandidate> & { id: string }): CompareCandidate => ({
  kind: 'claude', branch: `try/${o.id}`, state: 'exited', elapsedMs: 0, changedFiles: 1, additions: 3, deletions: 1,
  verify: { state: 'passed', exitCode: 0, tail: '', durationMs: 1, timedOut: false },
  score: { total: 90, breakdown: { verify: 60, diff: 30 }, reasons: ['検証成功（+60）', '変更 4 行'], llm: null },
  durationMs: 65000, tokens: null, costUsd: null,
  ...o,
});
const render = (candidates: CompareCandidate[]) => {
  const data: RunCompareData = { runId: 'r1', baseBranch: 'main', adopted: null, verifyCommand: null, candidates };
  return renderToStaticMarkup(createElement(CompareBoard, {
    data, files: [], onPick: () => {}, onFile: () => {}, onVerify: () => {}, onAdopt: () => {},
  }));
};

describe('比較画面の採点表示', () => {
  test('総合点・内訳・理由が表示される', () => {
    const html = render([cand({ id: 'a' })]);
    expect(html).toContain('総合点');
    expect(html).toContain('90');
    expect(html).toContain('検証点');
    expect(html).toContain('差分点');
    expect(html).toContain('検証成功（+60）');
    expect(html).toContain('変更 4 行');
  });

  test('LLM 点は別項目。審査なしのときは理由に出る', () => {
    const none = render([cand({ id: 'a', score: { total: 40, breakdown: { verify: null, diff: 40 }, reasons: ['審査なし'], llm: null } })]);
    expect(none).toContain('LLM 点');
    expect(none).toContain('審査なし');
    const some = render([cand({ id: 'a', score: { total: 90, breakdown: { verify: 60, diff: 30 }, reasons: [], llm: { kind: 'claude', score: 77 } } })]);
    expect(some).toContain('77');
  });

  test('所要時間が候補ごとに表示される', () => {
    const html = render([cand({ id: 'a', durationMs: 65000 }), cand({ id: 'b', durationMs: 7000 })]);
    expect(html).toContain('1分5秒');
    expect(html).toContain('7秒');
  });

  test('tokens・costUsd が null は「不明」で 0 にならない', () => {
    const html = render([cand({ id: 'a' })]);
    expect(html).toMatch(/トークン<\/dt><dd>不明<\/dd>/);
    expect(html).toMatch(/費用<\/dt><dd>不明<\/dd>/);
  });

  test('数値がある候補は数値を表示する', () => {
    const html = render([cand({ id: 'a', tokens: 1234, costUsd: 0.0123 })]);
    expect(html).toContain('1,234');
    expect(html).toContain('$0.0123');
    expect(html).not.toContain('不明');
  });

  test('実測の 0 は 0 と表示する', () => {
    const html = render([cand({ id: 'a', tokens: 0, costUsd: 0 })]);
    expect(html).toMatch(/トークン<\/dt><dd>0<\/dd>/);
  });
});

describe('完了トースト', () => {
  afterEach(() => vi.useRealTimers());
  const ev = (kind: string, ws: string) => ({
    runId: 'r1', workspaceId: ws, kind, branch: `try/${ws}`, state: 'exited' as const, exitCode: 0, durationMs: 65000,
  });

  test('完了イベントでエージェント名・終了状態・所要時間が出る', () => {
    const store = createToastStore(() => {});
    store.push(ev('claude', 'w1'));
    const html = renderToStaticMarkup(createElement(ToastStack, { toasts: store.list() }));
    expect(html).toContain('claude');
    expect(html).toContain('終了');
    expect(html).toContain('1分5秒');
  });

  test('複数候補は候補ごとに出て、自動で消える', () => {
    vi.useFakeTimers();
    const changes: number[] = [];
    const store = createToastStore((t) => changes.push(t.length));
    store.push(ev('claude', 'w1'));
    store.push(ev('codex', 'w2'));
    expect(store.list()).toHaveLength(2);
    vi.advanceTimersByTime(TOAST_TTL_MS + 1);
    expect(store.list()).toHaveLength(0);
    expect(changes.at(-1)).toBe(0);
  });
});
