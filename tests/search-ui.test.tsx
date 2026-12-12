import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
import { SearchPanel } from '../src/web/components/SearchPanel';
import { FilePalette } from '../src/web/components/FilePalette';
import { fuzzyFilter, openHit, paletteKey } from '../src/web/searchState';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const hits = [
  { file: 'src/a.ts', line: 12, text: 'const foo = 1;' },
  { file: 'src/b.ts', line: 3, text: 'foo()' },
];
const noop = () => {};

describe('全体検索パネル', () => {
  test('結果をファイル・行・該当行で表示する', () => {
    const html = renderToStaticMarkup(
      createElement(SearchPanel, { query: 'foo', caseSensitive: false, result: { results: hits, truncated: false, engine: 'ripgrep' }, onQuery: noop, onCase: noop, onSearch: noop, onOpen: noop }),
    );
    expect(html).toContain('src/a.ts');
    expect(html).toContain('12');
    // 該当語は <mark> で強調されるので、タグを除いた文字で確かめる
    expect(html.replace(/<[^>]*>/g, '')).toContain('const foo = 1;');
    expect(html).not.toContain('上限');
  });

  test('結果クリックで該当ファイルの該当行が開く', () => {
    const open = vi.fn();
    openHit(hits[0], open);
    expect(open).toHaveBeenCalledWith('src/a.ts', 12);
  });

  test('大文字小文字の切替が API の case に反映される', async () => {
    const urls: string[] = [];
    const f = vi.fn(async (u: string) => {
      urls.push(u);
      return json({ results: [], truncated: false, engine: 'git-grep' });
    });
    const api = createApi(f as unknown as typeof fetch);
    await api.search('w1', 'Foo', true);
    await api.search('w1', 'Foo', false);
    expect(urls[0]).toBe('/api/workspaces/w1/search?q=Foo&case=true');
    expect(urls[1]).toBe('/api/workspaces/w1/search?q=Foo&case=false');
  });

  test('上限超過時にその旨が表示される', () => {
    const html = renderToStaticMarkup(
      createElement(SearchPanel, { query: 'foo', caseSensitive: true, result: { results: hits, truncated: true, engine: 'git-grep' }, onQuery: noop, onCase: noop, onSearch: noop, onOpen: noop }),
    );
    expect(html).toContain('上限');
  });
});

describe('Cmd+P パレット', () => {
  const files = ['README.md', 'src/server/app.ts', 'src/web/App.tsx', 'src/web/api.ts'];
  test('あいまい一致で候補を絞る', () => {
    expect(fuzzyFilter(files, 'swa')).toEqual(['src/web/api.ts', 'src/web/App.tsx']);
    expect(fuzzyFilter(files, 'zzz')).toEqual([]);
    const html = renderToStaticMarkup(createElement(FilePalette, { files, query: 'readme', index: 0, onQuery: noop, onOpen: noop, onClose: noop, onIndex: noop }));
    expect(html).toContain('README.md');
    expect(html).not.toContain('src/server/app.ts');
  });

  test('Enter で選択中の候補を開く', () => {
    const open = vi.fn();
    const close = vi.fn();
    expect(paletteKey('Enter', ['a.ts', 'b.ts'], 1, open, close)).toBe(1);
    expect(open).toHaveBeenCalledWith('b.ts');
    expect(close).toHaveBeenCalled();
    expect(paletteKey('ArrowDown', ['a.ts', 'b.ts'], 0, open, close)).toBe(1);
  });
});
