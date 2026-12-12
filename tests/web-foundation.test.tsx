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
