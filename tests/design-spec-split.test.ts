// T4: 設計書の 1 章・9.3・9.9 が「見る画面と直す画面」の線引きになっている
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const spec = readFileSync('docs/design/design-spec.md', 'utf8');
const section = (head: string) => {
  const i = spec.indexOf(head);
  expect(i).toBeGreaterThan(-1);
  const rest = spec.slice(i + head.length);
  const j = rest.search(/\n#{2,3} \d/);
  return j < 0 ? rest : rest.slice(0, j);
};

describe('設計書: タスク画面と Workspace の線引き', () => {
  test('1 章: 見て判断する画面と直す画面を分ける', () => {
    const s = section('## 1. ');
    expect(s).toContain('見て判断');
    expect(s).toContain('Workspace で直す');
    expect(s).not.toContain('追加の指示を送る');
  });
  test('9.3: タスク画面は読むだけで、直す操作は「Workspace で直す」の入口のみ', () => {
    const s = section('### 9.3 ');
    expect(s).toContain('読むだけ');
    expect(s).toContain('Workspace で直す');
    expect(s).toContain('Stage・取り消し');
    expect(s).not.toContain('追加の指示（1行、⌘↵）');
  });
  test('9.9: Workspace は直す画面で、Stage・Commit・競合解消・Merge 部品の共有を持つ', () => {
    const s = section('### 9.9 ');
    for (const w of ['直す', 'Stage', 'Commit', '競合', '同じ部品']) expect(s).toContain(w);
  });
});
