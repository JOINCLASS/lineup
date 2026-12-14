// 監査の作業項目 11〜20 の転記ファイルの検査
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const path = 'docs/audit-items-11-20.md';
const numbers = [11, 12, 13, 14, 17, 18, 20];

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

// 指摘 1〜34 の対応表（docs/design/review-r1-coverage.md）の検査
describe('docs/design/review-r1-coverage.md', () => {
  const coveragePath = 'docs/design/review-r1-coverage.md';
  const text = (): string => readFileSync(coveragePath, 'utf8');
  const rows = (): { n: number; files: string[] }[] =>
    text()
      .split('\n')
      .filter((l) => /^\| *\d+ *\|/.test(l))
      .map((l) => ({
        n: Number(/^\| *(\d+)/.exec(l)![1]),
        files: [...l.matchAll(/`(tests\/[^`\s]+)`/g)].map((m) => m[1]),
      }));

  test('指摘 1〜34 が全件載る', () => {
    const ns = rows().map((r) => r.n);
    for (let i = 1; i <= 34; i++) expect(ns, `指摘 ${i}`).toContain(i);
  });
  test('各行に再現手順を持つテストファイルが 1 つ以上ある', () => {
    for (const r of rows()) expect(r.files.length, `指摘 ${r.n}`).toBeGreaterThan(0);
  });
  test('対応表の各テストファイルが存在する', () => {
    for (const r of rows()) for (const f of r.files) expect(existsSync(f), f).toBe(true);
  });
});
