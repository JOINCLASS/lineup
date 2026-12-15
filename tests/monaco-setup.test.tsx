import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { DIFF_EDITOR_OPTIONS, DIFF_THEME, DiffViewer, hunkSides } from '../src/web/components/DiffViewer';
import { buildMonacoTheme, buildXtermTheme, THEME_NAME } from '../src/web/themes';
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
