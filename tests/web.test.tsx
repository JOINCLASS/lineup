import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { createApi } from '../src/web/api';
import { Header } from '../src/web/components/Header';
import { Dashboard } from '../src/web/components/Dashboard';
import { agentHref, parseRoute } from '../src/web/route';
import { stripAnsi } from '../src/web/format';
import { readFileSync } from 'node:fs';
import { HomeView } from '../src/web/components/Home';
import { agentDisplayName } from '../src/shared/agentNames';

describe('幅・省略・読み込み中（T2）', () => {
  const long = '非常に長い題名'.repeat(10);
  const task = { id: 't1', title: long, status: 'active', state: 'working', agentKind: 'claude', kind: 'feature', workspaceId: 'w', createdAt: '', updatedAt: '' } as never;
  const css = readFileSync('src/web/styles.css', 'utf8');
  test('題名は最低 240px・末尾省略で、title に全文が入る', () => {
    const html = renderToStaticMarkup(createElement(HomeView, { tasks: [task], now: 0, agentLabel: (k: string) => k, composer: null }));
    expect(html).toContain('title="' + long + '"');
    expect(css).toMatch(/\.row, \.list-head \{ grid-template-columns: 20px minmax\(240px, 1fr\)/);
    expect(css).toMatch(/\.row \.title \.t \{[^}]*text-overflow: ellipsis/);
  });
  test('Agent 表示名は共通の対応表から検出前に出る', () => {
    expect(agentDisplayName('claude')).toBe('Claude Code');
    expect(agentDisplayName('codex')).toBe('Codex CLI');
    expect(agentDisplayName('zzz')).toBe('zzz');
    const html = renderToStaticMarkup(createElement(HomeView, { tasks: [task], now: 0, agentLabel: agentDisplayName, composer: null }));
    expect(html).toContain('<b>Claude Code</b>');
  });
  test('通信失敗は左の欄の下に出し、トーストにしない', () => {
    const src = readFileSync('src/web/main.tsx', 'utf8');
    expect(src).toContain('disconnected=');
    // 案内の帯は初回の取得が失敗したままのときだけ。取得できたら出さず、骨組みも止めない
    expect(src).toContain('!loaded && disconnected');
    expect(src).toContain('loading={!loaded && !disconnected}');
  });
  test('読み込み前後で入力欄・列見出しが同じ枠で、骨組みの行は本物と同じ寸法（位置差 4px 未満）', () => {
    const props = { now: 0, agentLabel: agentDisplayName, composer: createElement('div', { className: 'composer' }) };
    const loading = renderToStaticMarkup(createElement(HomeView, { ...props, tasks: [], loading: true }));
    const loaded = renderToStaticMarkup(createElement(HomeView, { ...props, tasks: [task] }));
    for (const h of [loading, loaded]) {
      expect(h).toContain('class="page-head"');
      expect(h).toContain('home-compose');
      expect(h).toContain('class="list-head"');
    }
    expect(loading).toContain('row sk');
    expect(loading).not.toContain('まだタスクがありません');
    expect(css).not.toMatch(/\.row\.sk\s*\{[^}]*\b(height|padding)\s*:/);
  });
});

const ws = { id: 'abc123', path: '/r', branch: 'feat/x', changedCount: 3, ahead: 1, behind: 0, isMain: false };
const agent = { id: 'ag1', workspaceId: 'abc123', kindId: 'claude', status: 'idle' as const, exitCode: null, startedAt: 1000, lastOutput: '\x1b[31mhello\x1b[0m\nworld' };
const kinds = [{ id: 'claude', label: 'Claude Code', command: 'claude', args: [], installed: true }];

describe('API クライアント', () => {
  test('作業場一覧とエージェント一覧を取得する', async () => {
    const calls: string[] = [];
    const fakeFetch = (async (url: string) => {
      calls.push(url);
      return new Response(JSON.stringify(url === '/api/workspaces' ? [ws] : [agent]), { status: 200 });
    }) as unknown as typeof fetch;
    const api = createApi(fakeFetch);
    expect(await api.workspaces()).toEqual([ws]);
    expect(await api.agents()).toEqual([agent]);
    expect(calls).toEqual(['/api/workspaces', '/api/agents']);
  });
  test('エラー応答は例外にする', async () => {
    const api = createApi((async () => new Response(JSON.stringify({ error: 'だめ' }), { status: 400 })) as unknown as typeof fetch);
    await expect(api.workspaces()).rejects.toThrow('だめ');
  });
});

describe('ヘッダー', () => {
  test('リポジトリ名とブランチが表示される', () => {
    const html = renderToStaticMarkup(createElement(Header, { repo: { name: 'my-repo', branch: 'main' } }));
    expect(html).toContain('my-repo');
    // ブランチ名は左の一覧と作業場バーに出すので、ヘッダーには出さない（監査 項番 3）
    expect(html).not.toContain('main');
  });
});

describe('ダッシュボードの格子', () => {
  const html = renderToStaticMarkup(createElement(Dashboard, { workspaces: [ws], agents: [agent], kinds, now: 66_000 }));
  test('セルに種別・状態・経過時間・最後の出力・変更数が出る', () => {
    expect(html).toContain('Claude Code');
    expect(html).toContain('入力待ち');
    expect(html).toContain('1分');
    expect(html).toContain('hello');
    expect(html).toContain('world');
    expect(html).not.toContain('\x1b');
    expect(html).toContain('変更 3');
  });
  test('セルのクリック先は作業場画面のエージェントタブ', () => {
    expect(agentHref(agent)).toBe('/workspaces/abc123?tab=agent&agent=ag1');
    expect(html).toContain('href="/workspaces/abc123?tab=agent&amp;agent=ag1"');
    expect(parseRoute('/workspaces/abc123', '?tab=agent&agent=ag1')).toEqual({ page: 'workspace', id: 'abc123', tab: 'agent', agent: 'ag1' });
  });
  test('stripAnsi', () => expect(stripAnsi('\x1b[1;32mok\x1b[0m')).toBe('ok'));
});

describe('ルーティング', () => {
  test('未知のパスはダッシュボードへ戻る', () => {
    expect(parseRoute('/nope/x', '')).toEqual({ page: 'dashboard' });
    expect(parseRoute('/', '')).toEqual({ page: 'dashboard' });
    expect(parseRoute('/compare', '?left=a&right=b')).toEqual({ page: 'dashboard' });
    expect(parseRoute('/runs/new', '')).toEqual({ page: 'dashboard' });
  });
  test('旧 URL（/runs・/runs/:id・/compare）は未定義のパスと同じ結果になる', () => {
    const undefinedPath = parseRoute('/nope', '');
    for (const p of ['/runs', '/runs/r1', '/runs/r1/compare', '/compare']) {
      expect(parseRoute(p, '?left=a&right=b')).toEqual(undefinedPath);
    }
  });
  test('route のパース結果に runs・compare が現れない', () => {
    for (const p of ['/runs', '/runs/r1', '/compare', '/workspaces', '/workspaces/a', '/']) {
      expect(JSON.stringify(parseRoute(p, ''))).not.toMatch(/runs?|compare/);
    }
  });
});
