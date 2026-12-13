import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { Sidebar } from '../src/web/components/Sidebar';
import type { Route } from '../src/web/route';

const html = (route: Route) => renderToStaticMarkup(createElement(Sidebar, { workspaces: [], route }));
const links = (h: string) => [...h.matchAll(/<(a|button) ([^>]*)>(.*?)<\/\1>/g)]
  .filter((m) => /href="\/[a-z]*"/.test(m[2]) || m[2].includes('data-nav="settings"'))
  .map((m) => ({ tag: m[0], href: /href="([^"]*)"/.exec(m[2])?.[1] ?? 'settings', inner: m[3] }));

describe('サイドバーの行き先', () => {
  test('「ダッシュボード」の文字がない', () => {
    expect(html({ page: 'dashboard' })).not.toContain('ダッシュボード');
  });
  test('4つの行き先それぞれにアイコンがある', () => {
    const l = links(html({ page: 'dashboard' }));
    expect(l.map((x) => x.href)).toEqual(['/', '/stats', '/workspaces', 'settings']);
    for (const x of l) expect(x.inner).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html({ page: 'dashboard' })).toContain('Workspaces');
  });
  test('現在の画面の項目だけ aria-current が付く', () => {
    const l = links(html({ page: 'stats' }));
    expect(l.filter((x) => x.tag.includes('aria-current="page"')).map((x) => x.href)).toEqual(['/stats']);
    const d = links(html({ page: 'dashboard' }));
    expect(d.filter((x) => x.tag.includes('aria-current')).map((x) => x.href)).toEqual(['/']);
  });
});

describe('サイドバーのタスク欄', () => {
  const mk = (id: string, status: string, state: string) => ({ id, title: `題${id}`, status, state, workspaceId: 'w', updatedAt: '' }) as never;
  test('生きているタスクだけが出る（完了・Discard 済みは出ない）', () => {
    const h = renderToStaticMarkup(createElement(Sidebar, { workspaces: [], tasks: [mk('a', 'active', 'working'), mk('b', 'completed', 'done'), mk('c', 'aborted', 'done')] } as never));
    expect(h).toContain('題a');
    expect(h).not.toContain('題b');
    expect(h).not.toContain('題c');
    expect(h).toContain('href="/tasks/a"');
  });
});
