// docs/data/stats-export.md の存在と記載内容の検査
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const path = 'docs/data/stats-export.md';
const fields = [
  'schemaVersion', 'installId', 'repoId', 'author', 'kind', 'agentKind', 'model', 'effort',
  'outcome', 'verifyResult', 'verifyRuns', 'extraPrompts', 'durationMs', 'workMs', 'leadTimeMs',
  'filesChanged', 'linesAdded', 'linesDeleted', 'tokens', 'cost', 'billing', 'plan',
  'apiEquivalentCost', 'createdAt', 'finishedAt',
];
const excluded = ['title', 'prompt', 'ファイル名', 'パス', 'ブランチ名', '出力'];

const load = (): string => readFileSync(path, 'utf8');

describe('docs/data/stats-export.md', () => {
  test('存在する', () => {
    expect(existsSync(path)).toBe(true);
  });
  test.each(fields)('項目 %s が記載されている', (f) => {
    expect(load()).toContain(`\`${f}\``);
  });
  test.each(excluded)('含めないものとして %s が記載されている', (w) => {
    const m = load().split(/^## /m).find((s) => s.startsWith('含めないもの')) ?? '';
    expect(m).toContain(w);
  });
  test('用途の節がある', () => {
    expect(load()).toMatch(/^## 用途/m);
  });
});
