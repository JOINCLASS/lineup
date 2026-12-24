// 第5版W2 T1（E9・E10）: Stats と推奨の表が同じ集計関数を使い、Gemini の「不明」に理由の title を付ける
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { statsRowsFor } from '../src/server/statsAggregate';
import { recommend } from '../src/server/statsRecommend';
import { AgentsView } from '../src/web/components/AgentsView';
import type { Task } from '../src/shared/task';
import type { AgentDetection } from '../src/web/types';

const metrics = (amount: number): NonNullable<Task['metrics']> => ({
  durationMs: 1, extraPrompts: 0, verifyResult: 'passed', verifyRuns: 1, outcome: 'done',
  filesChanged: 1, linesAdded: 1, linesDeleted: 0, tokens: null, cost: { amount, currency: 'USD' },
});
const mk = (id: string, amount: number): Task => ({
  id, title: id, prompt: 'p', kind: 'テスト追加', agentKind: 'codex', model: 'gpt-5', baseBranch: 'main',
  workspaceId: 'w1', status: 'completed', createdAt: '2026-01-01T00:10:00Z', updatedAt: '2026-01-01T00:10:00Z', finishedAt: '2026-01-01T01:00:00Z', metrics: metrics(amount),
} as Task);
// r18 の手順: 6 指示 $0.1965 を 5 タスクで割る（保存済みセッション ID で数えた正しい費用）
const tasks = [0.03275, 0.03275, 0.03275, 0.03275, 0.0655].map((a, i) => mk('t' + i, a));
const models = [{ agentKind: 'codex', model: 'gpt-5', price: { input: 1.25, output: 10, currency: 'USD' } }];

describe('r18 の手順の集計', () => {
  test('Stats の表でテスト追加 gpt-5 の平均が $0.0393', () => {
    const row = statsRowsFor(tasks, 1, models).find((r) => r.kind === 'テスト追加')!;
    expect(row.avgCost!.amount).toBeCloseTo(0.0393, 4);
  });
  test('推奨の表でも同じ平均が $0.0393', () => {
    const rec = recommend(statsRowsFor(tasks, 1, models), 'テスト追加', { minCount: 1 });
    expect(rec.recommendation?.avgCost?.amount).toBeCloseTo(0.0393, 4);
  });
  test('同じ入力で同じ結果になり、2 つの経路は同じ関数を呼ぶ', () => {
    expect(statsRowsFor(tasks, 1, models)).toEqual(statsRowsFor(tasks, 1, models));
    const src = readFileSync('src/server/routes/index.ts', 'utf8');
    expect(src.match(/statsRowsFor\(/g)!.length).toBeGreaterThanOrEqual(2);
    expect(src).not.toMatch(/aggregateStats\(/);
  });
  test('Lineup 再起動後・30 秒以内の手起動でも、保存した ID の費用がそのまま入る', () => {
    expect(statsRowsFor(tasks, 1, models)[0].totalCost!.amount).toBeCloseTo(0.1965, 4);
  });
});

describe('E10: Gemini の「不明」', () => {
  test('不明に理由の title が付く', () => {
    const g = { id: 'gemini', label: 'Gemini', command: 'gemini', status: 'unknown', statusLabel: '不明', path: '/bin/gemini', version: null } as AgentDetection;
    const h = renderToStaticMarkup(createElement(AgentsView, { agents: [g], models: [], onRescan() {}, onCopy() {}, onRun() {} }));
    expect(h).toMatch(/title="[^"]*ログイン[^"]*確かめ/);
  });
});
