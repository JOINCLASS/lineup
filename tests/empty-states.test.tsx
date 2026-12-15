import { createElement } from 'react';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { Dashboard } from '../src/web/components/Dashboard';
import { StatsView } from '../src/web/components/StatsView';
import { LoadErrorGuide } from '../src/web/components/ErrorBoundary';
import { HomeView } from '../src/web/components/Home';
import { FirstRun, firstRunAgents } from '../src/web/components/FirstRun';
import { CopyCommand } from '../src/web/components/CopyCommand';
import { ApprovalBanner } from '../src/web/components/ApprovalBanner';
import { copyText } from '../src/web/clipboard';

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

// ---- T7: 空・初回の画面 / 承認待ちの帯 / コピー部品 / コントラスト / S1〜S4 ----
const css = readFileSync('src/web/styles.css', 'utf8');
const rootVars = (): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const m of css.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})\b/g)) out[m[1]] = m[2];
  return out;
};
const lum = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => { const x = lum(a); const y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

const emptyHome = (o: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(HomeView, { tasks: [], now: 0, agentLabel: (k: string) => k, composer: createElement('div', { className: 'composer' }), ...o }));
const det = (id: string) => ({ id, label: id, command: id, status: 'not-installed', statusLabel: '未導入', installCommand: `npm i -g ${id}` }) as never;

describe('T7: 空の画面と初回の画面（FR-10）', () => {
  test('タスク 0 件のホームに列見出し・チップ・下の帯が無い', () => {
    const h = emptyHome();
    expect(h).not.toContain('list-head');
    expect(h).not.toContain('class="chip"');
    expect(h).not.toContain('list-foot');
    expect(h).not.toContain('role="radiogroup"');
    expect(h).toContain('まだタスクがありません');
  });
  test('初回（Agent 0）のホームにも列見出し・チップ・下の帯が無い', () => {
    const h = emptyHome({ composer: null, firstRun: createElement(FirstRun, { agents: [det('claude')], onRescan() {} }) });
    expect(h).toContain('class="first-run"');
    expect(h).not.toContain('list-head');
    expect(h).not.toContain('class="chip"');
    expect(h).not.toContain('list-foot');
  });
  test('初回の Agent は設計どおり 3 つ（Claude Code・Codex CLI・Gemini CLI）', () => {
    const all = ['aider', 'gemini', 'ollama', 'codex', 'claude'].map(det);
    expect(firstRunAgents(all).map((a: { id: string }) => a.id)).toEqual(['claude', 'codex', 'gemini']);
    const h = renderToStaticMarkup(createElement(FirstRun, { agents: all, onRescan() {} }));
    expect((h.match(/class="setup-row"/g) ?? []).length).toBe(3);
  });
});

describe('T7: ログインコマンドのコピー部品（FR-10）', () => {
  test('copyText はクリップボードに書く', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    expect(await copyText('claude login', { writeText })).toBe(true);
    expect(writeText).toHaveBeenCalledWith('claude login');
    expect(await copyText('x', undefined)).toBe(false);
  });
  test('CopyCommand は IconButton（ghost icon-btn）でコピーできる', () => {
    const h = renderToStaticMarkup(createElement(CopyCommand, { command: 'npm i -g @openai/codex' }));
    expect(h).toContain('npm i -g @openai/codex');
    expect(h).toMatch(/<button[^>]*class="ghost icon-btn[^"]*"/);
    expect(h).toContain('aria-label="コマンドをコピー"');
  });
  test('押すとコマンドが onCopy に渡る', () => {
    const onCopy = vi.fn();
    const tree = CopyCommand({ command: 'codex login', onCopy }) as ReactElement<{ children: ReactElement<{ onClick?: () => void }>[] }>;
    const btn = (tree.props.children as ReactElement<{ onClick?: () => void }>[]).find((c) => c && typeof c.props?.onClick === 'function')!;
    btn.props.onClick!();
    expect(onCopy).toHaveBeenCalledWith('codex login');
  });
});

describe('T7: 承認待ちの帯は単一コンポーネント（FR-5）', () => {
  test('1 行・primary sm「内容を見て承認」で、ホームも同じ markup', () => {
    const h = renderToStaticMarkup(createElement(ApprovalBanner, { onReview() {} }));
    expect(h).toContain('workbench.config.json');
    expect(h).toContain('btn primary sm');
    expect(h).not.toContain('sub-line');
    expect(emptyHome({ pendingApproval: true, onReviewApproval() {} })).toContain(h);
  });
  test('帯は page-head の直後（order）に置き、高さ 40px', () => {
    expect(css).toMatch(/\.main > \.page-head \{[^}]*order: -1/);
    expect(css).toMatch(/\.band\.approval \{[^}]*min-height: 40px/);
  });
});

describe('T7: 色のコントラスト（FR-11）', () => {
  const v = rootVars();
  test('本文 4.5:1 以上', () => {
    for (const fg of ['--text-primary', '--text-secondary', '--text-tertiary', '--accent-text', '--danger-text'])
      for (const bg of ['--bg-canvas', '--bg-elevated', '--bg-active']) expect(ratio(v[fg], v[bg]), `${fg}/${bg}`).toBeGreaterThanOrEqual(4.5);
    expect(ratio(v['--on-accent'], v['--accent'])).toBeGreaterThanOrEqual(4.5);
  });
  test('無効の文字は UI 3:1 以上、無効の Merge は opacity で薄めない', () => {
    expect(ratio(v['--text-disabled'], v['--bg-active'])).toBeGreaterThanOrEqual(3);
    expect(ratio(v['--text-disabled'], v['--bg-canvas'])).toBeGreaterThanOrEqual(3);
    expect(css).not.toMatch(/button:disabled \{[^}]*opacity/);
  });
});

describe('T7: S1〜S4（review-r2.md の寸法）', () => {
  test('N9 行の題名とナビは 13px', () => {
    expect(css).toMatch(/\.row \.title \.t \{[^}]*font-size: var\(--text-base\)/);
    expect(css).toMatch(/\.nav-item \{[^}]*font-size: var\(--text-base\)/);
  });
  test('N16 印だけの左の欄で「競合」の札を出さない', () => {
    expect(css).toMatch(/\.app:not\(\.side-open\) \.side-task \.side-tag \{ display: none/);
  });
  test('N17 下の帯の J と K は別の箱', () => {
    const t = { id: 'a', title: 't', prompt: 'p', kind: 'k', agentKind: 'claude', model: 'm', baseBranch: 'main', workspaceId: 'w', status: 'active', createdAt: '', updatedAt: '', state: 'working' };
    expect(emptyHome({ tasks: [t] })).toMatch(/<kbd class="kbd">J<\/kbd><kbd class="kbd">K<\/kbd>/);
  });
  test('N21 承認ダイアログの初めのフォーカスはキャンセル', () => {
    expect(readFileSync('src/web/components/ConfigTrustDialog.tsx', 'utf8')).toMatch(/data-initial-focus[^>]*>キャンセル/);
    expect(readFileSync('src/web/components/Modal.tsx', 'utf8')).toContain('[data-initial-focus]');
  });
});
