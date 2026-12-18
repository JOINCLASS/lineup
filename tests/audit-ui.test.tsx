// 監査（UI/UX 監査 2026-12-12）作業項目 2〜4 の完了の条件を表す画面テスト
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
import { WorkspaceBar } from '../src/web/components/WorkspaceBar';
import { pathTail } from '../src/web/format';
import type { AgentSession, Workspace } from '../src/web/types';

const css = readFileSync('src/web/styles.css', 'utf8');
const mainSrc = readFileSync('src/web/main.tsx', 'utf8');
const ws = (o: Partial<Workspace> = {}): Workspace => ({ id: 'w1', path: '/r/w1', branch: 'feat', changedCount: 2, ahead: 1, behind: 3, isMain: false, ...o });
const agent = (o: Partial<AgentSession> = {}): AgentSession => ({ id: 'a1', workspaceId: 'w1', kindId: 'claude', status: 'running', exitCode: null, startedAt: 0, lastOutput: '', ...o });
const count = (s: string, sub: string) => s.split(sub).length - 1;
/** セレクタが s の規則本体を返す（無ければ空） */
const rule = (selector: string) => {
  const ms = [...css.matchAll(new RegExp(`(?:^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`, 'g'))];
  return ms.map((m) => m[1]).join(' ');
};
/** workbench.css（見本の土台）より後ろ＝旧画面用の CSS だけ。旧監査の数値の決まりはここに掛ける */
const legacyCss = css.split('/* ---- 以下は')[1] ?? css;
const allRoots = [...css.matchAll(/:root\s*\{([^}]*)\}/g)].map((m) => m[1]).join('\n');

describe('項番 2: デザインの決まりとボタン4種', () => {
  test(':root に余白6段・文字5段・色の役割が入る', () => {
    const root = allRoots;
    for (const n of [1, 2, 3, 4, 5, 6]) expect(root).toContain(`--space-${n}:`);
    for (const c of ['#1e1f22', '#d8dade', '#a0a4ad', '#7cb7ff']) expect(root).toContain(c);
    for (const px of [12, 13, 14, 16, 20]) expect(root).toContain(`${px}px`);
  });
  test('余白は 2/6/10/14/20px を使わず、太さは 400 と 600 だけ', () => {
    const spacing = legacyCss.match(/(?:padding|margin|gap)[a-z-]*:[^;}]*/g) ?? [];
    expect(spacing.filter((d) => /(?<![\d.])(2|6|10|14|20)px/.test(d))).toEqual([]);
    const weights = [...legacyCss.matchAll(/font-weight:\s*([^;}]+)/g)].map((m) => m[1].trim());
    expect(weights.filter((w) => !/^(400|600|var\(--weight-(normal|strong)\))$/.test(w))).toEqual([]);
    expect(legacyCss).not.toMatch(/font-size:\s*(?!var\()(?!(12|13|14|16|20)px)\d+px/);
  });
  test('button の既定は従で、主・危険・枠なしと :disabled・:focus-visible を全体に定義する', () => {
    const base = rule('button');
    // r4-#1: 全体の button は見た目を持たない。見た目は .btn（主・危険・枠なし）に持たせる
    expect(base).not.toMatch(/#2b2d30|#3574f0/);
    expect(base).toContain('background: none');
    expect(rule('.btn.primary')).toContain('--accent');
    expect(rule('.btn.danger')).toMatch(/--danger/);
    expect(rule('.btn.ghost')).toMatch(/background:\s*transparent/);
    // review-r2 の色の指摘: opacity .4 だと無効の Merge が 1.34:1 で読めない。色（--text-disabled）で示す
    expect(rule('button:disabled')).toContain('var(--text-disabled)');
    expect(rule('button:disabled')).not.toMatch(/opacity/);
    expect(rule('button:disabled')).toContain('not-allowed');
    expect(css).toMatch(/:focus-visible\s*\{[^}]*2px solid var\(--focus-ring\)[^}]*outline-offset:\s*2px/);
  });
  test('.danger は領域ごとの上書きでなく全体の 1 定義', () => {
    expect(css).not.toMatch(/\.(ws-bar|agent-tabs)\s+\.danger/);
  });
  test('承認は主・拒否は従（危険色にしない）', () => {
    const html = renderToStaticMarkup(createElement(ConfigTrustView, { status: { required: true, approved: false, hash: 'h', content: null, agents: [], setupCommands: 'npm i' }, onApprove() {}, onReject() {} }));
    const approve = html.match(/<button[^>]*>(?:<svg.*?<\/svg>)?承認する<\/button>/)![0];
    const reject = html.match(/<button[^>]*>キャンセル<span class="kbd">Esc<\/span><\/button>/)![0];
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
  test('.layout は上の帯の無い 1 行（左 240px の欄と本体）で、横にはみ出さない', () => {
    expect(rule('.layout')).toMatch(/grid-template:\s*1fr\s*\/\s*var\(--sidebar-w\)/);
    expect(rule('.sidebar')).toMatch(/overflow-x:\s*hidden/);
  });
  test('固定の項目が作業場の一覧より前に並び、「並列で試す」「比較」は無い', () => {
    const html = renderToStaticMarkup(createElement(Sidebar, { workspaces: [ws()], route: { page: 'dashboard' } }));
    const i = ['New task', 'Tasks', 'Stats', 'Workspaces', 'Settings'].map((t) => html.indexOf(t));
    expect(i.every((n) => n >= 0)).toBe(true);
    expect([...i].sort((a, b) => a - b)).toEqual(i);
    expect(html).not.toContain('feat');
    expect(html).not.toContain('並列で試す');
    expect(html).not.toContain('比較');
  });
  test('現在地に aria-current="page" が付き、他には付かない', () => {
    const here = renderToStaticMarkup(createElement(Sidebar, { workspaces: [ws()], route: { page: 'workspaces' } }));
    expect(count(here, 'aria-current="page"')).toBe(1);
    expect(here).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/workspaces"|<a[^>]*href="\/workspaces"[^>]*aria-current="page"/);
    expect(css).toMatch(/\.nav-item\[aria-current="page"\]\s*\{[^}]*background/);
  });
  test('作業中のタスクには状態の印（色＋形）と文字（title）が出る', () => {
    const task = { id: 't1', title: '直す', status: 'active', state: 'attention', workspaceId: 'w1', createdAt: '', updatedAt: '' } as never;
    const html = renderToStaticMarkup(createElement(Sidebar, { tasks: [task], route: { page: 'dashboard' } }));
    expect(html).toContain('s-attention');
    expect(html).toContain('title="直す"');
  });
  test('ヘッダーはリポジトリ名だけで、ブランチ名を出さない', () => {
    const html = renderToStaticMarkup(createElement(Header, { repo: { name: 'my-repo', branch: 'main' } }));
    expect(html).toContain('my-repo');
    expect(html).not.toContain('main');
    expect(html).not.toContain('⎇');
  });
  test('ブランチ名が出るのは作業場バーだけ（左の欄は Workspace の一覧を持たない）', () => {
    const w = ws({ branch: 'uniq-branch' });
    const head = renderToStaticMarkup(createElement(Header, { repo: { name: 'r', branch: 'uniq-branch' } }));
    const side = renderToStaticMarkup(createElement(Sidebar, { workspaces: [w], route: { page: 'workspace', id: 'w1' } }));
    const bar = renderToStaticMarkup(createElement(WorkspaceBar, { workspace: w, onSearch() {}, onSettings() {}, onHelp() {}, onDelete() {} }));
    expect(count(head + side + bar, 'uniq-branch')).toBe(1);
  });
});

describe('項番 4: 作業場バーの作り直し', () => {
  const bar = (o: Record<string, unknown> = {}) =>
    renderToStaticMarkup(
      createElement(WorkspaceBar, { workspace: ws({ path: '/Users/someone/very/long/path/to/repo/work/feat-x' }), onSearch() {}, onSettings() {}, onHelp() {}, onDelete() {}, ...o } as never),
    );
  test('パスは画面に出さず、ブランチの札の title に全体が入る（パスのコピーは札と「…」メニュー）', () => {
    expect(pathTail('/Users/someone/very/long/work/feat-x')).toBe('work/feat-x');
    expect(pathTail('/a')).toBe('a');
    const html = bar({ task: { id: 't1', title: '題名' } });
    expect(html).toMatch(/class="branch-tag"[^>]*title="\/Users\/someone\/very\/long\/path\/to\/repo\/work\/feat-x/);
    expect(html).not.toMatch(/>\/Users\/someone/);
    expect(html).toContain('パスをコピー');
  });
  test('削除は「…」メニューの中（閉じていると見えない）で、比較ボタンは無い', () => {
    const html = bar();
    expect(html).not.toContain('比較');
    expect(html).toMatch(/<div class="menu-pop" role="menu"[^>]*hidden=""/);
    expect(html).toContain('aria-label="その他"');
    const open = bar({ initialMenuOpen: true });
    expect(open).not.toMatch(/<div class="menu-pop"[^>]*hidden/);
    expect(open).toMatch(/<button[^>]*class="[^"]*danger[^"]*"[^>]*>(?:<svg[\s\S]*?<\/svg>)?Workspace を削除<\/button>/);
  });
  test('バーにエラーを出す口が無い', () => {
    expect(bar({ error: '長い英文のエラー' })).not.toContain('長い英文のエラー');
    expect(bar()).not.toContain('class="error"');
  });
  test('ボタンは 1 字ずつ折り返さず、バーは 1 行で高さが固定', () => {
    expect(rule('.ws-bar')).toMatch(/flex-wrap:\s*nowrap/);
    expect(rule('.ws-bar')).toMatch(/(?<![-a-z])height:\s*(\d+px|var\(--header-h\))/);
    expect(rule('.ws-bar .branch-tag .nm')).toContain('text-overflow: ellipsis');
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
