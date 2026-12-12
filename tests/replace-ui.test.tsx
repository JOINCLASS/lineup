import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
import { SearchPanel } from '../src/web/components/SearchPanel';
import { allKeys, buildTargets, matchKey, toggleKey } from '../src/web/replaceState';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const noop = () => {};
const preview = {
  truncated: false,
  files: [
    { file: 'a.txt', version: 'v1', matches: [{ line: 1, before: 'foo', after: 'bar' }, { line: 3, before: 'foo x', after: 'bar x' }] },
    { file: 'b.txt', version: 'v2', matches: [{ line: 1, before: 'foo b', after: 'bar b' }] },
  ],
};
const base = { query: 'foo', caseSensitive: false, result: null, onQuery: noop, onCase: noop, onSearch: noop, onOpen: noop };
const replaceProps = (over: object = {}) => ({
  ...base,
  replaceTo: 'bar',
  onReplaceTo: noop,
  onPreview: noop,
  onApply: noop,
  onToggle: noop,
  preview: null,
  selected: new Set<string>(),
  applyResults: null,
  ...over,
});

describe('一括置換 UI', () => {
  test('置換語入力とプレビューボタンが表示される', () => {
    const html = renderToStaticMarkup(createElement(SearchPanel, replaceProps()));
    expect(html).toContain('置換語');
    expect(html).toContain('プレビュー');
  });

  test('プレビューで対象が既定で全選択になる', () => {
    const sel = allKeys(preview);
    expect(sel.size).toBe(3);
    const html = renderToStaticMarkup(createElement(SearchPanel, replaceProps({ preview, selected: sel })));
    expect(html).toContain('a.txt');
    expect(html).toContain('bar x');
    expect((html.match(/type="checkbox"[^>]*checked/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect(html).toContain('適用');
  });

  test('チェックを外した対象は適用に含まれない', () => {
    let sel = allKeys(preview);
    sel = toggleKey(sel, matchKey('a.txt', 3));
    expect(buildTargets(preview, sel)).toEqual([
      { path: 'a.txt', version: 'v1', lines: [1] },
      { path: 'b.txt', version: 'v2', lines: [1] },
    ]);
    sel = toggleKey(sel, matchKey('b.txt', 1));
    expect(buildTargets(preview, sel).map((t) => t.path)).toEqual(['a.txt']);
  });

  test('適用結果に成功ファイルが表示される', () => {
    const html = renderToStaticMarkup(createElement(SearchPanel, replaceProps({ applyResults: [{ path: 'a.txt', status: 200, replaced: 2 }] })));
    expect(html).toContain('a.txt');
    expect(html).toContain('2 行');
  });

  test('409 のファイルが結果に明示される', () => {
    const html = renderToStaticMarkup(
      createElement(SearchPanel, replaceProps({ applyResults: [{ path: 'a.txt', status: 200, replaced: 1 }, { path: 'b.txt', status: 409 }] })),
    );
    expect(html).toContain('b.txt');
    expect(html).toContain('409');
    expect(html).toContain('書き換えていません');
  });

  test('プレビューが切り詰められたとき明示される', () => {
    const html = renderToStaticMarkup(createElement(SearchPanel, replaceProps({ preview: { ...preview, truncated: true }, selected: allKeys(preview) })));
    expect(html).toContain('上限');
  });

  test('API: 全ファイル 409 でも結果を返す', async () => {
    const f = vi.fn(async () => json({ error: 'x', results: [{ path: 'a.txt', status: 409 }] }, 409));
    const api = createApi(f as unknown as typeof fetch);
    const r = await api.replaceApply('w1', 'foo', 'bar', false, [{ path: 'a.txt', version: 'v', lines: [1] }]);
    expect(r.results[0].status).toBe(409);
  });
});
