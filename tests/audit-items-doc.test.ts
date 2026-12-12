// 監査の作業項目 11〜20 の転記ファイルの検査
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const path = 'docs/audit-items-11-20.md';
const numbers = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20];

function load(): string {
  return readFileSync(path, 'utf8');
}
function section(text: string, n: number): string {
  const parts = text.split(/^## 作業項目 /m).slice(1);
  return parts.find((p) => p.startsWith(`${n}:`)) ?? '';
}

describe('docs/audit-items-11-20.md', () => {
  test('ファイルが存在し読める', () => {
    expect(load().length).toBeGreaterThan(0);
  });
  test.each(numbers)('作業項目 %i の見出しがある', (n) => {
    expect(load()).toMatch(new RegExp(`^## 作業項目 ${n}:`, 'm'));
  });
  test.each(numbers)('作業項目 %i に完了の条件がある', (n) => {
    expect(section(load(), n)).toMatch(/完了の条件: *\S+/);
  });
  test.each(numbers)('作業項目 %i に対象画面のパスがある', (n) => {
    expect(section(load(), n)).toMatch(/対象画面のパス: *\S+/);
  });
  test.each(numbers)('作業項目 %i に担当タスク T3〜T6 がある', (n) => {
    expect(section(load(), n)).toMatch(/担当タスク: *T[3-6]\b/);
  });
});
