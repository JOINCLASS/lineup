import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const OLD = ['作業場', '種別', '元ブランチ', '端末', '準備コマンド'];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|css|html)$/.test(n) ? [p] : [];
  });
}
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((l) => l.replace(/(^|\s)\/\/.*$/, ''))
    .join('\n');
}

describe('用語統一（旧用語が src/web に残らない）', () => {
  it('非コメント行に旧用語がない', () => {
    const hits: string[] = [];
    for (const f of files('src/web')) {
      stripComments(readFileSync(f, 'utf8')).split('\n').forEach((l, i) => {
        for (const w of OLD) if (l.includes(w)) hits.push(`${f}:${i + 1}:${w}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
