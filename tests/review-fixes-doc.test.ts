// 指摘の対応表 2 本（review-r11-fixes / review-r5-fixes）の検査
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const docs = ['docs/eval/review-r11-fixes.md', 'docs/design/review-r5-fixes.md'];

function rows(path: string): { id: string; fix: string; file: string }[] {
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((l) => l.startsWith('|') && !/^\|[-| ]+\|$/.test(l) && !l.includes('指摘番号'))
    .map((l) => {
      const c = l.split('|').map((s) => s.trim());
      return { id: c[1] ?? '', fix: c[2] ?? '', file: c[3] ?? '' };
    });
}

describe('指摘の対応表', () => {
  test('2 つの文書に計 20 件の対応行がある', () => {
    const all = docs.flatMap(rows);
    expect(all).toHaveLength(20);
    for (const r of all) {
      expect(r.id).not.toBe('');
      expect(r.fix).not.toBe('');
    }
  });
  test('冒頭に件数が明記されている', () => {
    for (const d of docs) expect(readFileSync(d, 'utf8')).toMatch(/合わせて 20 件/);
  });
  test.each(docs.flatMap((d) => rows(d).map((r) => [d, r.file] as const)))(
    '%s のテスト %s が実在する',
    (_d, file) => {
      expect(existsSync(file)).toBe(true);
    },
  );
  test('第5版M の T1〜T5 の分を含む', () => {
    const ids = docs
      .flatMap(rows)
      .map((r) => r.id)
      .join('\n');
    for (const k of ['N46', 'N67', 'r4-#5', 'FR-3', 'FR-5', 'FR-6', 'FR-7', 'FR-8', 'FR-9', 'FR-10']) {
      expect(ids).toContain(k);
    }
  });
});
