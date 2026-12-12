// 「並列で試す」と比較の機能の削除が戻らないことを、ファイルとソースで確かめる
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

describe('削除した機能の残りが無い', () => {
  test.each([
    'src/web/components/Runs.tsx',
    'src/web/components/RunCompare.tsx',
    'src/web/components/CompareBoard.tsx',
    'src/web/components/ComparePage.tsx',
    'src/web/runsState.ts',
    'src/web/compareState.ts',
    'src/web/compareBoardState.ts',
    'tests/runs-ui.test.tsx',
    'tests/terminal-compare.test.tsx',
  ])('%s は存在しない', (p) => {
    expect(existsSync(p)).toBe(false);
  });

  test('作業場バー（WorkspaceView）とダッシュボード・左の欄に「比較」「並列で試す」「試行」の文字が無い', () => {
    for (const f of ['WorkspaceView', 'Dashboard', 'Sidebar']) {
      const src = readFileSync(`src/web/components/${f}.tsx`, 'utf8');
      expect(src, f).not.toMatch(/比較|並列で試す|試行/);
    }
  });

  test('tests 直下に runs・compare 専用のテストファイルが無い', () => {
    const names = readdirSync('tests').filter((n) => n !== 'removed-parallel-compare.test.ts').filter((n) => /^(runs|compare|adopt|score)/.test(n) || /-compare\./.test(n));
    expect(names).toEqual([]);
  });
});
