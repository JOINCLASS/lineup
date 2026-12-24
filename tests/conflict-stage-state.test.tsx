// T3: Stage・確定の状態表示。競合の一覧は 1 つの状態源。ファイル数の文言は 0・1・複数で自然
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { GitPanel } from '../src/web/components/GitPanel';
import { summarizeGuide } from '../src/web/conflictGuide';

const noop = () => {};
const base = {
  changes: [] as { path: string; status: string; staged?: boolean }[], message: '', mergeMode: 'ff' as const, conflicts: [] as string[], caps: { remote: false, gh: false },
  onToggle: noop, onMessage: noop, onCommit: noop, onMergeMode: noop, onMerge: noop, onPush: noop, onPr: noop,
};
const render = (o: Record<string, unknown>) => renderToStaticMarkup(createElement(GitPanel, { ...base, ...o } as never));
const f = (path: string, marks: number) => ({ path, marks, blocks: [] });
const count = (s: string, x: string) => s.split(x).length - 1;

describe('保存後に同じファイルが二重に並ばない', () => {
  test('解決済みのファイルは「U 競合」の群に重ねない', () => {
    const html = render({ conflictFiles: ['a.ts', 'b.ts'], conflictGuide: [f('a.ts', 0), f('b.ts', 1)], merging: true, changes: [{ path: 'a.ts', status: 'U' }, { path: 'b.ts', status: 'U' }] });
    const group = html.split('data-testid="group-conflict"')[1].split('</ul>')[0];
    expect(group).toContain('b.ts');
    expect(group).not.toContain('a.ts');
    expect(count(html, 'U 競合')).toBe(1);
    expect(html).toContain('解決済み');
  });
  test('全部解決なら「競合」群も「U 競合」も出ない', () => {
    const html = render({ conflictFiles: ['a.ts'], conflictGuide: [f('a.ts', 0)], merging: true, changes: [{ path: 'a.ts', status: 'U' }] });
    expect(html).not.toContain('data-testid="group-conflict"');
    expect(html).not.toContain('U 競合');
  });
});

describe('ファイル数の文言', () => {
  test('0 件は「0 ファイルとも」にならない', () => {
    const s = summarizeGuide([], true).step;
    expect(s).not.toMatch(/0 ファイルとも/);
    expect(s).toContain('競合のファイルはありません');
  });
  test('1 件は「1 ファイルとも」にならない', () => {
    const s = summarizeGuide([f('a', 0)], true).step;
    expect(s).not.toContain('1 ファイルとも');
    expect(s).toContain('1 ファイルを直しました');
  });
  test('複数件は自然', () => {
    expect(summarizeGuide([f('a', 0), f('b', 0)], true).step).toContain('2 ファイルとも直しました');
    expect(summarizeGuide([f('a', 0), f('b', 1)], true).step).toContain('残り 1 ファイル');
  });
});
