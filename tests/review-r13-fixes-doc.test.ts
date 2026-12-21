// 指摘の対応表 2 本（review-r13-fixes / review-r7-fixes）の検査
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const docs = ['docs/eval/review-r13-fixes.md', 'docs/design/review-r7-fixes.md'];

function rows(path: string): { id: string; commits: string[]; files: string[] }[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n###')[0]
    .split('\n')
    .filter((l) => l.startsWith('|') && !/^\|[-| ]+\|$/.test(l) && !l.includes('番号'))
    .map((l) => {
      const c = l.split('|').map((s) => s.trim());
      return {
        id: c[1] ?? '',
        commits: c[3]?.match(/\b[0-9a-f]{7}\b/g) ?? [],
        files: [...(c[4] ?? '').matchAll(/`(tests\/[^`]+)`/g)].map((m) => m[1]),
      };
    });
}

function commitExists(c: string): boolean {
  try {
    execFileSync('git', ['cat-file', '-e', `${c}^{commit}`], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

describe('r13・r7 の対応表', () => {
  test.each(docs)('%s が存在し、10 件の行がある', (d) => {
    expect(existsSync(d)).toBe(true);
    expect(rows(d)).toHaveLength(10);
  });
  test.each(docs.flatMap((d) => rows(d).map((r) => [d, r.id, r] as const)))('%s の %s のコミットとテストが実在する', (_d, _id, r) => {
    expect(r.commits.length).toBeGreaterThan(0);
    expect(r.files.length).toBeGreaterThan(0);
    for (const c of r.commits) expect(commitExists(c)).toBe(true);
    for (const f of r.files) expect(existsSync(f)).toBe(true);
  });
});
