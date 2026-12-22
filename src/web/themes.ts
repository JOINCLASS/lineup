// 色変数（styles.css の :root）から Monaco と xterm の配色を生成する。配色の定義はここ一か所
export const THEME_NAME = 'lineup-dark';
export const THEME_NAME_LIGHT = 'lineup-light';

type Resolved = 'light' | 'dark';
/** 実効テーマに対応する Monaco のテーマ名 */
export const monacoThemeFor = (resolved: Resolved) => (resolved === 'light' ? THEME_NAME_LIGHT : THEME_NAME);

export type VarReader = (name: string) => string;

/** document の :root から色変数を読む */
export const rootVars: VarReader = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const FALLBACK: Record<string, string> = {
  '--bg-canvas': '#131417',
  '--bg-inset': '#0b0c0e',
  '--bg-elevated': '#1a1b1f',
  '--bg-hover': '#1c1e22',
  '--bg-active': '#23252a',
  '--border-subtle': '#1f2125',
  '--border': '#2a2c31',
  '--border-strong': '#3b3e45',
  '--border-control': '#5a5e66',
  '--text-primary': '#e8e9ec',
  '--text-secondary': '#a8abb3',
  '--text-tertiary': '#8d919a',
  '--text-disabled': '#5a5e66',
  '--accent': '#2f6be8',
  '--accent-text': '#8ab0ff',
  '--accent-subtle': 'rgb(47 107 232 / .16)',
  '--selection': 'rgb(47 107 232 / .30)',
  '--diff-add': '#4cc38a',
  '--diff-add-bg': 'rgb(63 178 127 / .13)',
  '--diff-del': '#f0717a',
  '--diff-del-bg': 'rgb(229 72 77 / .13)',
  '--syntax-keyword': '#c792ea',
  '--syntax-string': '#a5d6a7',
  '--syntax-comment': '#7f848e',
  '--syntax-function': '#82aaff',
  '--syntax-number': '#f78c6c',
  '--syntax-type': '#ffcb6b',
  '--status-attention': '#f2884b',
  '--status-working': '#4ea1ff',
  '--status-waiting': '#e5b54a',
  '--status-conflict': '#b58cf5',
  '--status-done': '#3fb27f',
  '--status-stopped': '#ec5a60',
};

const pick = (read: VarReader) => (name: string) => read(name) || FALLBACK[name] || '#000000';
const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');

/** #rgb / #rrggbb / #rrggbbaa / rgb()・rgba() のどれでも、#rrggbb か #rrggbbaa にそろえる */
export function toHex(color: string): string {
  const c = color.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(c)) return '#' + [...c.slice(1)].map((x) => x + x).join('');
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(c)) return c;
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/.exec(c);
  if (!m) return c;
  const a = m[4] === undefined ? 1 : Number(m[4]) / (m[5] ? 100 : 1);
  return '#' + hex2(+m[1]) + hex2(+m[2]) + hex2(+m[3]) + (a >= 1 ? '' : hex2(a * 255));
}
/** 色に不透明度（0〜1）を付けた #rrggbbaa */
const alpha = (color: string, a: number) => toHex(color).slice(0, 7) + hex2(a * 255);
const bare = (color: string) => toHex(color).slice(1, 7);
const TRANSPARENT = '#00000000';

/** 設計 4.1 の対応表。Monaco は CSS の変数を読めないので、起動時に読んで 16 進にして渡す */
export function buildMonacoTheme(read: VarReader, resolved: Resolved = 'dark') {
  const v = pick(read);
  const hx = (name: string) => toHex(v(name));
  const add = v('--diff-add');
  const del = v('--diff-del');
  // スクロールバーはライトで飾りの線（--border-strong）だと白に溶けるため、操作の部品の輪郭を使う（ダークは従来どおり）
  const strong = resolved === 'light' ? v('--border-control') : v('--border-strong');
  // 行内の差分の地。白地では濃い帯になるため、ライトは薄くする（review-r5 L3）
  const textBgAlpha = resolved === 'light' ? 0.12 : 0.18;
  const fg = (name: string) => ({ foreground: bare(v(name)) });
  return {
    base: resolved === 'light' ? ('vs' as const) : ('vs-dark' as const), // トークン規則の継承元だけ。配色は下で全て上書きする
    inherit: true,
    rules: [
      { token: '', ...fg('--text-primary') },
      { token: 'keyword', ...fg('--syntax-keyword') },
      { token: 'storage', ...fg('--syntax-keyword') },
      { token: 'string', ...fg('--syntax-string') },
      { token: 'comment', ...fg('--syntax-comment'), fontStyle: '' },
      { token: 'entity.name.function', ...fg('--syntax-function') },
      { token: 'support.function', ...fg('--syntax-function') },
      { token: 'function', ...fg('--syntax-function') },
      { token: 'number', ...fg('--syntax-number') },
      { token: 'constant', ...fg('--syntax-number') },
      { token: 'type', ...fg('--syntax-type') },
      { token: 'entity.name.type', ...fg('--syntax-type') },
    ],
    colors: {
      'editor.background': hx('--bg-canvas'),
      'editorGutter.background': hx('--bg-canvas'),
      'editor.foreground': hx('--text-primary'),
      'editorLineNumber.foreground': hx('--text-tertiary'),
      'editorLineNumber.activeForeground': hx('--text-secondary'),
      'editor.lineHighlightBackground': hx('--bg-hover'),
      'editor.lineHighlightBorder': TRANSPARENT,
      'editorBracketHighlight.unexpectedBracket.foreground': hx('--text-primary'),
      'editor.selectionBackground': hx('--selection'),
      'editor.inactiveSelectionBackground': hx('--accent-subtle'),
      'editor.findMatchHighlightBackground': hx('--accent-subtle'),
      'editorCursor.foreground': hx('--accent-text'),
      'editorWhitespace.foreground': hx('--border-subtle'),
      'editorIndentGuide.background1': hx('--border-subtle'),
      'editorIndentGuide.activeBackground1': hx('--border-strong'),
      'editorWidget.background': hx('--bg-elevated'),
      'editorSuggestWidget.background': hx('--bg-elevated'),
      'editorHoverWidget.background': hx('--bg-elevated'),
      'editorWidget.border': hx('--border'),
      'editorSuggestWidget.border': hx('--border'),
      'editorHoverWidget.border': hx('--border'),
      'input.border': hx('--border'),
      'editorSuggestWidget.selectedBackground': hx('--bg-active'),
      'list.activeSelectionBackground': hx('--bg-active'),
      focusBorder: hx('--accent'),
      'scrollbarSlider.background': alpha(strong, 0.4),
      'scrollbarSlider.hoverBackground': alpha(strong, 0.6),
      'scrollbarSlider.activeBackground': alpha(strong, 0.8),
      'editorOverviewRuler.border': TRANSPARENT,
      'diffEditor.insertedLineBackground': hx('--diff-add-bg'),
      'diffEditorGutter.insertedLineBackground': hx('--diff-add-bg'),
      'diffEditor.insertedTextBackground': alpha(add, textBgAlpha),
      'diffEditor.removedLineBackground': hx('--diff-del-bg'),
      'diffEditorGutter.removedLineBackground': hx('--diff-del-bg'),
      'diffEditor.removedTextBackground': alpha(del, textBgAlpha),
      'diffEditor.diagonalFill': hx('--border-subtle'),
      'diffEditor.border': hx('--border-subtle'),
      'diffEditorOverview.insertedForeground': toHex(add),
      'diffEditorOverview.removedForeground': toHex(del),
      'merge.currentHeaderBackground': alpha(v('--status-conflict'), 0.3),
      'merge.currentContentBackground': alpha(v('--status-conflict'), 0.12),
      'merge.incomingHeaderBackground': alpha(v('--status-working'), 0.3),
      'merge.incomingContentBackground': alpha(v('--status-working'), 0.12),
      'editorError.foreground': hx('--status-stopped'),
      'editorWarning.foreground': hx('--status-waiting'),
    },
  };
}

/** ライト背景（--bg-inset #f0f2f5）上で 4.5:1 以上になる、変数に無い ANSI 色 */
const LIGHT_ANSI = { cyan: '#0b6b7a', brightCyan: '#0a5f6d', brightMagenta: '#6b38bd' };

export function buildXtermTheme(read: VarReader, resolved: Resolved = 'dark') {
  const v = pick(read);
  if (resolved === 'light') {
    return {
      background: v('--bg-inset'),
      foreground: v('--text-primary'),
      cursor: v('--accent-text'),
      selectionBackground: alpha(v('--accent'), 0.25),
      black: v('--text-primary'),
      red: v('--status-stopped'),
      green: v('--status-done'),
      yellow: v('--status-waiting'),
      blue: v('--status-working'),
      magenta: v('--status-conflict'),
      cyan: LIGHT_ANSI.cyan,
      white: v('--text-secondary'),
      brightBlack: v('--text-tertiary'),
      brightRed: v('--diff-del'),
      brightGreen: v('--diff-add'),
      brightYellow: v('--status-attention'),
      brightBlue: v('--accent-text'),
      brightMagenta: LIGHT_ANSI.brightMagenta,
      brightCyan: LIGHT_ANSI.brightCyan,
      brightWhite: v('--text-primary'),
    };
  }
  return {
    background: v('--bg-inset'),
    foreground: v('--text-primary'),
    cursor: v('--accent-text'),
    selectionBackground: alpha(v('--accent'), 0.33),
    black: v('--bg-active'),
    red: v('--status-stopped'),
    green: v('--status-done'),
    yellow: v('--status-waiting'),
    blue: v('--status-working'),
    magenta: v('--status-conflict'),
    cyan: v('--accent-text'),
    white: v('--text-primary'),
    brightBlack: v('--text-tertiary'),
    brightRed: v('--diff-del'),
    brightGreen: v('--diff-add'),
    brightYellow: v('--status-attention'),
  };
}
