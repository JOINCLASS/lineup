import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { DIFF_EDITOR_OPTIONS, DIFF_THEME, DiffViewer, hunkSides } from '../src/web/components/DiffViewer';
import { buildMonacoTheme, buildXtermTheme, THEME_NAME } from '../src/web/themes';
import { DIFF_VIEW_OPTIONS, diffHighlightFor } from '../src/web/components/diffOptions';
import { createGetWorker, disposeDiffEditor } from '../src/web/monacoWorkers';

const make = (name: string) =>
  class {
    name = name;
  };
const getWorker = createGetWorker({
  editor: make('editor'),
  ts: make('ts'),
  json: make('json'),
  css: make('css'),
  html: make('html'),
} as never);
const nameOf = (label: string) => (getWorker('id', label) as unknown as { name: string }).name;

describe('Monaco worker の label 分岐', () => {
  test('typescript と javascript は ts worker', () => {
    expect(nameOf('typescript')).toBe('ts');
    expect(nameOf('javascript')).toBe('ts');
  });
  test('json・css 系・html 系は専用 worker', () => {
    expect(nameOf('json')).toBe('json');
    for (const l of ['css', 'scss', 'less']) expect(nameOf(l)).toBe('css');
    for (const l of ['html', 'handlebars', 'razor']) expect(nameOf(l)).toBe('html');
  });
  test('未知の label は editor worker', () => {
    expect(nameOf('python')).toBe('editor');
    expect(nameOf('')).toBe('editor');
  });
});

describe('DiffEditor の破棄', () => {
  test('モデルを外してから editor を dispose する。開閉を繰り返しても例外なし', () => {
    for (let i = 0; i < 3; i++) {
      const calls: string[] = [];
      const model = { dispose: () => calls.push('model.dispose') };
      const ed = {
        getModel: () => ({ original: model, modified: model }),
        setModel: (m: unknown) => calls.push(m === null ? 'setModel(null)' : 'setModel'),
        dispose: () => calls.push('editor.dispose'),
      };
      expect(() => disposeDiffEditor(ed as never)).not.toThrow();
      expect(calls.indexOf('setModel(null)')).toBeLessThan(calls.indexOf('editor.dispose'));
      expect(calls.indexOf('editor.dispose')).toBeLessThan(calls.indexOf('model.dispose'));
    }
  });
  test('dispose 済みでも例外を出さない', () => {
    const ed = {
      getModel: () => {
        throw new Error('x');
      },
      setModel: () => {
        throw new Error('y');
      },
      dispose: () => {},
    };
    expect(() => disposeDiffEditor(ed as never)).not.toThrow();
  });
});

const vars: Record<string, string> = {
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
describe('テーマの生成', () => {
  test('色変数から lineup-dark が生成され vs-dark を使わない', () => {
    const t = buildMonacoTheme((k) => vars[k] ?? '');
    expect(THEME_NAME).toBe('lineup-dark');
    expect(THEME_NAME).not.toBe('vs-dark');
    expect(t.colors['editor.background']).toBe('#131417');
    expect(t.colors['editor.foreground']).toBe('#e8e9ec');
    expect(t.colors['diffEditor.insertedTextBackground']).toMatch(/^#4cc38a/i);
    expect(t.colors['diffEditor.removedTextBackground']).toMatch(/^#f0717a/i);
  });
  test('xterm テーマが色変数から生成される', () => {
    const t = buildXtermTheme((k) => vars[k] ?? '');
    expect(t.background).toBe('#0b0c0e');
    expect(t.foreground).toBe('#e8e9ec');
    expect(t.green).toBe('#3fb27f');
    expect(t.red).toBe('#ec5a60');
  });
});

describe('タスク画面の Monaco 差分', () => {
  test('行番号が表示され、配色は lineup-dark', () => {
    expect(DIFF_EDITOR_OPTIONS.lineNumbers).toBe('on');
    expect(DIFF_EDITOR_OPTIONS.readOnly).toBe(true);
    expect(DIFF_THEME).toBe('lineup-dark');
  });
  test('ファイルの札と Diff / File の切替が出る', () => {
    const h = renderToStaticMarkup(createElement(DiffViewer, { path: 'src/a.ts', original: 'a', modified: 'b' }));
    expect(h).toContain('data-testid="file-tab"');
    expect(h).toContain('a.ts');
    expect(h).toMatch(/role="tab"[^>]*aria-selected="true"[^>]*>Diff</);
    expect(h).toMatch(/role="tab"[^>]*aria-selected="false"[^>]*>File</);
  });
  test('見本の hunk 文を左右の本文に分ける', () => {
    expect(hunkSides('@@ -1,2 +1,3 @@\n a\n-b\n+c\n+d')).toEqual({ original: 'a\nb', modified: 'a\nc\nd' });
  });
});

// r4-#2: design-spec 4.1 の値（CSS の記法は rgb(… / a) のまま読んでも 8 桁の16進になる）
describe('Monaco の配色が design-spec 4.1 の値', () => {
  const css: Record<string, string> = {
    ...vars,
    '--text-secondary': '#a8abb3',
    '--text-disabled': '#5a5e66',
    '--text-tertiary': '#8d919a',
    '--bg-elevated': '#1a1b1f',
    '--border-subtle': '#1f2125',
    '--border-strong': '#3b3e45',
    '--selection': 'rgb(47 107 232 / .30)',
    '--accent-subtle': 'rgb(47 107 232 / .16)',
    '--diff-add-bg': 'rgb(63 178 127 / .13)',
    '--diff-del-bg': 'rgb(229 72 77 / .13)',
    '--syntax-keyword': '#c792ea',
    '--syntax-string': '#a5d6a7',
    '--syntax-comment': '#7f848e',
    '--syntax-function': '#82aaff',
    '--syntax-number': '#f78c6c',
    '--syntax-type': '#ffcb6b',
  };
  const t = buildMonacoTheme((k) => css[k] ?? '');
  const c = t.colors as Record<string, string>;
  test.each([
    ['editor.background', '#131417'],
    ['editorGutter.background', '#131417'],
    ['editor.foreground', '#e8e9ec'],
    ['editorLineNumber.foreground', '#8d919a'],
    ['editorLineNumber.activeForeground', '#a8abb3'],
    ['editor.lineHighlightBackground', '#1c1e22'],
    ['editor.lineHighlightBorder', '#00000000'],
    ['editor.selectionBackground', '#2f6be84d'],
    ['editor.inactiveSelectionBackground', '#2f6be829'],
    ['editor.findMatchHighlightBackground', '#2f6be829'],
    ['editorCursor.foreground', '#8ab0ff'],
    ['editorWhitespace.foreground', '#1f2125'],
    ['editorIndentGuide.background1', '#1f2125'],
    ['editorIndentGuide.activeBackground1', '#3b3e45'],
    ['editorWidget.background', '#1a1b1f'],
    ['editorSuggestWidget.background', '#1a1b1f'],
    ['editorHoverWidget.background', '#1a1b1f'],
    ['editorWidget.border', '#2a2c31'],
    ['input.border', '#2a2c31'],
    ['editorSuggestWidget.selectedBackground', '#23252a'],
    ['list.activeSelectionBackground', '#23252a'],
    ['focusBorder', '#2f6be8'],
    ['scrollbarSlider.background', '#3b3e4566'],
    ['scrollbarSlider.hoverBackground', '#3b3e4599'],
    ['scrollbarSlider.activeBackground', '#3b3e45cc'],
    ['editorOverviewRuler.border', '#00000000'],
    ['diffEditor.insertedLineBackground', '#3fb27f21'],
    ['diffEditorGutter.insertedLineBackground', '#3fb27f21'],
    ['diffEditor.insertedTextBackground', '#4cc38a2e'],
    ['diffEditor.removedLineBackground', '#e5484d21'],
    ['diffEditorGutter.removedLineBackground', '#e5484d21'],
    ['diffEditor.removedTextBackground', '#f0717a2e'],
    ['diffEditor.diagonalFill', '#1f2125'],
    ['diffEditor.border', '#1f2125'],
    ['diffEditorOverview.insertedForeground', '#4cc38a'],
    ['diffEditorOverview.removedForeground', '#f0717a'],
    ['merge.currentHeaderBackground', '#b58cf54d'],
    ['merge.currentContentBackground', '#b58cf51f'],
    ['merge.incomingHeaderBackground', '#4ea1ff4d'],
    ['merge.incomingContentBackground', '#4ea1ff1f'],
    ['editorError.foreground', '#ec5a60'],
    ['editorWarning.foreground', '#e5b54a'],
  ])('%s = %s', (key, want) => {
    expect(c[key]).toBe(want);
  });
  test('書式の規則は --syntax-* で、コメントは斜体にしない', () => {
    const r = (tok: string) => t.rules.find((x) => x.token === tok) as { foreground?: string; fontStyle?: string } | undefined;
    expect(r('keyword')?.foreground).toBe('c792ea');
    expect(r('storage')?.foreground).toBe('c792ea');
    expect(r('string')?.foreground).toBe('a5d6a7');
    expect(r('comment')?.foreground).toBe('7f848e');
    expect(r('comment')?.fontStyle ?? '').not.toContain('italic');
    expect(r('entity.name.function')?.foreground).toBe('82aaff');
    expect(r('number')?.foreground).toBe('f78c6c');
    expect(r('type')?.foreground).toBe('ffcb6b');
    expect(r('')?.foreground).toBe('e8e9ec');
  });
});

describe('ライトのテーマ生成', () => {
  test('lineup-light は vs を継承し、背景は --bg-canvas。xterm は 16 色がそろう', () => {
    const vars: Record<string, string> = { '--bg-canvas': '#ffffff', '--bg-inset': '#f0f2f5' };
    const m = buildMonacoTheme((k) => vars[k] ?? '', 'light');
    expect(m.base).toBe('vs');
    expect(m.colors['editor.background']).toBe('#ffffff');
    expect(Object.keys(buildXtermTheme((k) => vars[k] ?? '', 'light'))).toHaveLength(20);
  });
});

describe('Diff の構文色・行内強調・現在行 (T5)', () => {
  test('拡張子から Monaco の language を決める', async () => {
    const { languageFromPath } = await import('../src/web/components/languageFromPath');
    expect(languageFromPath('src/a.ts')).toBe('typescript');
    expect(languageFromPath('a/b.tsx')).toBe('typescript');
    expect(languageFromPath('x.json')).toBe('json');
    expect(languageFromPath('README.md')).toBe('markdown');
    expect(languageFromPath('s.css')).toBe('css');
    expect(languageFromPath('Makefile')).toBe('plaintext');
    expect(languageFromPath(undefined)).toBe('plaintext');
  });
  test('括弧の色分けを切り、行内の差分強調と現在行を有効にする', () => {
    expect(DIFF_VIEW_OPTIONS.bracketPairColorization).toEqual({ enabled: false });
    expect(DIFF_VIEW_OPTIONS.renderLineHighlight).toBe('line');
    expect(DIFF_VIEW_OPTIONS.diffAlgorithm).toBe('advanced');
    expect(DIFF_VIEW_OPTIONS.renderIndicators).toBe(true);
  });
  test('テーマ: 現在行・行内強調・対応しない括弧の色が変数から出る', () => {
    const light: Record<string, string> = { ...vars, '--text-primary': '#1b1f24', '--bg-hover': '#f3f4f6', '--diff-add': '#17703f', '--diff-del': '#b0242d' };
    const m = buildMonacoTheme((k) => light[k] ?? '', 'light');
    expect(m.colors['editorBracketHighlight.unexpectedBracket.foreground']).toBe('#1b1f24');
    expect(m.colors['editor.lineHighlightBackground']).toBe('#f3f4f6');
    expect(m.colors['diffEditor.insertedTextBackground']).toBe('#17703f1f');
    expect(m.colors['diffEditor.removedTextBackground']).toBe('#b0242d1f');
  });
  test('読むだけの Diff は現在行の灰を出さず、編集できる Diff は出す', () => {
    expect(diffHighlightFor(false).renderLineHighlight).toBe('none');
    expect(diffHighlightFor(true).renderLineHighlight).toBe('line');
    expect(diffHighlightFor(false).diffAlgorithm).toBe('advanced');
  });
});
