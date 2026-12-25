// T7: README.md と README.ja.md が同じ構成で、書かれた機能がソースに実在し、画像が揃っている
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const en = readFileSync('README.md', 'utf8');
const ja = readFileSync('README.ja.md', 'utf8');
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
const source = [...walk('src'), 'package.json'].map((f) => readFileSync(f, 'utf8')).join('\n');
const headings = (t: string) => [...t.matchAll(/^(#{1,6}) /gm)].map((m) => m[1].length);
const codeBlocks = (t: string) => [...t.matchAll(/```[a-z]*\n([\s\S]*?)```/g)].map((m) => m[1]);
const inline = (t: string) => [...t.replace(/```[\s\S]*?```/g, '').matchAll(/`([^`\n]+)`/g)].map((m) => m[1]).sort();
const imgs = (t: string) => [...t.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((m) => m[1]);

describe('README の対応', () => {
  test('見出しの階層と数が同じ', () => {
    expect(headings(ja)).toEqual(headings(en));
  });
  test('コードブロックとインラインコードが同じ', () => {
    expect(codeBlocks(ja)).toEqual(codeBlocks(en));
    expect(inline(ja)).toEqual(inline(en));
  });
  test('画像の参照が同じで、3 枚とも実在する', () => {
    expect(imgs(ja)).toEqual(imgs(en));
    for (const n of ['home', 'task', 'stats']) {
      expect(imgs(en)).toContain(`docs/screenshots/${n}.png`);
      expect(existsSync(`docs/screenshots/${n}.png`)).toBe(true);
    }
  });
});

describe('書かれた機能がソースに実在する', () => {
  test('npm スクリプト', () => {
    const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts as Record<string, string>;
    for (const m of en.matchAll(/`npm (?:run )?([a-z:]+)[^`]*`/g)) {
      if (m[1] === 'ci') continue;
      expect(scripts[m[1]], `npm ${m[1]}`).toBeTruthy();
    }
  });
  test('API ルート', () => {
    for (const m of en.matchAll(/`(?:GET|POST|PATCH) (\/api\/[^`?]+)/g)) {
      const [first, ...rest] = m[1].split('|');
      expect(source, first).toContain(first.replace(/\/[a-z]+$/, rest.length ? '' : '$&'));
    }
    for (const m of en.matchAll(/\/api\/tasks\/:id\/([a-z|/]+)/g)) for (const p of m[1].split('|')) expect(source, p).toContain(p);
  });
  test('MCP ツール', () => {
    const line = en.split('\n').find((l) => l.startsWith('MCP ('))!;
    for (const m of line.matchAll(/`([a-z_]+)`/g)) expect(source, m[1]).toContain(m[1]);
  });
  test('設定キーと既定単価', () => {
    for (const k of ['verifyCommands', 'maxConcurrentTasks', 'allowCustomModel', 'taskKinds', 'billing', 'cacheRead', 'minCompletionRate']) expect(source, k).toContain(k);
    expect(existsSync('src/shared/defaultPricing.ts')).toBe(true);
  });
  test('W4 の内容を両方が述べる（入力は Terminal・既定単価）', () => {
    expect(en).toMatch(/default price/i);
    expect(en).not.toMatch(/send extra instructions/i);
    expect(ja).toMatch(/既定の単価/);
    expect(ja).not.toContain('追加の指示を送る');
  });
});
