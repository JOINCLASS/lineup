import { createElement } from 'react';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { Sidebar } from '../src/web/components/Sidebar';
import type { Route } from '../src/web/route';
import { COMMON_RULES, CONTRACT, parseHtml, select, violations } from './support/structure';

type P = Record<string, unknown>;
const mk = (id: string, status: string, state: string, extra: P = {}) =>
  ({ id, title: `題${id}`, status, state, workspaceId: 'w', createdAt: new Date().toISOString(), updatedAt: '', ...extra }) as never;
const render = (p: P = {}) => renderToStaticMarkup(createElement(Sidebar, { workspaces: [], tasks: [], limit: 6, ...p } as never));
const html = (route: Route, p: P = {}) => render({ route, ...p });
const MOCKS = 'docs/design/mockups';
const mockups = () =>
  readdirSync(MOCKS)
    .filter((f) => f.endsWith('.html'))
    .map((f) => ({ f, h: readFileSync(join(MOCKS, f), 'utf8') }))
    .filter((m) => m.h.includes('class="sidebar"'));

describe('1200 未満の 72px の印と [ の開閉（T2）', () => {
  const css = readFileSync('src/web/styles.css', 'utf8');
  test('1199 以下で左の欄が --rail-w（72px）の列になり、文字は .nl に入って隠れる', () => {
    expect(css).toMatch(/--rail-w:\s*72px/);
    expect(css).toMatch(/@media \(max-width: 1199px\)\s*\{\s*\.app:not\(\.side-open\)\s*\{[^}]*grid-template-columns:\s*var\(--rail-w\)/);
    const h = render({ tasks: [mk('a', 'active', 'working')], route: { page: 'dashboard' } });
    expect(select(parseHtml(h), '.sidebar .nav-item .nl').length).toBeGreaterThanOrEqual(3);
    expect(select(parseHtml(h), '.sidebar .new-task .nl').length).toBe(1);
  });
  test('72px 時は下を印だけにし、数字は title に入る', () => {
    expect(css).toMatch(/\.app:not\(\.side-open\) \.side-foot \.cap-l, [^{]*\{ display: none; \}/);
    expect(css).toMatch(/\.app:not\(\.side-open\) \.side-foot \.cap-today/);
    const h = render({ tasks: [mk('a', 'active', 'working', { metrics: { cost: { amount: 1.5, currency: 'USD' } }, createdAt: new Date().toISOString() })], running: 1, limit: 4 });
    expect(h).toContain('title="同時実行 1 / 4（作業中 1・入力待ち 0・要対応 0・競合 0） · 今日 $1.50"');
    expect(select(parseHtml(h), '.capacity .cap-l').length).toBe(1);
    expect(select(parseHtml(h), '.capacity .cap-today').length).toBe(1);
  });
  test('[ キーが sidebar の合図になる。入力中と修飾キー付きは無視', async () => {
    const { appKey } = await import('../src/web/appKeys');
    const e = (key: string, meta = false) => ({ key, metaKey: meta, ctrlKey: false, shiftKey: false });
    expect(appKey(e('['), false)).toBe('sidebar');
    expect(appKey(e('['), true)).toBeNull();
    expect(appKey(e('[', true), false)).toBeNull();
  });
  test('open のとき aside に data-open が付く', () => {
    expect(render({ open: true })).toContain('data-open="true"');
    expect(render({})).not.toContain('data-open="true"');
  });
  test('接続切れは左の欄の下（side-foot 内）に出す', () => {
    const h = render({ disconnected: true });
    expect(select(parseHtml(h), '.sidebar .side-foot .conn-line').length).toBe(1);
    expect(h).toContain('接続が切れました · 再接続中');
    expect(render({})).not.toContain('接続が切れました');
  });
});

describe('左の欄 240px の骨格', () => {
  test('左の欄の幅が 240px（--sidebar-w と .app の列）', () => {
    const css = readFileSync('src/web/styles.css', 'utf8');
    expect(css).toMatch(/--sidebar-w:\s*240px/);
    expect(css).toMatch(/\.app\s*\{[^}]*grid-template-columns:\s*var\(--sidebar-w\)/);
  });
  test('Workspace 一覧と New workspace が 0 件', () => {
    const h = render({ workspaces: [{ id: 'a', branch: 'feat-x', changedCount: 1 }] });
    expect(h).not.toContain('New workspace');
    expect(h).not.toContain('feat-x');
    expect(select(parseHtml(h), '.sidebar .ws-line').length).toBe(0);
  });
  test('Agent n/上限・今日の費用・Settings がある', () => {
    const tasks = [
      mk('a', 'active', 'working', { metrics: { cost: { amount: 1.5, currency: 'USD' } } }),
      mk('b', 'active', 'attention'),
      mk('c', 'completed', 'done', { metrics: { cost: { amount: 0.8, currency: 'USD' } } }),
    ];
    const h = render({ tasks, running: 2, limit: 6 });
    expect(select(parseHtml(h), '.sidebar .side-foot').length).toBe(1);
    expect(h).toMatch(/同時実行 <span class="num">2 \/ 6<\/span>/);
    expect(h).toContain('今日 $2.30');
    expect(select(parseHtml(h), '.capacity-bar > i.on').length).toBe(2);
    expect(select(parseHtml(h), '.capacity-bar > i').length).toBe(6);
    expect(h).toMatch(/href="\/settings\/general"[^>]*>.*?Settings/);
  });
  test('費用が 1 件も無ければ「今日」を出さない', () => {
    expect(render({ tasks: [mk('a', 'active', 'working')] })).not.toContain('今日');
  });
  test('New task は primary 1 つ、Tasks/Stats/Workspaces/Settings の行き先、現在の項目だけ aria-current', () => {
    const h = html({ page: 'stats' });
    const root = parseHtml(h);
    expect(select(root, '.sidebar .new-task.btn.primary').length).toBe(1);
    expect(h).toContain('New task');
    const nav = select(root, '.sidebar .nav-item').map((n) => [n.attrs.href, n.attrs['aria-current']]);
    expect(nav.filter((n) => n[1]).map((n) => n[0])).toEqual(['/stats']);
    expect(nav.map((n) => n[0])).toEqual(['/', '/stats', '/workspaces', '/settings/general']);
  });
  test('Settings の各区分で左の欄の Settings が現在地になり、押すとダイアログでなくページへ行く（T6）', () => {
    for (const section of ['general', 'agents', 'tasks', 'config-files', 'keys'] as const) {
      const nav = select(parseHtml(html({ page: 'settings', section })), '.sidebar .nav-item').filter((n) => n.attrs['aria-current']);
      expect(nav.map((n) => n.attrs.href), section).toEqual(['/settings/general']);
    }
    expect(readFileSync('src/web/components/Sidebar.tsx', 'utf8')).not.toContain('onSettings');
  });
  test('要対応・競合・入力待ち／作業中だけが出る。停止・完了・Discard 済みは出ず、0 件の見出しも出ない', () => {
    const h = render({
      tasks: [mk('a', 'active', 'working'), mk('b', 'completed', 'done'), mk('c', 'discarded', 'stopped'), mk('d', 'conflict', 'working'), mk('e', 'active', 'stopped')],
    });
    expect(h).toContain('題a');
    expect(h).toContain('題d');
    for (const x of ['題b', '題c', '題e']) expect(h).not.toContain(x);
    expect(h).toContain('href="/tasks/a"');
    expect(render({ tasks: [] })).not.toContain('side-group-title');
  });
  test('構造の約束: 実画面の左の欄', () => {
    expect(violations(render({ tasks: [mk('a', 'active', 'working')] }), CONTRACT['左の欄'])).toEqual([]);
  });
});

describe('構造の約束の表データ（見本 HTML に適用）', () => {
  test('見本 HTML が複数ある', () => {
    expect(mockups().length).toBeGreaterThanOrEqual(8);
  });
  test('全画面の項目が見本 HTML のすべてで通る', () => {
    for (const m of mockups()) expect(violations(m.h, COMMON_RULES), m.f).toEqual([]);
  });
  test('実画面の左の欄と見本の左の欄は、同じ class の骨格を持つ', () => {
    const skeleton = (h: string) =>
      ['.titlebar', '.repo-switch', '.new-task', '.nav-item', '.side-foot', '.capacity-bar', '.side-foot-row', '.side-group'].map((s) => select(parseHtml(h), `.sidebar ${s}`).length > 0);
    expect(skeleton(render({ tasks: [mk('a', 'active', 'working'), mk('b', 'active', 'attention')] }))).toEqual(skeleton(mockups().find((m) => m.f === 'home.html')!.h));
  });
});

describe('使わないもの（設計書 12 章）が 0 件', () => {
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
  const src = walk('src/web')
    .filter((f) => /\.(css|tsx?)$/.test(f))
    .map((f) => ({ f, t: readFileSync(f, 'utf8') }));
  const count = (re: RegExp) => src.flatMap(({ f, t }) => [...t.matchAll(re)].map((m) => `${f}: ${m[0]}`));
  test('グラデーション', () => expect(count(/gradient\(/g)).toEqual([]));
  test('アニメーション', () => expect(count(/@keyframes|\banimation(-name)?\s*:/g)).toEqual([]));
  test('素の select', () => expect(count(/<select[\s>]/g)).toEqual([]));
  test('window.confirm / alert', () => expect(count(/(?:window|globalThis)\.(?:confirm|alert)\(|(?<![\w.])alert\(/g)).toEqual([]));
  test('絵文字', () => expect(count(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2B55}\u{FE0F}]/gu)).toEqual([]));
  test('11px 未満の文字', () => {
    expect(count(/font-size:\s*(\d|10)(\.\d+)?px/g)).toEqual([]);
    expect(count(/--(?:font|text)-[\w-]+:\s*(\d|10)(\.\d+)?px/g)).toEqual([]);
  });
  test('見本 HTML の CSS・本文でも 0 件', () => {
    const css = readFileSync(join(MOCKS, 'src/workbench.css'), 'utf8');
    expect(css).not.toMatch(/gradient\(|@keyframes|\banimation\s*:/);
    for (const m of mockups()) expect(m.h, m.f).not.toMatch(/<select[\s>]|gradient\(/);
  });
});
