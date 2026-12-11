import { readFileSync } from 'node:fs';
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ErrorView } from '../src/web/components/ErrorBoundary';
import { installGlobalErrorHandlers } from '../src/web/errors';

afterEach(() => vi.restoreAllMocks());

function findButton(node: ReactNode): ReactElement<{ onClick?: () => void }> | null {
  if (!isValidElement(node)) return null;
  const el = node as ReactElement<{ onClick?: () => void; children?: ReactNode }>;
  if (el.type === 'button') return el;
  const kids = ([] as ReactNode[]).concat(el.props.children ?? []);
  for (const k of kids) {
    const r = findButton(k);
    if (r) return r;
  }
  return null;
}

describe('エラー帯の表示', () => {
  test('position fixed か absolute のオーバーレイで表示される', () => {
    const css = readFileSync('src/web/styles.css', 'utf8');
    const rule = css.split('\n').find((l) => l.startsWith('.error-banner {')) ?? '';
    expect(rule).toMatch(/position:\s*(fixed|absolute)/);
    expect(renderToStaticMarkup(createElement(ErrorView, { message: 'x' }))).toContain('class="error-banner"');
  });

  test('閉じるボタンでエラー帯が消える', () => {
    const onClose = vi.fn();
    const html = renderToStaticMarkup(createElement(ErrorView, { message: 'x', onClose }));
    expect(html).toContain('<button type="button" class="error-banner-close" aria-label="閉じる"');
    expect(renderToStaticMarkup(createElement(ErrorView, { message: 'x' }))).not.toContain('<button');
    const btn = findButton(ErrorView({ message: 'x', onClose }));
    btn!.props.onClick!();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('Monaco 内部例外の除外', () => {
  const fire = (target: EventTarget, type: string, init: Record<string, unknown>) =>
    target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), init));

  test('スタックに monaco を含む例外は帯に出ない', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const target = new EventTarget();
    const seen: string[] = [];
    installGlobalErrorHandlers(target, (m) => seen.push(m));
    const err = Object.assign(new Error('Canceled'), { stack: 'Error: Canceled\n at x (/node_modules/monaco-editor/esm/vs/base/common/errors.js:1:1)' });
    fire(target, 'error', { message: 'Canceled', error: err });
    fire(target, 'unhandledrejection', { reason: err });
    expect(seen).toEqual([]);
  });

  test('Monaco 内部例外はコンソールに残る', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const target = new EventTarget();
    installGlobalErrorHandlers(target, () => {});
    const err = Object.assign(new Error('Canceled'), { stack: 'Error: Canceled\n at monaco-editor/esm/x.js' });
    fire(target, 'error', { message: 'Canceled', error: err });
    expect(spy).toHaveBeenCalled();
  });

  test('メッセージや下位フレームに monaco が出るだけの例外は帯に表示される', () => {
    const target = new EventTarget();
    const seen: string[] = [];
    installGlobalErrorHandlers(target, (m) => seen.push(m));
    const a = new Error('failed to save monaco.ts');
    const b = Object.assign(new Error('save failed'), {
      stack: 'Error: save failed\n    at save (/src/web/editorState.ts:1:1)\n    at run (/node_modules/monaco-editor/esm/x.js:1:1)',
    });
    fire(target, 'error', { message: a.message, error: a });
    fire(target, 'unhandledrejection', { reason: b });
    expect(seen).toEqual(['failed to save monaco.ts', 'save failed']);
  });

  test('通常の例外は帯に表示される', () => {
    const target = new EventTarget();
    const seen: string[] = [];
    installGlobalErrorHandlers(target, (m) => seen.push(m));
    fire(target, 'error', { message: 'boom', error: new Error('boom') });
    fire(target, 'unhandledrejection', { reason: new Error('拒否') });
    expect(seen).toEqual(['boom', '拒否']);
  });
});
