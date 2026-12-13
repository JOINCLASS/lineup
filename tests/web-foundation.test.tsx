import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
import { ErrorBoundary, ErrorView } from '../src/web/components/ErrorBoundary';
import { installGlobalErrorHandlers, errorMessage } from '../src/web/errors';
import { connectEvents } from '../src/web/useEvents';
import { initToken } from '../src/web/token';

describe('エラー表示', () => {
  test('失敗する fetch でも未捕捉例外にならずエラー表示が出る', async () => {
    const api = createApi((async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch);
    const err = await api.workspaces().catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect(renderToStaticMarkup(createElement(ErrorView, { message: errorMessage(err) }))).toContain('Failed to fetch');
  });
  test('Promise 拒否と window error を捕まえて表示へ渡す', () => {
    const target = new EventTarget();
    const seen: string[] = [];
    const off = installGlobalErrorHandlers(target, (m) => seen.push(m));
    const ev = Object.assign(new Event('unhandledrejection', { cancelable: true }), { reason: new Error('拒否された') });
    target.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    target.dispatchEvent(Object.assign(new Event('error'), { message: 'boom' }));
    expect(seen).toEqual(['拒否された', 'boom']);
    target.dispatchEvent(Object.assign(new Event('error'), { message: 'ResizeObserver loop completed with undelivered notifications.' }));
    expect(seen).toHaveLength(2);
    off();
    target.dispatchEvent(Object.assign(new Event('error'), { message: 'x' }));
    expect(seen).toHaveLength(2);
  });
  test('エラー境界が描画例外を捕まえて表示する', () => {
    const state = ErrorBoundary.getDerivedStateFromError(new Error('描画で失敗'));
    const b = new ErrorBoundary({ children: null });
    b.state = state;
    expect(renderToStaticMarkup(b.render() as never)).toContain('描画で失敗');
    expect(renderToStaticMarkup(createElement(ErrorBoundary, null, createElement('p', null, 'ok')))).toContain('ok');
  });
  test('API のエラー理由が画面に表示される', async () => {
    const api = createApi((async () =>
      new Response(JSON.stringify({ error: 'ブランチがありません', detail: 'fatal: bad ref' }), { status: 400 })) as unknown as typeof fetch);
    const err = await api.workspaces().catch((e: Error) => e);
    const html = renderToStaticMarkup(createElement(ErrorView, { message: errorMessage(err) }));
    expect(html).toContain('ブランチがありません');
    expect(html).toContain('fatal: bad ref');
    expect(html).toContain('role="alert"');
  });
});

describe('外部 CDN', () => {
  const walk = (d: string): string[] =>
    readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
  const re = /jsdelivr|unpkg|cdnjs/i;
  test('ソースに CDN の URL が無い', () => {
    for (const f of walk('src')) expect(readFileSync(f, 'utf8'), f).not.toMatch(re);
  });
  test('ビルド成果物に CDN の URL が無い（ビルド済みの場合）', () => {
    if (!existsSync('dist/web')) return;
    for (const f of walk('dist/web').filter((f) => /\.(js|css|html)$/.test(f))) expect(readFileSync(f, 'utf8'), f).not.toMatch(re);
  });
});

describe('イベント購読', () => {
  test('イベントで更新を呼び、解除で閉じる', () => {
    const listeners: Record<string, (e: { data: string }) => void> = {};
    const close = vi.fn();
    const urls: string[] = [];
    const fake = function (url: string) {
      urls.push(url);
      return { addEventListener: (t: string, f: (e: { data: string }) => void) => (listeners[t] = f), close };
    } as unknown as typeof EventSource;
    const got: unknown[] = [];
    const stop = connectEvents((e) => got.push(e), 'tok', fake);
    expect(urls[0]).toBe('/api/events?token=tok');
    listeners['files-changed']({ data: JSON.stringify({ workspaceId: 'w1' }) });
    listeners['agent-state']({ data: 'not json' });
    expect(got).toEqual([{ type: 'files-changed', data: { workspaceId: 'w1' } }]);
    stop();
    expect(close).toHaveBeenCalled();
  });
});

describe('URL トークン除去', () => {
  test('読み込み後に history.replaceState で token が消え、保持したトークンで API が成功する', async () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    const replaceState = vi.fn();
    const loc = { search: '?token=abc&x=1', pathname: '/workspaces/w1', hash: '#h' };
    const token = initToken(loc, storage, { replaceState });
    expect(token).toBe('abc');
    expect(replaceState).toHaveBeenCalledWith(null, '', '/workspaces/w1?x=1#h');
    const calls: RequestInit[] = [];
    const f = (async (_u: unknown, init: RequestInit) => {
      calls.push(init);
      return new Response('[]', { status: 200 });
    }) as unknown as typeof fetch;
    await createApi(f, token).workspaces();
    expect((calls[0].headers as Record<string, string>).authorization).toBe('Bearer abc');
  });
  test('token が無ければ replaceState せず保存済みを使う', () => {
    const replaceState = vi.fn();
    const storage = { getItem: () => 'saved', setItem: vi.fn() };
    expect(initToken({ search: '', pathname: '/', hash: '' }, storage, { replaceState })).toBe('saved');
    expect(replaceState).not.toHaveBeenCalled();
  });
});

describe('DELETE のヘッダー（本文が無いときは content-type を付けない）', () => {
  test('作業場・ファイル・フォルダ・端末の DELETE は content-type 無し、本文ありの POST は付く', async () => {
    const calls: { method?: string; headers: Record<string, string> }[] = [];
    const f = (async (_url: string, init: RequestInit) => {
      calls.push({ method: init.method, headers: init.headers as Record<string, string> });
      return new Response('{"ok":true}', { status: 200 });
    }) as unknown as typeof fetch;
    const api = createApi(f, 'tok');
    await api.deleteWorkspace('w1');
    await api.deleteFile('w1', 'a.txt');
    await api.deleteFolder('w1', 'dir');
    await api.closeTerminal('w1', 't1');
    expect(calls.map((c) => c.method)).toEqual(['DELETE', 'DELETE', 'DELETE', 'DELETE']);
    for (const c of calls) {
      expect(c.headers['content-type']).toBeUndefined();
      expect(c.headers['x-workbench']).toBe('1');
      expect(c.headers.authorization).toBe('Bearer tok');
    }
    await api.stage('w1', ['a.txt']);
    expect(calls[4].headers['content-type']).toBe('application/json');
  });
});

describe('T6: 共通部品・キー操作', () => {
  test('Select がキーボードで選べる（↑↓ で動き、Enter で決め、Esc で閉じる）', async () => {
    const { selectKey } = await import('../src/web/selectState');
    expect(selectKey('ArrowDown', 3, 0)).toEqual({ type: 'move', index: 1 });
    expect(selectKey('ArrowDown', 3, 2)).toEqual({ type: 'move', index: 2 });
    expect(selectKey('ArrowUp', 3, 0)).toEqual({ type: 'move', index: 0 });
    expect(selectKey('Home', 3, 2)).toEqual({ type: 'move', index: 0 });
    expect(selectKey('End', 3, 0)).toEqual({ type: 'move', index: 2 });
    expect(selectKey('Enter', 3, 1)).toEqual({ type: 'pick', index: 1 });
    expect(selectKey(' ', 3, 1)).toEqual({ type: 'pick', index: 1 });
    expect(selectKey('Escape', 3, 1)).toEqual({ type: 'close' });
    expect(selectKey('a', 3, 1)).toBeNull();
    const { Select } = await import('../src/web/components/Select');
    const html = renderToStaticMarkup(createElement(Select, { name: 'k', value: 'b', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], onChange: () => {} }));
    expect(html).toContain('aria-haspopup="listbox"');
    expect(html).toContain('name="k"');
  });
  test('入力中は J/K/C が効かない', async () => {
    const { appKey } = await import('../src/web/appKeys');
    const k = (key: string, o: Record<string, boolean> = {}) => ({ key, metaKey: false, ctrlKey: false, shiftKey: false, ...o });
    expect(appKey(k('j'), false)).toBe('next');
    expect(appKey(k('k'), false)).toBe('prev');
    expect(appKey(k('c'), false)).toBe('create');
    expect(appKey(k('Enter'), false)).toBe('open');
    for (const c of ['j', 'k', 'c', 'Enter']) expect(appKey(k(c), true)).toBeNull();
    expect(appKey(k('Enter', { metaKey: true }), true)).toBe('submit');
    expect(appKey(k('j', { metaKey: true }), true)).toBe('terminal');
  });
  test('⌘K で CommandPalette が開く', async () => {
    const { appKey } = await import('../src/web/appKeys');
    const k = (key: string, o: Record<string, boolean> = {}) => ({ key, metaKey: false, ctrlKey: false, shiftKey: false, ...o });
    expect(appKey(k('k', { metaKey: true }), false)).toBe('commandPalette');
    expect(appKey(k('k', { ctrlKey: true }), true)).toBe('commandPalette');
    const { CommandPalette, paletteItems } = await import('../src/web/components/CommandPalette');
    const items = paletteItems([{ id: 't1', title: '認証を直す', state: 'working' } as never], '認証');
    expect(items.map((i) => i.label)).toEqual(['認証を直す']);
    expect(paletteItems([], '').map((i) => i.label)).toContain('New task');
    const html = renderToStaticMarkup(createElement(CommandPalette, { tasks: [], onClose: () => {}, onPick: () => {} }));
    expect(html).toContain('role="dialog"');
    expect(html).toContain('role="combobox"');
  });
  test('部品が揃い、window.confirm と素の select が src/web に残らない', () => {
    for (const n of ['Button', 'Kbd', 'Select', 'Chip', 'ConfirmDialog', 'CommandPalette']) expect(existsSync(`src/web/components/${n}.tsx`), n).toBe(true);
    const walk = (d: string): string[] => readdirSync(d).flatMap((x) => (statSync(join(d, x)).isDirectory() ? walk(join(d, x)) : [join(d, x)]));
    for (const f of walk('src/web').filter((x) => /\.tsx?$/.test(x))) {
      const s = readFileSync(f, 'utf8');
      expect(s, f).not.toMatch(/window\.confirm|(?<![.\w])(?<!await )confirm\(/);
      if (!f.endsWith('Select.tsx')) expect(s, f).not.toMatch(/<select[\s>]/);
    }
  });
  test('Button・Kbd・Chip の描画', async () => {
    const { Button } = await import('../src/web/components/Button');
    const { Kbd } = await import('../src/web/components/Kbd');
    const { Chip } = await import('../src/web/components/Chip');
    expect(renderToStaticMarkup(createElement(Button, { variant: 'danger' }, 'x'))).toMatch(/<button[^>]*type="button"[^>]*class="[^"]*danger/);
    expect(renderToStaticMarkup(createElement(Kbd, null, '⌘K'))).toContain('<kbd');
    expect(renderToStaticMarkup(createElement(Chip, null, 'claude'))).toContain('chip');
  });
});
