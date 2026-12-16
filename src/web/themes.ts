// 色変数（styles.css の :root）から Monaco と xterm の配色を生成する。配色の定義はここ一か所
export const THEME_NAME = 'lineup-dark';

export type VarReader = (name: string) => string;

/** document の :root から色変数を読む */
export const rootVars: VarReader = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const FALLBACK: Record<string, string> = {
  '--bg-canvas': '#131417',
  '--bg-inset': '#0b0c0e',
  '--bg-hover': '#1c1e22',
  '--bg-active': '#23252a',
  '--text-primary': '#e8e9ec',
  '--text-tertiary': '#8d919a',
  '--accent': '#2f6be8',
  '--accent-text': '#8ab0ff',
  '--border': '#2a2c31',
  '--diff-add': '#4cc38a',
  '--diff-del': '#f0717a',
  '--status-attention': '#f2884b',
  '--status-working': '#4ea1ff',
  '--status-waiting': '#e5b54a',
  '--status-conflict': '#b58cf5',
  '--status-done': '#3fb27f',
  '--status-stopped': '#ec5a60',
};

const pick = (read: VarReader) => (name: string) => read(name) || FALLBACK[name] || '#000000';
/** #rrggbb に 2 桁の不透明度を付ける */
const alpha = (hex: string, a: string) => (/^#[0-9a-f]{6}$/i.test(hex) ? hex + a : hex);
const bare = (hex: string) => hex.replace('#', '');

export function buildMonacoTheme(read: VarReader) {
  const v = pick(read);
  const add = v('--diff-add');
  const del = v('--diff-del');
  return {
    base: 'vs-dark' as const, // Monaco の継承元（トークン規則）。配色は下で全て上書きする
    inherit: true,
    rules: [
      { token: '', foreground: bare(v('--text-primary')) },
      { token: 'keyword', foreground: bare(v('--status-conflict')) },
      { token: 'string', foreground: bare(v('--status-done')) },
      { token: 'comment', foreground: bare(v('--text-tertiary')), fontStyle: 'italic' },
      { token: 'number', foreground: bare(v('--status-attention')) },
      { token: 'type', foreground: bare(v('--status-working')) },
      { token: 'function', foreground: bare(v('--accent-text')) },
    ],
    colors: {
      'editor.background': v('--bg-canvas'),
      'editor.foreground': v('--text-primary'),
      'editorLineNumber.foreground': v('--text-tertiary'),
      'editorLineNumber.activeForeground': v('--text-primary'),
      'editor.lineHighlightBackground': v('--bg-hover'),
      'editor.selectionBackground': alpha(v('--accent'), '55'),
      'editorCursor.foreground': v('--accent-text'),
      'editorWidget.background': v('--bg-active'),
      'editorWidget.border': v('--border'),
      'editorGutter.background': v('--bg-canvas'),
      'diffEditor.insertedLineBackground': alpha(add, '21'),
      'diffEditor.removedLineBackground': alpha(del, '21'),
      'diffEditor.insertedTextBackground': alpha(add, '40'),
      'diffEditor.removedTextBackground': alpha(del, '40'),
      'diffEditor.border': v('--border'),
    },
  };
}

export function buildXtermTheme(read: VarReader) {
  const v = pick(read);
  return {
    background: v('--bg-inset'),
    foreground: v('--text-primary'),
    cursor: v('--accent-text'),
    selectionBackground: alpha(v('--accent'), '55'),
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
