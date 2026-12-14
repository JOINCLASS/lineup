import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { Dashboard } from '../src/web/components/Dashboard';
import { StatsView } from '../src/web/components/StatsView';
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

describe('Stats の空状態（T7）', () => {
  test('0 件のとき $0.00・列見出し・絞り込みが出ない', () => {
    const html = renderToStaticMarkup(createElement(StatsView, { rows: [], kinds: ['不具合修正'], kind: '', onKind: () => {}, recommends: [] }));
    expect(html).toContain('実績がありません');
    expect(html).not.toContain('$0.00');
    expect(html).not.toContain('<th');
    expect(html).not.toContain('class="segmented"');
    expect(html).not.toContain('class="metric"');
    expect(html).not.toContain('class="chip"');
  });
});
