import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { Dashboard } from '../src/web/components/Dashboard';
import { LoadErrorGuide } from '../src/web/components/ErrorBoundary';

describe('空・エラー状態の案内', () => {
  test('作業場が 0 件のダッシュボードに「作業場を作成」が出る', () => {
    const html = renderToStaticMarkup(createElement(Dashboard, { workspaces: [], agents: [], kinds: [], now: 0 }));
    expect(html).toContain('Workspace を作成');
  });
  test('取得失敗時に「再読み込み」とサーバー状態の確認方法が出る', () => {
    const html = renderToStaticMarkup(createElement(LoadErrorGuide, { message: 'fetch failed', onReload: () => {} }));
    expect(html).toContain('fetch failed');
    expect(html).toContain('再読み込み');
    expect(html).toContain('/api/repo');
    expect(html).toContain('npm run dev');
  });
});
