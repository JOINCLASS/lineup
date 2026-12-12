// T9: 旧 .error-banner の fixed 配置が残っていないことと、トーストの配置を確かめる。
// 共通検査（背景色・onClick・英語）は tests/audit-static-check.test.ts と tests/audit-english-check.test.tsx が全体を 0 件として確かめる。
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));

describe('統合: 通知の配置', () => {
  test('.error-banner がコードベースに残らない', () => {
    const hits = walk('src').filter((f) => /\.(css|tsx?)$/.test(f) && /error-banner/.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });
  test('トーストは右下に固定される', () => {
    const css = readFileSync('src/web/styles.css', 'utf8');
    expect(css).toMatch(/\.toast-stack\s*\{[^}]*right:[^}]*bottom:/);
  });
});
