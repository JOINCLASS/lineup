// 共通検査: button 以外の直書き背景色、onClick を持つ span / div の静的検査
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

const root = 'src/web';

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const RAW_COLOR = /(#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\()/;

function rawBackgroundViolations(css: string): string[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const selector = m[1].trim();
    const isButton = selector.split(',').every((s) => /(^|[\s>+~])button\b/.test(s.trim()));
    if (isButton) continue;
    for (const decl of m[2].split(';')) {
      const d = decl.match(/^\s*(background(?:-color|-image)?)\s*:([\s\S]*)$/);
      if (d && RAW_COLOR.test(d[2])) out.push(`${selector} { ${d[1]}:${d[2].trim()} }`);
    }
  }
  return out;
}

// タグの開始から onClick までの間に、タグを閉じる > が現れないものを数える。
// 属性値の中の => と {...} は読み飛ばす。
function clickableNonButtons(src: string, tag: 'span' | 'div'): string[] {
  const out: string[] = [];
  const open = new RegExp(`<${tag}\\b`, 'g');
  let m: RegExpExecArray | null;
  while ((m = open.exec(src))) {
    let i = m.index + m[0].length;
    let depth = 0;
    let quote = '';
    for (; i < src.length; i++) {
      const c = src[i];
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || (c === "'" && depth === 0)) {
        quote = c;
      } else if (c === '{') {
        depth++;
      } else if (c === '}') {
        depth--;
      } else if (depth === 0 && c === '>') {
        break;
      }
    }
    const head = src.slice(m.index, i);
    if (/\sonClick\s*=/.test(head)) out.push(head.slice(0, 80).replace(/\s+/g, ' '));
  }
  return out;
}

const cssFiles = walk(root).filter((f) => f.endsWith('.css'));
const tsxFiles = walk(root).filter((f) => f.endsWith('.tsx'));

/** workbench.css（見本そのまま）は検査の対象外。それより後ろの旧画面用 CSS だけを見る */
const legacyPart = (css: string) => css.split('/* ---- 以下は')[1] ?? css;

describe('共通検査（静的）', () => {
  test('検査対象のファイルがある', () => {
    expect(cssFiles.length).toBeGreaterThan(0);
    expect(tsxFiles.length).toBeGreaterThan(0);
  });
  test('button 以外のセレクタに直書きの背景色が 0 件', () => {
    const v = cssFiles.flatMap((f) => rawBackgroundViolations(legacyPart(readFileSync(f, 'utf8'))).map((x) => `${f}: ${x}`));
    expect(v).toEqual([]);
  });
  test('トークンによる背景色指定は違反に数えない', () => {
    expect(rawBackgroundViolations('.a { background: var(--bg); } .b { background-color: var(--panel-2) }')).toEqual([]);
    expect(rawBackgroundViolations('.a { background: #fff; }')).toHaveLength(1);
    expect(rawBackgroundViolations('button.x:hover { background: #fff; }')).toEqual([]);
  });
  test('onClick を持つ span が 0 件', () => {
    const v = tsxFiles.flatMap((f) => clickableNonButtons(readFileSync(f, 'utf8'), 'span').map((x) => `${f}: ${x}`));
    expect(v).toEqual([]);
  });
  test('onClick を持つ div が 0 件', () => {
    const v = tsxFiles.flatMap((f) => clickableNonButtons(readFileSync(f, 'utf8'), 'div').map((x) => `${f}: ${x}`));
    expect(v).toEqual([]);
  });
  test('検出器自体が違反を見つける', () => {
    expect(clickableNonButtons('<div className="a" onClick={() => go()}>', 'div')).toHaveLength(1);
    expect(clickableNonButtons('<button onClick={x}><span>a</span></button>', 'span')).toEqual([]);
  });
});
