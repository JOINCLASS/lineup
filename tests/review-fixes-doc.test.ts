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

// r14・r8 の対応表（網羅・参照テストの実在・内部情報の不在・コミットの短縮ハッシュ）
describe('r14・r8 の対応表', () => {
  const r14 = 'docs/eval/review-r14-fixes.md';
  const r8 = 'docs/design/review-r8-fixes.md';
  const tableRows = (path: string) =>
    readFileSync(path, 'utf8')
      .split('\n')
      .filter((l) => l.startsWith('|') && !/^\|[-| ]+\|$/.test(l) && !l.includes('番号'))
      .map((l) => l.split('|').map((s) => s.trim()));

  test('r14 は上位 1〜10 を全て含む', () => {
    const ids = tableRows(r14).map((c) => c[1]);
    for (let i = 1; i <= 10; i++) expect(ids).toContain(`上位 ${i}`);
  });
  test('r8 は対象の N 番号を全て含む', () => {
    const text = tableRows(r8)
      .map((c) => c[1])
      .join(' ');
    const ns = [119, 120, 121, 130, 76, 46, 88, 103, 125, 122, 106, 109, 53, 113, 60, 105, 80, 116];
    for (const n of ns) expect(text).toMatch(new RegExp(`N${n}(?!\\d)`));
  });
  test.each([r14, r8])('%s: 各行にコミットの短縮ハッシュとテストファイルがあり、実在する', (d) => {
    const rs = tableRows(d);
    expect(rs.length).toBeGreaterThan(0);
    for (const c of rs) {
      expect(c[3]).toMatch(/\b[0-9a-f]{7}\b/);
      const files = [...(c[4] ?? '').matchAll(/`(tests\/[^`]+)`/g)].map((m) => m[1]);
      expect(files.length).toBeGreaterThan(0);
      for (const f of files) expect(existsSync(f), f).toBe(true);
    }
  });
  test.each([r14, r8])('%s: 内部パス・ユーザー名・非公開リポジトリ名を含まない', (d) => {
    const t = readFileSync(d, 'utf8');
    expect(t).not.toMatch(/\/Users\/|\/home\/|kyoagun|tetsuwa|JOINCLASS|ai-workbench|@gmail/);
  });
});

// r15・r9 の対応表（第5版T2）: 指摘番号 → 修正のコミット → 確かめたテストのファイル
describe('r15・r9 の対応表', () => {
  const r15 = 'docs/eval/review-r15-fixes.md';
  const r9 = 'docs/design/review-r9-fixes.md';
  const r9Source = 'docs/design/review-r9.md';
  const tableRows = (path: string) =>
    readFileSync(path, 'utf8')
      .split('\n')
      .filter((l) => l.startsWith('|') && !/^\|[-| ]+\|$/.test(l) && !l.includes('指摘番号'))
      .map((l) => l.split('|').map((s) => s.trim()));

  test.each([r15, r9])('%s は 指摘番号・修正のコミット・テストのファイルの列を持つ', (d) => {
    const header = readFileSync(d, 'utf8')
      .split('\n')
      .find((l) => l.startsWith('|') && l.includes('指摘番号'));
    expect(header).toBeDefined();
    const c = header!.split('|').map((s) => s.trim());
    expect(c[1]).toBe('指摘番号');
    expect(c[3]).toMatch(/修正のコミット/);
    expect(c[4]).toMatch(/テストのファイル/);
    for (const r of tableRows(d)) {
      expect(r[3], r[1]).toMatch(/\b[0-9a-f]{7}\b/);
      expect(r[4], r[1]).toMatch(/`tests\//);
    }
  });
  test('r15 は上位 1〜10 を全て含む', () => {
    const ids = tableRows(r15).map((c) => c[1]);
    for (let i = 1; i <= 10; i++) expect(ids).toContain(`上位 ${i}`);
  });
  test('r9 の N 番号は docs/design/review-r9.md の見出し・表の番号と一致する', () => {
    const src = readFileSync(r9Source, 'utf8');
    const known = new Set<string>();
    for (const l of src.split('\n')) {
      const h = l.match(/^\*\*(N\d+)\./);
      if (h) known.add(h[1]);
      if (l.startsWith('|')) for (const m of (l.split('|')[1] ?? '').matchAll(/N\d+/g)) known.add(m[0]);
    }
    const ns = tableRows(r9).flatMap((c) => [...c[1].matchAll(/N\d+/g)].map((m) => m[0]));
    for (const n of ['N132', 'N136', 'N130', 'N131', 'N100']) expect(ns).toContain(n);
    for (const n of ns) expect(known.has(n), n).toBe(true);
  });
  test.each([r15, r9])('%s: 表に挙げたテストのファイルが実在する', (d) => {
    const files = tableRows(d).flatMap((c) => [...(c[4] ?? '').matchAll(/`(tests\/[^`]+)`/g)].map((m) => m[1]));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(existsSync(f), f).toBe(true);
  });
  test.each([r15, r9])('%s: 内部パス・ユーザー名・非公開リポジトリ名を含まない', (d) => {
    const t = readFileSync(d, 'utf8');
    expect(t).not.toMatch(/\/Users\/|\/home\/|kyoagun|tetsuwa|JOINCLASS|ai-workbench|@gmail|~\//);
  });
});

// r16・r10 の対応表（第5版U）: 指摘番号 → 修正のコミット → 確かめたテストのファイル
describe('r16・r10 の対応表', () => {
  const r16 = 'docs/eval/review-r16-fixes.md';
  const r10 = 'docs/design/review-r10-fixes.md';
  const r10Source = 'docs/design/review-r10.md';
  const tableRows = (path: string) =>
    readFileSync(path, 'utf8')
      .split('\n')
      .filter((l) => l.startsWith('|') && !/^\|[-| ]+\|$/.test(l) && !l.includes('指摘番号'))
      .map((l) => l.split('|').map((s) => s.trim()));

  test.each([r16, r10])('%s は 指摘番号・修正のコミット・テストのファイルの列を持ち、各行が揃う', (d) => {
    const header = readFileSync(d, 'utf8')
      .split('\n')
      .find((l) => l.startsWith('|') && l.includes('指摘番号'));
    expect(header).toBeDefined();
    const h = header!.split('|').map((s) => s.trim());
    expect(h[3]).toMatch(/修正のコミット/);
    expect(h[4]).toMatch(/テストのファイル/);
    for (const r of tableRows(d)) {
      expect(r[3], r[1]).toMatch(/\b[0-9a-f]{7}\b/);
      expect(r[4], r[1]).toMatch(/`tests\//);
    }
  });
  test('r16 は上位 1〜10 を全て含む', () => {
    const ids = tableRows(r16).map((c) => c[1]);
    for (let i = 1; i <= 10; i++) expect(ids).toContain(`上位 ${i}`);
  });
  test('r10 の N 番号は r10 文書にあり、対象を全て含む', () => {
    const src = readFileSync(r10Source, 'utf8');
    const ns = tableRows(r10).flatMap((c) => [...c[1].matchAll(/N\d+/g)].map((m) => m[0]));
    const targets = [
      133, 150, 144, 96, 152, 145, 146, 76, 112, 122, 119, 53, 82, 137, 84, 149, 147, 151, 105, 80, 148, 113, 115, 110,
      126, 139, 142, 143,
    ];
    for (const n of targets) expect(ns).toContain(`N${n}`);
    for (const n of ns) expect(src, n).toMatch(new RegExp(`${n}(?!\\d)`));
  });
  test.each([r16, r10])('%s: 表に挙げたテストのファイルが実在する', (d) => {
    const files = tableRows(d).flatMap((c) => [...(c[4] ?? '').matchAll(/`(tests\/[^`]+)`/g)].map((m) => m[1]));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(existsSync(f), f).toBe(true);
  });
  test.each([r16, r10])('%s: 内部パス・ユーザー名・非公開リポジトリ名を含まない', (d) => {
    const t = readFileSync(d, 'utf8');
    expect(t).not.toMatch(/\/Users\/|\/home\/|kyoagun|tetsuwa|JOINCLASS|ai-workbench|@gmail|~\//);
  });
  test('Fast-forward／Merge commit の訳語選択が r10 の表に記される', () => {
    const t = readFileSync(r10, 'utf8');
    expect(t).toContain('Fast-forward');
    expect(t).toContain('Merge commit');
    expect(t).toContain('早送り');
    expect(t).toContain('マージコミット');
  });
});

// r17・r11 の対応表（第5版V）: E1〜E10・D1〜D10 → 直したこと → テストのファイル
describe('r17・r11 の対応表', () => {
  const docs17: [string, string][] = [
    ['docs/eval/review-r17-fixes.md', 'E'],
    ['docs/design/review-r11-fixes.md', 'D'],
  ];
  const tableRows = (path: string) =>
    existsSync(path)
      ? readFileSync(path, 'utf8')
          .split('\n')
          .filter((l) => l.startsWith('|') && !/^\|[-| ]+\|$/.test(l) && !l.includes('指摘番号'))
          .map((l) => l.split('|').map((s) => s.trim()))
      : [];

  test.each(docs17)('%s が存在する', (d) => {
    expect(existsSync(d)).toBe(true);
  });
  test.each(docs17)('%s は 1〜10 の全項目に行がある', (d, p) => {
    const ids = tableRows(d).map((c) => c[1]);
    for (let i = 1; i <= 10; i++) expect(ids, `${p}${i}`).toContain(`${p}${i}`);
  });
  test.each(docs17)('%s: 各行に直したこととテストのファイル名があり、実在する', (d) => {
    const rs = tableRows(d);
    expect(rs.length).toBeGreaterThanOrEqual(10);
    for (const c of rs) {
      expect(c[2], c[1]).not.toBe('');
      const files = [...(c[3] ?? '').matchAll(/`(tests\/[^`]+)`/g)].map((m) => m[1]);
      expect(files.length, c[1]).toBeGreaterThan(0);
      for (const f of files) expect(existsSync(f), f).toBe(true);
    }
  });
  test.each(docs17)('%s: 内部パス・ユーザー名を含まない', (d) => {
    expect(existsSync(d)).toBe(true);
    expect(readFileSync(d, 'utf8')).not.toMatch(/\/Users\/|\/home\/|kyoagun|tetsuwa|ai-workbench|@gmail/);
  });
});
