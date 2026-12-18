import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, describe, expect, test, vi } from 'vitest';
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

describe('T1: workbench.css 土台と共通部品', () => {
  const css = readFileSync('src/web/styles.css', 'utf8');
  const wb = readFileSync('docs/design/mockups/src/workbench.css', 'utf8');
  test('styles.css に workbench.css の :root 変数と部品 class が含まれる', () => {
    const vars = [...wb.matchAll(/^\s*(--[\w-]+):/gm)].map((m) => m[1]);
    expect(vars.length).toBeGreaterThan(40);
    for (const v of vars) expect(css, v).toContain(`${v}:`);
    for (const c of ['.btn', '.btn.primary', '.btn.ghost', '.btn.danger', '.btn.icon-only', '.kbd', '.chip', '.badge', '.status', '.toast', '.dialog', '.dialog-foot', '.empty', '.row']) {
      expect(css, c).toContain(`${c} {`);
    }
    expect(css).toContain('workbench');
  });
  test('v3 の変数定義（--rail-w・--syntax-*・--term-fg・--selection）が含まれ v2 の見出しではない', () => {
    for (const v of ['--rail-w', '--syntax-keyword', '--term-fg', '--selection']) expect(css, v).toContain(`${v}:`);
    expect(css).toContain('画面設計 v3');
    expect(css).not.toContain('画面設計 v2');
    expect(css).toContain('.btn.primary[disabled]');
  });
  test('旧規則 main { padding:16px } が存在しない', () => {
    expect(css).not.toMatch(/^main\s*\{[^}]*padding:\s*(16px|var\(--space-4\))/m);
    expect(css).not.toMatch(/^main:has\(\.workspace-view\)\s*\{[^}]*padding:\s*0/m);
  });
  test('v2 の旧規則（.row .c-kind の枠付き札・.fs.u・main:has の padding）が残っていない', () => {
    expect(css).not.toMatch(/^\.row \.c-kind \.badge/m);
    expect(css).not.toMatch(/^\.row \.c-kind \{ min-width/m);
    expect(css).not.toMatch(/^\.fs\.u\b/m);
    expect(css.match(/^\.row \.c-kind \{/gm)).toHaveLength(1);
    expect(css).toMatch(/^\.row \.c-kind \{ color: var\(--text-secondary\); \}/m);
  });
  test('フォーカスの輪は outline 2px・変数色で定義されている', () => {
    expect(css).toMatch(/^:focus-visible\s*\{\s*outline:\s*2px solid var\(--focus-ring\);/m);
    expect(css).not.toMatch(/:focus-visible\s*\{[^}]*#7cb7ff/);
  });
  test('入力を内包する枠は外枠のみに輪が付く', () => {
    expect(css).toMatch(/\.composer-input:focus-visible[^{]*\{\s*outline:\s*none;/);
    expect(css).toMatch(/\.composer:focus-within[^{]*\{[^}]*box-shadow/);
  });
  test('状態7種が1つの対応表からアイコン・色・文言を返す', async () => {
    const { TASK_STATUS, TASK_STATUS_ORDER, taskStatusOf } = await import('../src/web/taskStatus');
    expect(TASK_STATUS_ORDER).toEqual(['attention', 'conflict', 'waiting', 'working', 'stopped', 'done', 'discarded']);
    expect(TASK_STATUS_ORDER.map((s) => TASK_STATUS[s].label)).toEqual(['要対応', '競合', '入力待ち', '作業中', '停止', '完了', 'Discard 済み']);
    for (const s of TASK_STATUS_ORDER) {
      const e = taskStatusOf(s);
      expect(e.color).toBe(`var(--status-${s})`);
      expect(e.className).toBe(`s-${s}`);
      expect(e.Icon).toBeTruthy();
    }
    expect(new Set(TASK_STATUS_ORDER.map((s) => TASK_STATUS[s].Icon)).size).toBe(7);
  });
  test('StatusBadge が7状態すべてで同じ class と文言を出す', async () => {
    const { StatusBadge, TASK_STATUS, TASK_STATUS_ORDER } = await import('../src/web/taskStatus');
    for (const s of TASK_STATUS_ORDER) {
      const html = renderToStaticMarkup(createElement(StatusBadge, { state: s }));
      expect(html).toMatch(new RegExp(`^<span class="status s-${s}"><svg[^>]*class="[^"]*icon-sm[^"]*s-${s}[^"]*"[^>]*aria-hidden="true"`));
      expect(html).toContain(`<span class="lbl">${TASK_STATUS[s].label}</span>`);
    }
  });
  test('ボタン5種・Kbd・札・トースト・確認ダイアログが見本の class 名と入れ子で描画される', async () => {
    const { Button } = await import('../src/web/components/Button');
    const { Kbd } = await import('../src/web/components/Kbd');
    const { Badge } = await import('../src/web/components/Badge');
    const { ToastStack } = await import('../src/web/components/Toasts');
    const { ConfirmDialog } = await import('../src/web/components/ConfirmDialog');
    const cls = (v: string) => renderToStaticMarkup(createElement(Button, { variant: v as never }, 'x')).match(/class="([^"]*)"/)![1];
    expect(cls('primary')).toBe('btn primary');
    expect(cls('secondary')).toBe('btn');
    expect(cls('ghost')).toBe('btn ghost');
    expect(cls('danger')).toBe('btn danger');
    expect(cls('icon')).toBe('btn ghost icon-only');
    expect(renderToStaticMarkup(createElement(Button, { size: 'sm' }, 'x'))).toContain('class="btn sm"');
    expect(renderToStaticMarkup(createElement(Kbd, null, 'C'))).toBe('<kbd class="kbd">C</kbd>');
    expect(renderToStaticMarkup(createElement(Badge, { tone: 'accent', children: '推奨' }))).toBe('<span class="badge accent">推奨</span>');
    expect(renderToStaticMarkup(createElement(Badge, { children: '不具合修正' }))).toBe('<span class="badge">不具合修正</span>');
    const toast = renderToStaticMarkup(createElement(ToastStack, { notices: [{ id: 1, kind: 'success', message: 'Merge しました', detail: 'task/x → main' }] as never }));
    expect(toast).toMatch(/<div class="toast[^"]*"[^>]*><svg[^>]*class="[^"]*\bicon\b[^"]*"[\s\S]*<div[^>]*><div class="tt">Merge しました<\/div><div class="td[^"]*">/);
    const dlg = renderToStaticMarkup(createElement(ConfirmDialog, { title: 'Discard しますか', message: '元に戻せません', confirmLabel: 'Discard する', danger: true, onResult: () => {} }));
    expect(dlg).toMatch(/<div class="dialog"[^>]*role="alertdialog"[^>]*><div class="dialog-body"><h2[^>]*>Discard しますか<\/h2><p[^>]*>元に戻せません<\/p><\/div><div class="dialog-foot"><button[^>]*class="btn ghost"[^>]*>キャンセル<kbd class="kbd">Esc<\/kbd><\/button><button[^>]*class="btn danger-solid"[^>]*>Discard する<\/button><\/div><\/div>/);
  });
  test('window.confirm を使わず確認ダイアログ部品で出る', () => {
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
    for (const f of walk('src/web').filter((x) => /\.tsx?$/.test(x))) expect(readFileSync(f, 'utf8'), f).not.toMatch(/window\.confirm\(|(?<![\w.])confirm\(\s*['"`]/);
    expect(readFileSync('src/web/confirmState.ts', 'utf8')).toContain('askConfirm');
  });
});

// T4: ライトのトークン（review-r5 L1・L2・L5・L7）。実ブラウザで styles.css の計算値を測る
describe('T4: ライトのトークンと幕・影', async () => {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);
  const css = readFileSync(join(__dirname, '../src/web/styles.css'), 'utf8');
  const vars = ['--bg-hover', '--bg-active', '--border', '--border-strong', '--border-control', '--overlay', '--overlay-soft', '--shadow-popover', '--shadow-menu', '--shadow-palette', '--status-waiting', '--status-attention'];
  const read = async (theme: 'light' | 'dark') => {
    const page = await browser!.newPage();
    await page.setContent(`<!doctype html><html data-theme="${theme}"><body><div id="p"></div><div class="row" id="r"></div><div class="row selected" id="s"></div></body></html>`);
    await page.addStyleTag({ content: css });
    const out = await page.evaluate((names) => {
      const cs = getComputedStyle(document.documentElement);
      const o: Record<string, string> = {};
      for (const n of names) o[n] = cs.getPropertyValue(n).trim();
      const probe = document.getElementById('p')!;
      const color = (v: string) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
      const bg = (id: string) => getComputedStyle(document.getElementById(id)!).backgroundColor;
      return { raw: o, hover: color('--bg-hover'), active: color('--bg-active'), strong: color('--border-strong'), control: color('--border-control'), border: color('--border'), selBg: bg('s') };
    }, vars);
    await page.close();
    return out;
  };
  const lum = (c: string) => {
    const [r, g, b] = (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
  const t = browser ? test : test.skip;
  afterAll(async () => { await browser?.close().catch(() => undefined); }, 30_000);

  t('ライトで hover と選択の背景色が異なる', async () => {
    const l = await read('light');
    expect(l.hover).toBe('rgb(243, 244, 246)');
    expect(l.active).toBe('rgb(228, 232, 238)');
    expect(ratio(l.hover, l.active)).toBeGreaterThanOrEqual(1.1);
    expect(l.selBg).toBe(l.active);
  });
  t('ライトの --border / --border-strong / --border-control が段階的に異なる', async () => {
    const l = await read('light');
    expect(l.strong).toBe('rgb(184, 190, 200)');
    expect(l.control).toBe('rgb(140, 147, 158)');
    expect(new Set([l.border, l.strong, l.control]).size).toBe(3);
    const white = 'rgb(255, 255, 255)';
    expect(ratio(l.border, white)).toBeLessThan(ratio(l.strong, white));
    expect(ratio(l.strong, white)).toBeLessThan(ratio(l.control, white));
    expect(ratio(l.control, white)).toBeGreaterThanOrEqual(3);
  });
  t('ライトの幕と影が r5 の寸法に合う', async () => {
    const { raw } = await read('light');
    const norm = (s: string) => s.replace(/\s+/g, ' ');
    expect(norm(raw['--overlay']!)).toBe('rgb(15 17 21 / .32)');
    expect(norm(raw['--overlay-soft']!)).toBe('rgb(15 17 21 / .12)');
    expect(norm(raw['--shadow-popover']!)).toBe('0 0 0 1px rgb(16 24 40 / .04), 0 12px 32px rgb(16 24 40 / .14)');
    expect(norm(raw['--shadow-menu']!)).toBe('0 0 0 1px rgb(16 24 40 / .04), 0 12px 32px rgb(16 24 40 / .12)');
    expect(norm(raw['--shadow-palette']!)).toBe('0 0 0 1px rgb(16 24 40 / .04), 0 12px 32px rgb(16 24 40 / .16)');
  });
  t('ライトで操作の部品の枠が --border-control、選んだ行の文字が primary・medium になる', async () => {
    const page = await browser!.newPage();
    await page.setContent('<!doctype html><html data-theme="light"><body><button class="switch" id="sw"></button><label class="radio"><i id="rd"></i></label><input class="check" id="ck" type="checkbox"><a class="nav-item" id="n1">a</a><a class="nav-item" id="n2" aria-current="page">b</a><div class="chg-row on" id="c1">x</div><div class="chg-row" id="c2">y</div></body></html>');
    await page.addStyleTag({ content: css });
    const r = await page.evaluate(() => {
      const s = (id: string) => getComputedStyle(document.getElementById(id)!);
      return { sw: s('sw').backgroundColor, rd: s('rd').borderTopColor, ck: s('ck').borderTopColor, n1: [s('n1').color, s('n1').fontWeight], n2: [s('n2').color, s('n2').fontWeight], c1: s('c1').color, c2: s('c2').color };
    });
    await page.close();
    expect([r.sw, r.rd, r.ck]).toEqual(['rgb(140, 147, 158)', 'rgb(140, 147, 158)', 'rgb(140, 147, 158)']);
    expect(r.n2[0]).not.toBe(r.n1[0]);
    expect(r.n2[1]).toBe(r.n1[1]); // 太さを変えるとライトだけ寸法が動くので、差は色で付ける
    expect(r.c1).not.toBe(r.c2);
  });
  t('ライトで浮く部品（⌘K・⌘P・select）の枠が --border、input.radio-dot が --border-control（r5 L1）', async () => {
    const page = await browser!.newPage();
    await page.setContent('<!doctype html><html data-theme="light"><body><div class="modal command-palette" id="a"></div><div class="palette" id="b"></div><ul class="select-list" id="c"></ul><input class="radio-dot" id="d" type="radio"><div id="p"></div></body></html>');
    await page.addStyleTag({ content: css });
    const r = await page.evaluate(() => {
      const s = (id: string) => getComputedStyle(document.getElementById(id)!);
      const p = document.getElementById('p')!; p.style.color = 'var(--border)';
      return { border: getComputedStyle(p).color, a: s('a').borderTopColor, b: s('b').borderTopColor, c: s('c').borderTopColor, d: s('d').borderTopColor };
    });
    await page.close();
    expect([r.a, r.b, r.c]).toEqual([r.border, r.border, r.border]);
    expect(r.d).toBe('rgb(140, 147, 158)');
  });
  t('ライトの待ちの色が r5 の指定に合い、要対応と離れる', async () => {
    const l = await read('light');
    expect(l.raw['--status-waiting']).toBe('#7a6300');
    expect(l.raw['--status-waiting']).not.toBe(l.raw['--status-attention']);
  });
  t('ダークのトークン値が変わらない', async () => {
    const d = await read('dark');
    expect(d.raw['--bg-hover']).toBe('#1c1e22');
    expect(d.raw['--bg-active']).toBe('#23252a');
    expect(d.raw['--border-strong']).toBe('#3b3e45');
    expect(d.raw['--border-control']).toBe('#5a5e66');
    expect(d.raw['--overlay']).toBe('rgb(0 0 0 / .6)');
    expect(d.raw['--overlay-soft']).toBe('rgb(0 0 0 / .32)');
    expect(d.raw['--shadow-popover']).toBe('0 8px 24px rgb(0 0 0 / .45)');
    expect(d.raw['--status-waiting']).toBe('#e5b54a');
  });
});
