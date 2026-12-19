// T6: 実績書き出しの組み立て（許可リスト方式）
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildExportRows, computeRepoId, EXPORT_FIELDS } from '../src/server/stats-export';
import type { Task } from '../src/shared/task';

function mk(id: string, o: Partial<Task> = {}): Task {
  return {
    id, title: 'SECRET-TITLE', prompt: 'SECRET-PROMPT', kind: '機能追加', agentKind: 'claude', model: 'opus', effort: 'high',
    baseBranch: 'secret-branch', workspaceId: '/secret/ws/path', status: 'completed',
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T01:00:00.000Z', finishedAt: '2026-01-01T01:00:00.000Z',
    extraPrompts: 1, verifyRuns: 2, workMs: 500, leadTimeMs: 900,
    author: { name: 'Alice', emailHash: 'abcd' }, installId: 'inst-1',
    lastOutput: ['SECRET-OUTPUT'], conflictFiles: ['secret-conflict.ts'],
    finalDiff: { files: ['secret-diff.ts'] },
    metrics: { durationMs: 3600000, extraPrompts: 1, verifyResult: 'passed', verifyRuns: 2, outcome: 'done', filesChanged: 3, linesAdded: 10, linesDeleted: 2, tokens: { input: 1, output: 2 }, cost: null, apiEquivalentCost: { amount: 5, currency: 'USD' } },
    ...o,
  } as unknown as Task;
}
const ctx = { installId: 'inst-x', repoId: 'r1', billingOf: () => ({ billing: 'subscription' as const, plan: 'Team' }) };

describe('buildExportRows', () => {
  test('各行が schemaVersion 1 と全項目を持つ', () => {
    const [row] = buildExportRows([mk('a')], ctx);
    for (const f of EXPORT_FIELDS) expect(f in row).toBe(true);
    expect(row.schemaVersion).toBe(1);
    expect(row.installId).toBe('inst-1');
    expect(row.repoId).toBe('r1');
    expect(row.author).toEqual({ name: 'Alice', emailHash: 'abcd' });
    expect(row.outcome).toBe('done');
    expect(row.linesAdded).toBe(10);
  });
  test('billing・plan・apiEquivalentCost が含まれる', () => {
    const [row] = buildExportRows([mk('a')], ctx);
    expect(row.billing).toBe('subscription');
    expect(row.plan).toBe('Team');
    expect(row.apiEquivalentCost).toEqual({ amount: 5, currency: 'USD' });
    expect(row.cost).toBeNull();
  });
  test('本文系の文字列がどこにも現れない', () => {
    const s = JSON.stringify(buildExportRows([mk('a')], ctx));
    for (const w of ['SECRET', 'secret', 'title', 'prompt']) expect(s).not.toContain(w);
  });
  test('from・to で finishedAt が両端含みで絞られる', () => {
    const ts = [mk('a', { finishedAt: '2026-01-01T00:00:00.000Z' }), mk('b', { finishedAt: '2026-01-02T00:00:00.000Z' }), mk('c', { finishedAt: '2026-01-03T00:00:00.000Z' })];
    expect(buildExportRows(ts, { ...ctx, from: '2026-01-01T00:00:00.000Z', to: '2026-01-03T00:00:00.000Z' })).toHaveLength(3);
    expect(buildExportRows(ts, { ...ctx, from: '2026-01-02', to: '2026-01-02T00:00:00.000Z' })).toHaveLength(1);
    expect(buildExportRows(ts, { ...ctx, from: '2026-01-02T00:00:00.001Z' })).toHaveLength(1);
  });
  test('終わっていないタスクは対象外', () => {
    const ts = [mk('a', { status: 'active', finishedAt: undefined, metrics: undefined }), mk('b', { finishedAt: undefined }), mk('c')];
    expect(buildExportRows(ts, ctx)).toHaveLength(1);
  });
  test('旧データ（author・installId なし）でも組み立てられる', () => {
    const [row] = buildExportRows([mk('a', { author: undefined, installId: undefined, metrics: { ...mk('a').metrics!, apiEquivalentCost: undefined } })], ctx);
    expect(row.author).toBeNull();
    expect(row.installId).toBe('inst-x');
    expect(row.apiEquivalentCost).toBeNull();
  });
});

describe('computeRepoId', () => {
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();
  test('root commit の SHA-256 先頭 16 桁', async () => {
    const d = mkdtempSync(join(tmpdir(), 'wb-se-'));
    git(d, 'init', '-q');
    git(d, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x');
    const root = git(d, 'rev-list', '--max-parents=0', 'HEAD');
    expect(await computeRepoId(d)).toBe(createHash('sha256').update(root).digest('hex').slice(0, 16));
  });
  test('コミット無しは null', async () => {
    const d = mkdtempSync(join(tmpdir(), 'wb-se-'));
    git(d, 'init', '-q');
    expect(await computeRepoId(d)).toBeNull();
  });
});
