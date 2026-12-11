import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { Dashboard } from '../src/web/components/Dashboard';
import { LoadErrorGuide } from '../src/web/components/ErrorBoundary';
import { RunList } from '../src/web/components/Runs';
import { ComparePage } from '../src/web/components/ComparePage';

describe('空・エラー状態の案内', () => {
  test('作業場が 0 件のダッシュボードに「作業場を作成」が出る', () => {
    const html = renderToStaticMarkup(createElement(Dashboard, { workspaces: [], agents: [], kinds: [], now: 0 }));
    expect(html).toContain('作業場を作成');
  });
  test('取得失敗時に「再読み込み」とサーバー状態の確認方法が出る', () => {
    const html = renderToStaticMarkup(createElement(LoadErrorGuide, { message: 'fetch failed', onReload: () => {} }));
    expect(html).toContain('fetch failed');
    expect(html).toContain('再読み込み');
    expect(html).toContain('/api/repo');
    expect(html).toContain('npm run dev');
  });
  test('/runs の空状態に次の行動の案内が出る', () => {
    const html = renderToStaticMarkup(createElement(RunList, { runs: [] }));
    expect(html).toContain('run group はまだありません');
    expect(html).toContain('href="/runs/new"');
    expect(html).toContain('次の行動');
  });
  test('/compare の空状態に次の行動の案内が出る', () => {
    const html = renderToStaticMarkup(
      createElement(ComparePage, { workspaces: [], onSelectWorkspaces: () => {}, onSelectFile: () => {}, Editor: () => null }),
    );
    expect(html).toContain('作業場を作成');
    expect(html).toContain('href="/"');
  });
});
