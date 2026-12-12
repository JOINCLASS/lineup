// 監査（.company/departments/dev/ai-workbench-review/ux-audit-2026-12-12.md）作業項目 2〜4 の完了の条件を表す画面テスト
//
// 画面とルートの対応（着手前に監査表を読んで決めた）:
//   項番 2 デザインの決まり・ボタン4種 … 全ルート共通（styles.css）。承認ダイアログ（/・/workspaces/:id）、競合ダイアログ（/workspaces/:id）
//   項番 3 上のタブ廃止・左の一覧       … 全ルートの .layout（Sidebar・Header・main.tsx）
//   項番 4 作業場バー                   … /workspaces/:id の .ws-bar（WorkspaceBar）
// 監査の記載との照合:
//   余白 4/8/12/16/24/32 のみ・文字 12/13/14/16/20・太さ 400/600・色の役割表・ボタン4種・
//   :disabled 透明度 .4 と not-allowed・:focus-visible 2px #7cb7ff＋外側 2px … 「項番 2」の各テスト
//   固定3項目・aria-current・状態の点＋文字・ブランチ名は左の一覧と作業場バーの2か所 … 「項番 3」
//   末尾2段・nowrap・「…」に削除・エラーを出さない … 「項番 4」
//   「使わないもの」（全ボタン同色・1字折り返し・生の英語エラー・ID 表示・クリックする span/div）… 「使わないもの」
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { Header } from '../src/web/components/Header';
import { Sidebar } from '../src/web/components/Sidebar';
import { ConfigTrustView } from '../src/web/components/ConfigTrustDialog';
import { ConflictDialog } from '../src/web/components/ConflictDialog';
import { CreateWorkspaceView } from '../src/web/components/CreateWorkspaceDialog';
import { WorkspaceBar, go } from '../src/web/components/WorkspaceBar';
import { pathTail } from '../src/web/format';
import type { AgentSession, Workspace } from '../src/web/types';

const css = readFileSync('src/web/styles.css', 'utf8');
const mainSrc = readFileSync('src/web/main.tsx', 'utf8');
const ws = (o: Partial<Workspace> = {}): Workspace => ({ id: 'w1', path: '/r/w1', branch: 'feat', changedCount: 2, ahead: 1, behind: 3, isMain: false, ...o });
const agent = (o: Partial<AgentSession> = {}): AgentSession => ({ id: 'a1', workspaceId: 'w1', kindId: 'claude', status: 'running', exitCode: null, startedAt: 0, lastOutput: '', ...o });
const count = (s: string, sub: string) => s.split(sub).length - 1;
/** セレクタが s の規則本体を返す（無ければ空） */
const rule = (selector: string) => {
  const m = css.match(new RegExp(`(?:^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
  return m?.[1] ?? '';
};

describe('項番 2: デザインの決まりとボタン4種', () => {
  test(':root に余白6段・文字5段・色の役割が入る', () => {
    const root = css.match(/:root\s*\{([^}]*)\}/)![1];
    for (const n of [1, 2, 3, 4, 5, 6]) expect(root).toContain(`--space-${n}:`);
    for (const c of ['#1e1f22', '#25262a', '#2b2d30', '#32343a', '#393b40', '#d8dade', '#a0a4ad', '#3574f0', '#c94f4f', '#7cb7ff']) expect(root).toContain(c);
    for (const px of [12, 13, 14, 16, 20]) expect(root).toContain(`${px}px`);
  });
  test('余白は 2/6/10/14/20px を使わず、太さは 400 と 600 だけ', () => {
    const spacing = css.match(/(?:padding|margin|gap)[a-z-]*:[^;}]*/g) ?? [];
    expect(spacing.filter((d) => /(?<![\d.])(2|6|10|14|20)px/.test(d))).toEqual([]);
    const weights = [...css.matchAll(/font-weight:\s*([^;}]+)/g)].map((m) => m[1].trim());
    expect(weights.filter((w) => !/^(400|600|var\(--weight-(normal|strong)\))$/.test(w))).toEqual([]);
    expect(css).not.toMatch(/font-size:\s*(?!var\()(?!(12|13|14|16|20)px)\d+px/);
  });
  test('button の既定は従で、主・危険・枠なしと :disabled・:focus-visible を全体に定義する', () => {
    const base = rule('button');
    expect(base).toContain('#2b2d30');
    expect(base).not.toContain('#3574f0');
    expect(rule('button.primary')).toMatch(/#3574f0|--primary/);
    expect(rule('button.primary')).toContain('600');
    expect(rule('button.danger')).toMatch(/#c94f4f|--danger/);
    expect(rule('button.ghost')).toMatch(/background:\s*transparent/);
    expect(rule('button:disabled')).toMatch(/opacity:\s*\.4/);
    expect(rule('button:disabled')).toContain('not-allowed');
    expect(css).toMatch(/:focus-visible\s*\{[^}]*2px solid #7cb7ff[^}]*outline-offset:\s*2px/);
  });
  test('.danger は領域ごとの上書きでなく全体の 1 定義', () => {
    expect(css).not.toMatch(/\.(ws-bar|agent-tabs)\s+\.danger/);
  });
  test('承認は主・拒否は従（危険色にしない）', () => {
    const html = renderToStaticMarkup(createElement(ConfigTrustView, { status: { required: true, approved: false, hash: 'h', content: null, agents: [], setupCommands: 'npm i' }, onApprove() {}, onReject() {} }));
    const approve = html.match(/<button[^>]*>承認<\/button>/)![0];
    const reject = html.match(/<button[^>]*>拒否<\/button>/)![0];
    expect(approve).toContain('primary');
    expect(reject).not.toContain('primary');
    expect(reject).not.toContain('danger');
    expect(count(html, 'primary')).toBe(1);
  });
  test('上書きは危険・採るは従で色が違い、主ボタンは多くて 1 つ', () => {
    const tab = { path: 'a.ts', content: 'x', conflict: { content: 'y' } } as never;
    const html = renderToStaticMarkup(createElement(ConflictDialog, { tab, Editor: () => null, onTakeDisk() {}, onOverwrite() {} }));
    const over = html.match(/<button[^>]*>自分の変更で上書き<\/button>/)![0];
    const take = html.match(/<button[^>]*>ディスクを採る<\/button>/)![0];
    expect(over).toContain('danger');
    expect(take).not.toContain('danger');
    expect(count(html, 'primary')).toBeLessThanOrEqual(1);
  });
  test('無効のボタンは disabled 属性が付き、作成は主ボタン', () => {
    const html = renderToStaticMarkup(createElement(CreateWorkspaceView, { branches: ['main'], form: { branch: '', baseBranch: 'main', setupCommands: '' }, onChange() {}, onSubmit() {} }));
    const create = html.match(/<button[^>]*>作成<\/button>/)![0];
    expect(create).toContain('disabled');
    expect(create).toContain('primary');
  });
});

describe('項番 3: 上のタブを廃止し、左の欄に固定 3 項目と作業場の一覧', () => {
  test('Tabs.tsx は無く、main.tsx は上のタブを描かない', () => {
    expect(existsSync('src/web/components/Tabs.tsx')).toBe(false);
    expect(mainSrc).not.toMatch(/components\/Tabs'|<Tabs\b/);
    expect(css).not.toMatch(/\.tabs\s*\{/);
  });
  test('.layout は 2 行（ヘッダー・本体）で、横にはみ出さない', () => {
    expect(rule('.layout')).toMatch(/grid-template:\s*auto 1fr\s*\//);
    expect(rule('.sidebar')).toMatch(/overflow-x:\s*hidden/);
  });
  test('固定の 3 項目が作業場の一覧より前に並ぶ', () => {
    const html = renderToStaticMarkup(createElement(Sidebar, { workspaces: [ws()], route: { page: 'dashboard' } }));
    const i = ['ダッシュボード', '並列で試す', '比較', 'feat'].map((t) => html.indexOf(t));
    expect(i.every((n) => n >= 0)).toBe(true);
    expect([...i].sort((a, b) => a - b)).toEqual(i);
    expect(html).toContain('href="/runs/new"');
    expect(html).toContain('href="/compare"');
  });
  test('現在地に aria-current="page" が付き、他には付かない', () => {
    const two = [ws(), ws({ id: 'w2', branch: 'other' })];
    const here = renderToStaticMarkup(createElement(Sidebar, { workspaces: two, route: { page: 'workspace', id: 'w2' } }));
    expect(count(here, 'aria-current="page"')).toBe(1);
    expect(here).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/workspaces\/w2"|<a[^>]*href="\/workspaces\/w2"[^>]*aria-current="page"/);
    const cmp = renderToStaticMarkup(createElement(Sidebar, { workspaces: two, route: { page: 'compare' } }));
    expect(cmp).toMatch(/<a[^>]*aria-current="page"[^>]*>[^<]*比較|<a[^>]*href="\/compare"[^>]*aria-current="page"|<a[^>]*aria-current="page"[^>]*href="\/compare"/);
    expect(css).toMatch(/\.sidebar [^{]*\[aria-current="page"\]\s*\{[^}]*background/);
  });
  test('状態の点（色＋文字）と入力待ちの数が出る', () => {
    const agents = [agent({ id: 'a1', status: 'running' }), agent({ id: 'a2', status: 'idle' }), agent({ id: 'a3', status: 'idle' })];
    const html = renderToStaticMarkup(createElement(Sidebar, { workspaces: [ws(), ws({ id: 'w2', branch: 'quiet' })], agents, route: { page: 'dashboard' } }));
    expect(html).toContain('title="入力待ち"');
    expect(html).toContain('state-dot idle');
    expect(html).toMatch(/class="[^"]*badge[^"]*"[^>]*>2</);
    const quiet = html.slice(html.indexOf('quiet'));
    expect(quiet).not.toContain('state-dot');
  });
  test('ヘッダーはリポジトリ名だけで、ブランチ名を出さない', () => {
    const html = renderToStaticMarkup(createElement(Header, { repo: { name: 'my-repo', branch: 'main' } }));
    expect(html).toContain('my-repo');
    expect(html).not.toContain('main');
    expect(html).not.toContain('⎇');
  });
  test('ブランチ名が出るのはサイドバーと作業場バーの 2 か所だけ', () => {
    const w = ws({ branch: 'uniq-branch' });
    const head = renderToStaticMarkup(createElement(Header, { repo: { name: 'r', branch: 'uniq-branch' } }));
    const side = renderToStaticMarkup(createElement(Sidebar, { workspaces: [w], route: { page: 'workspace', id: 'w1' } }));
    const bar = renderToStaticMarkup(createElement(WorkspaceBar, { workspace: w, onSearch() {}, onSettings() {}, onHelp() {}, onDelete() {} }));
    expect(count(head + side + bar, 'uniq-branch')).toBe(2);
  });
});

describe('項番 4: 作業場バーの作り直し', () => {
  const bar = (o: Record<string, unknown> = {}) =>
    renderToStaticMarkup(
      createElement(WorkspaceBar, { workspace: ws({ path: '/Users/someone/very/long/path/to/repo/work/feat-x' }), onSearch() {}, onSettings() {}, onHelp() {}, onDelete() {}, ...o } as never),
    );
  test('パスは末尾 2 段だけ表示し、全体は title に入る', () => {
    expect(pathTail('/Users/someone/very/long/work/feat-x')).toBe('work/feat-x');
    expect(pathTail('/a')).toBe('a');
    const html = bar();
    expect(html).toContain('work/feat-x');
    expect(html).toContain('title="/Users/someone/very/long/path/to/repo/work/feat-x"');
    expect(html).not.toMatch(/>\/Users\/someone/);
    expect(html).toContain('パスをコピー');
  });
  test('比較はボタン、削除は「…」メニューの中（閉じていると見えない）', () => {
    const html = bar();
    expect(html).toMatch(/<button[^>]*>比較<\/button>/);
    expect(html).not.toContain('削除');
    expect(html).toContain('aria-label="その他"');
    const open = bar({ initialMenuOpen: true });
    expect(open).toMatch(/<button[^>]*class="[^"]*danger[^"]*"[^>]*>削除<\/button>|<button[^>]*danger[^>]*>削除<\/button>/);
  });
  test('比較への移動は未保存の変更があれば確認し、断ると移動しない', () => {
    const calls: string[] = [];
    const w = globalThis as unknown as Record<string, unknown>;
    const prev = { window: w.window, history: w.history, dispatchEvent: w.dispatchEvent, PopStateEvent: w.PopStateEvent };
    w.window = { __wbHasUnsaved: () => true };
    w.history = { pushState: (_a: unknown, _b: unknown, u: string) => calls.push(u) };
    w.dispatchEvent = () => true;
    w.PopStateEvent = class {};
    try {
      go('/compare?left=w1', () => false);
      expect(calls).toEqual([]);
      go('/compare?left=w1', () => true);
      expect(calls).toEqual(['/compare?left=w1']);
    } finally {
      Object.assign(w, prev);
    }
  });
  test('バーにエラーを出す口が無い', () => {
    expect(bar({ error: '長い英文のエラー' })).not.toContain('長い英文のエラー');
    expect(bar()).not.toContain('class="error"');
  });
  test('ボタンは 1 字ずつ折り返さず、バーは 1 行で高さが固定', () => {
    expect(rule('.ws-bar')).toMatch(/flex-wrap:\s*nowrap/);
    expect(rule('.ws-bar')).toMatch(/(?<![-a-z])height:\s*\d+px/);
    expect(rule('.ws-path')).toContain('text-overflow: ellipsis');
    expect(rule('button')).toContain('white-space: nowrap');
  });
  test('WorkspaceView は WorkspaceBar を使い、エラーはバーに流さない', () => {
    const src = readFileSync('src/web/components/WorkspaceView.tsx', 'utf8');
    expect(src).toContain('<WorkspaceBar');
    expect(src).not.toMatch(/className="error">\{error\}/);
  });
});

describe('用語（今回触った画面）', () => {
  test('用語表の英語（commit/merge/run/ff/merge-base 等）が単独で出ない', () => {
    const w = ws();
    const html =
      renderToStaticMarkup(createElement(Sidebar, { workspaces: [w], route: { page: 'dashboard' } })) +
      renderToStaticMarkup(createElement(WorkspaceBar, { workspace: w, initialMenuOpen: true, onSearch() {}, onSettings() {}, onHelp() {}, onDelete() {} })) +
      renderToStaticMarkup(createElement(Header, { repo: { name: 'r', branch: 'b' } }));
    const text = html.replace(/<[^>]*>/g, ' ');
    expect(text).not.toMatch(/\b(commit|merge|run|push|stage|fast-forward|merge-base)\b/i);
  });
});

describe('使わないもの', () => {
  test('1 字折り返し・同色の全ボタン・ID 直出し・クリックする span/div を増やさない', () => {
    expect(css).not.toMatch(/word-break:\s*break-all/);
    const side = renderToStaticMarkup(createElement(Sidebar, { workspaces: [ws({ id: 'abc123def456' })], route: { page: 'dashboard' } }));
    expect(side).not.toMatch(/>abc123def456</);
    const w = readFileSync('src/web/components/WorkspaceBar.tsx', 'utf8');
    expect(w).not.toMatch(/<(span|div)[^>]*onClick/);
  });
});
