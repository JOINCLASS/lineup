// T4: git の素の行（* Unmerged path 等）を表示前に利用者向けの文言へ変換する
import { describe, expect, test } from 'vitest';
import { humanizeGitOutput } from '../src/web/gitOutput';
import { ApiError, errorMessage } from '../src/web/errors';

describe('git 出力の文言化', () => {
  test('* Unmerged path は利用者向けの文言になる', () => {
    const out = humanizeGitOutput('* Unmerged path foo.ts');
    expect(out).not.toContain('* Unmerged path');
    expect(out).toContain('foo.ts');
    expect(out).toContain('競合');
  });
  test('複数行・error: 行が混ざってもパースされる', () => {
    const out = humanizeGitOutput('error: Committing is not possible because you have unmerged files.\n* Unmerged path a.ts\n* Unmerged path b/c.ts');
    expect(out).not.toMatch(/Unmerged path/);
    expect(out).toContain('a.ts');
    expect(out).toContain('b/c.ts');
  });
  test('Workspace に出すエラー文字列に素の行が現れない', () => {
    const msg = errorMessage(new ApiError('コミットできません', '* Unmerged path foo.ts'));
    expect(msg).not.toContain('* Unmerged path');
    expect(msg).toContain('foo.ts');
  });
  test('未知の行でも素の git 出力をそのまま出さない', () => {
    const out = humanizeGitOutput('* Odd thing here\n* Another');
    expect(out).not.toContain('* Odd thing');
    expect(out).not.toContain('* Another');
    expect(out.length).toBeGreaterThan(0);
  });
  test('通常の出力は従来どおり', () => {
    expect(humanizeGitOutput('ブランチを更新しました')).toBe('ブランチを更新しました');
    expect(errorMessage(new ApiError('失敗', 'ディスクが一杯です'))).toBe('失敗\nディスクが一杯です');
    expect(errorMessage(new Error('x'))).toBe('x');
  });
});
