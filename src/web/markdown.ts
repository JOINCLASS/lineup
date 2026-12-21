// Markdown の描画と無害化（純関数）。
// 生の HTML は描画せず捨てる（script・on* 属性・iframe などが入る余地を作らない）。
// リンクは http(s)・mailto・相対・# だけ通し、画像は相対パスだけ <img> にする（外部画像は読み込まない）。
import { Marked, type Tokens } from 'marked';

export const isMarkdownPath = (p: string): boolean => /\.(md|markdown|mdx)$/i.test(p);

export interface RenderOptions {
  /** 相対画像の src を実際の URL にする。null なら画像を出さず代替文字だけにする */
  resolveImage?: (src: string) => string | null;
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** 制御文字・空白を除いて scheme を判定する（"java\tscript:" のような回避を防ぐ） */
const scheme = (u: string): string | null => {
  // eslint-disable-next-line no-control-regex
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(u.replace(/[\u0000- \u007f-\u009f]/g, ''));
  return m ? m[1].toLowerCase() : null;
};
const isRelative = (u: string): boolean => !!u && !u.startsWith('//') && !u.replace(/[\u0000- ]/g, '').startsWith('//') && scheme(u) === null;

export const isSafeLink = (u: string): boolean => {
  const s = scheme(u);
  return s === null ? !u.startsWith('//') : s === 'http' || s === 'https' || s === 'mailto';
};

const KEEP_TAG = /^<(\/?)(details|summary)(\s+open)?\s*>$/i;
function keepDetails(html: string): string {
  let out = '';
  let skip = '';
  for (const part of html.match(/<[^>]*>|[^<]+|</g) ?? []) {
    const name = /^<\/?\s*([a-z][a-z0-9]*)/i.exec(part)?.[1]?.toLowerCase() ?? '';
    if (skip) {
      if (part.startsWith('</') && name === skip) skip = '';
      continue;
    }
    if (part.startsWith('<') && part.length > 1) {
      if (!part.startsWith('</') && (name === 'script' || name === 'style')) skip = name;
      const m = KEEP_TAG.exec(part);
      if (m) out += `<${m[1]}${m[2].toLowerCase()}${m[3] ? ' open' : ''}>`;
    } else out += esc(part);
  }
  return out;
}

/** マークダウンを無害化済みの HTML 文字列にする */
export function renderMarkdown(src: string, opts: RenderOptions = {}): string {
  const md = new Marked({ gfm: true, breaks: false });
  md.use({
    renderer: {
      // 生の HTML は <details>・<summary>（属性なし）だけ残す。他のタグは捨て、script・style は中身ごと捨てる
      html: ({ text }: { text: string }) => keepDetails(text),
      link(this: { parser: { parseInline: (t: Tokens.Generic[]) => string } }, { href, title, tokens }: Tokens.Link) {
        const inner = this.parser.parseInline(tokens);
        if (!isSafeLink(href)) return inner;
        const external = scheme(href) !== null && !href.startsWith('mailto:');
        return `<a href="${esc(href)}"${title ? ` title="${esc(title)}"` : ''}${external ? ' rel="noopener noreferrer" target="_blank"' : ''}>${inner}</a>`;
      },
      image({ href, title, text }: Tokens.Image) {
        const url = isRelative(href) ? (opts.resolveImage ? opts.resolveImage(href) : href) : null;
        if (url === null) return /^(https?:)?\/\//i.test(href.trim()) ? '<span class="md-ext-img">外部画像（読み込まない）</span>' : esc(text);
        return `<img src="${esc(url)}" alt="${esc(text)}"${title ? ` title="${esc(title)}"` : ''} data-src="${esc(href)}">`;
      },
      code({ text, lang }: Tokens.Code) {
        const l = (lang ?? '').trim().split(/\s+/)[0] ?? '';
        const safeLang = /^[\w+#.-]{1,30}$/.test(l) ? l : '';
        return `<pre><code${safeLang ? ` data-lang="${esc(safeLang)}"` : ''}>${esc(text)}</code></pre>\n`;
      },
      checkbox: ({ checked }: Tokens.Checkbox) => `<input type="checkbox" disabled${checked ? ' checked' : ''}> `,
      heading(this: { parser: { parseInline: (t: Tokens.Generic[]) => string } }, t: Tokens.Heading & { line?: number }) {
        return `<h${t.depth}${t.line ? ` data-line="${t.line}"` : ''}>${this.parser.parseInline(t.tokens)}</h${t.depth}>\n`;
      },
    },
  });
  const tokens = md.lexer(src);
  // 見出しの元の行番号（並べるときのスクロール同期に使う）
  let line = 1;
  for (const t of tokens) {
    if (t.type === 'heading') (t as Tokens.Heading & { line?: number }).line = line;
    line += (t.raw.match(/\n/g) ?? []).length;
  }
  return md.parser(tokens);
}
