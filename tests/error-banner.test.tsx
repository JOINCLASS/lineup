import { readFileSync } from 'node:fs';
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { ErrorView } from '../src/web/components/ErrorBoundary';
import { Button } from '../src/web/components/Button';
import { ToastStack } from '../src/web/components/Toasts';
import { installGlobalErrorHandlers } from '../src/web/errors';
import { createNotifier, type Notice } from '../src/web/toastState';

afterEach(() => vi.restoreAllMocks());

function findButton(node: ReactNode): ReactElement<{ onClick?: () => void }> | null {
  if (Array.isArray(node)) {
    for (const k of node) {
      const r = findButton(k);
      if (r) return r;
    }
    return null;
  }
  if (!isValidElement(node)) return null;
  const el = node as ReactElement<{ onClick?: () => void; children?: ReactNode }>;
  if (el.type === 'button' || el.type === Button) return el;
  const kids = ([] as ReactNode[]).concat(el.props.children ?? []);
  for (const k of kids) {
    const r = findButton(k);
    if (r) return r;
  }
  return null;
}

describe('エラーのトースト表示', () => {
  const notice = (id: number, message: string, detail?: string): Notice => ({ id, kind: 'error', message, detail });
  const render = (notices: Notice[]) => renderToStaticMarkup(createElement(ToastStack, { notices }));

  test('失敗すると日本語の要約を含むトーストが出る', () => {
    const n = createNotifier();
    n.error(new Error('Failed to fetch'));
    const html = render(n.list());
    expect(html).toContain('サーバーに接続できません');
    expect(html).toContain('role="alert"');
  });

  test('詳細は既定で閉じており、開くと出る', () => {
    const html = render([notice(1, '操作に失敗しました', 'boom')]);
    expect(html).toContain('<details>');
    expect(html).not.toContain('<details open');
    expect(html).toContain('<pre>boom</pre>');
  });

  test('生の英語メッセージは要約に出ず詳細側に出る', () => {
    const n = createNotifier();
    n.error(new Error('Something exploded'));
    const [item] = n.list();
    expect(item.message).not.toMatch(/exploded/);
    expect(item.detail).toContain('Something exploded');
  });

  test('最大 3 件まで表示され、新しいものが下に積まれる', () => {
    const html = render([1, 2, 3, 4].map((i) => notice(i, `失敗${i}`)));
    expect(html).not.toContain('失敗1');
    expect(html.indexOf('失敗2')).toBeLessThan(html.indexOf('失敗3'));
    expect(html.indexOf('失敗3')).toBeLessThan(html.indexOf('失敗4'));
  });

  test('エラーは自動で消えず、閉じるボタンで消える', () => {
    vi.useFakeTimers();
    const n = createNotifier(10);
    n.error(new Error('x'));
    vi.advanceTimersByTime(60000);
    vi.useRealTimers();
    expect(n.list()).toHaveLength(1);
    const root = ToastStack({ notices: n.list(), onDismiss: n.dismiss });
    findButton(root)!.props.onClick!();
    expect(n.list()).toHaveLength(0);
  });

  test('描画失敗の ErrorView も右下のトーストで、詳細は閉じている', () => {
    const onClose = vi.fn();
    const html = renderToStaticMarkup(createElement(ErrorView, { message: 'Error: x', onClose }));
    expect(html).toContain('toast-stack');
    expect(html).toContain('画面の描画に失敗しました');
    expect(html).not.toContain('<details open');
    findButton(ErrorView({ message: 'x', onClose }))!.props.onClick!();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('トーストの領域は右下に固定され、画面上部の作業場バーと交差しない', () => {
    const css = readFileSync('src/web/styles.css', 'utf8');
    const rule = css.split('\n').find((l) => l.startsWith('.toast-stack {')) ?? '';
    expect(rule).toMatch(/position:\s*fixed/);
    expect(rule).toMatch(/bottom:/);
    expect(rule).toMatch(/right:/);
    expect(rule).not.toMatch(/top:|translateX/);
  });

  test('styles.css に .error-banner の指定（position: fixed・z-index: 1000）が残らない', () => {
    const css = readFileSync('src/web/styles.css', 'utf8');
    expect(css).not.toContain('error-banner');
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
