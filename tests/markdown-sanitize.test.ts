// 第5版Q Q0c: Markdown の描画と無害化（純関数）
import { describe, expect, it } from 'vitest';
import { isMarkdownPath, renderMarkdown } from '../src/web/markdown';

describe('renderMarkdown の無害化', () => {
  it('script タグを除去する', () => {
    const h = renderMarkdown('# t\n\n<script>alert(1)</script>\n\n本文');
    expect(h).not.toMatch(/<script/i);
    expect(h).not.toContain('alert(1)</script');
    expect(h).toContain('<h1');
    expect(h).toContain('本文');
  });

  it('on* 属性を除去する（生 HTML は描画しない）', () => {
    const h = renderMarkdown('<img src="x.png" onerror="alert(1)">\n\n<a href="#" onclick="x()">a</a> <b onmouseover=x>b</b>');
    expect(h).not.toMatch(/onerror|onclick|onmouseover/i);
    expect(h).not.toMatch(/<img/i);
  });

  it('javascript: のリンクを除去する（文字だけ残る）', () => {
    const h = renderMarkdown('[悪](javascript:alert(1)) [大](JaVaScRiPt:alert(1)) [data](data:text/html,x) [ok](https://example.com) [rel](docs/a.md)');
    expect(h).not.toMatch(/javascript:/i);
    expect(h).not.toMatch(/data:text/i);
    expect(h).toContain('悪');
    expect(h).toContain('href="https://example.com"');
    expect(h).toContain('href="docs/a.md"');
  });

  it('外部画像は読み込まない（img を出さない）', () => {
    const h = renderMarkdown('![外](https://evil.example/x.png) ![proto](//evil.example/x.png) ![d](data:image/png;base64,AAAA)');
    expect(h).not.toMatch(/<img/i);
    expect(h).not.toContain('evil.example');
  });

  it('相対画像は残り、解決関数で URL を作れる', () => {
    expect(renderMarkdown('![図](img/a.png)')).toContain('<img src="img/a.png"');
    const h = renderMarkdown('![図](img/a.png)', { resolveImage: (p) => `/raw?path=${encodeURIComponent(p)}` });
    expect(h).toContain('src="/raw?path=img%2Fa.png"');
  });

  it('GFM（表・タスクリスト・取り消し線・自動リンク）を描画する', () => {
    const h = renderMarkdown('| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n- [ ] todo\n\n~~del~~\n\nhttps://example.com/x');
    expect(h).toContain('<table');
    expect(h).toMatch(/<input[^>]*type="checkbox"/);
    expect(h).toContain('<del>');
    expect(h).toContain('href="https://example.com/x"');
  });

  it('コードブロックに言語を残し、中身は escape される', () => {
    const h = renderMarkdown('```ts\nconst a = "<b>";\n```');
    expect(h).toContain('data-lang="ts"');
    expect(h).toContain('&lt;b&gt;');
  });

  it('見出しに data-line を付ける（スクロール同期用）', () => {
    expect(renderMarkdown('# a\n\ntext\n\n## b')).toMatch(/<h2[^>]*data-line="5"/);
  });
});

describe('renderMarkdown の details', () => {
  it('details・summary は残し、script・on* は通さない', () => {
    const h = renderMarkdown('<details><summary>要約</summary>\n\n本文\n\n</details>\n\n<details><summary onclick="x()">悪</summary><script>alert(1)</script></details>');
    expect(h).toContain('<details>');
    expect(h).toContain('<summary>要約</summary>');
    expect(h).not.toMatch(/<script|onclick|alert\(1\)/i);
  });
});

describe('isMarkdownPath', () => {
  it('.md/.markdown/.mdx だけ true', () => {
    expect(['a.md', 'A.MARKDOWN', 'x/y.mdx'].map(isMarkdownPath)).toEqual([true, true, true]);
    expect(['a.ts', 'md', 'a.mdc'].map(isMarkdownPath)).toEqual([false, false, false]);
  });
});
