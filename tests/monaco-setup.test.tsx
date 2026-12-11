import { describe, expect, test } from 'vitest';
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
