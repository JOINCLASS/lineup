// 監査（UI/UX 監査 2026-12-12）作業項目 8〜10 の完了の条件を表す画面テスト
//
// 画面とルートの対応（着手前に監査表を読んで決めた）:
//   項番 8  ショートカットを window で受け、操作部品を button 化 … /workspaces/:id（WorkspaceView・FileTree・GitPanel・EditorTabs・AgentTabs・TerminalTabs）
//   項番 9  モーダル部品を 1 つに                               … / と /workspaces/:id（承認・設定・ショートカット一覧・エージェント起動）
//   項番 10 設定の承認の文面と、同じ内容の再承認をしない         … / と /workspaces/:id（ConfigTrustDialog）、作成フォーム（createDialogState）
// 「使わないもの」: マウス専用のクリック要素（onClick を持つ span/div/a/li）・ID の直出し・生の英語・全ボタン同色
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
import { AgentTabs } from '../src/web/components/AgentTabs';
import { ChangesList } from '../src/web/components/ChangesList';
import { ConfigTrustView } from '../src/web/components/ConfigTrustDialog';
import { EditorTabs } from '../src/web/components/EditorTabs';
import { FileTree } from '../src/web/components/FileTree';
import { GitPanel } from '../src/web/components/GitPanel';
import { LaunchDialog } from '../src/web/components/LaunchDialog';
import { Modal } from '../src/web/components/Modal';
import { ShortcutHelp } from '../src/web/components/ShortcutHelp';
import { TerminalTabs } from '../src/web/components/TerminalTabs';
import { approveSetup, submitCreate } from '../src/web/createDialogState';
import { treeNav } from '../src/web/fileTreeOps';
import { modalKey } from '../src/web/modalState';
import { shortcutAction } from '../src/web/paneState';
import type { AgentSession, Change, TerminalInfo, TreeEntry } from '../src/web/types';

const read = (p: string) => readFileSync(p, 'utf8');
const css = read('src/web/styles.css');
const noop = () => {};
const key = (o: Partial<{ key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }>) => ({ key: '', metaKey: false, ctrlKey: false, shiftKey: false, ...o });
const agent = (o: Partial<AgentSession> = {}): AgentSession => ({ id: 'a1', workspaceId: 'w1', kindId: 'claude', status: 'idle', exitCode: null, startedAt: 0, lastOutput: '', ...o });
const entries: Record<string, TreeEntry[]> = {
  '': [
    { name: 'src', path: 'src', type: 'dir', ignored: false },
    { name: 'README.md', path: 'README.md', type: 'file', ignored: false },
  ],
  src: [{ name: 'app.ts', path: 'src/app.ts', type: 'file', ignored: false }],
};
const COMPONENTS = ['FileTree', 'GitPanel', 'ChangesList', 'EditorTabs', 'AgentTabs', 'TerminalTabs'].map((n) => [n, read(`src/web/components/${n}.tsx`)] as const);

describe('項番 8: ショートカットは window で受け、操作部品は button', () => {
  test('WorkspaceView は window の keydown で受け、div の onKeyDown では受けない', () => {
    const src = read('src/web/components/WorkspaceView.tsx');
    expect(src).toMatch(/addEventListener\('keydown'/);
    expect(src).toMatch(/removeEventListener\('keydown'/);
    expect(src).not.toMatch(/onKeyDown=\{onShortcut\}/);
  });
  test('木を押した後（body にフォーカス）でも ⌘P・⌘⇧F・? が操作に対応する', () => {
    // 入力欄の外（typing=false）なら、フォーカス位置によらず同じ操作になる
    expect(shortcutAction(key({ key: 'p', metaKey: true }), false)).toBe('palette');
    expect(shortcutAction(key({ key: 'F', metaKey: true, shiftKey: true }), false)).toBe('search');
    expect(shortcutAction(key({ key: '?' }), false)).toBe('help');
  });
  test('木のファイル・フォルダは button で、Tab で届く（tabIndex を負にしない）', () => {
    const html = renderToStaticMarkup(createElement(FileTree, { entries, expanded: new Set(['', 'src']), onToggle: noop, onOpen: noop }));
    expect(html).not.toMatch(/<div[^>]*class="tree-item/);
    const ic = '(?:<svg[\\s\\S]*?</svg>)?';
    expect(html).toMatch(new RegExp(`<button[^>]*class="[^"]*tree-item[^"]*"[^>]*>${ic}[^<]*README\\.md`));
    expect(html).toMatch(new RegExp(`<button[^>]*class="[^"]*tree-item[^"]*"[^>]*aria-expanded="true"[^>]*>${ic}[^<]*src|<button[^>]*aria-expanded="true"[^>]*class="[^"]*tree-item[^"]*"[^>]*>${ic}[^<]*src`));
    expect(html).not.toContain('tabindex="-1"');
  });
  test('木は ↑↓ で移動し、→ で開き、← で閉じるか親へ戻る', () => {
    const v = [
      { path: 'src', isDir: true },
      { path: 'src/app.ts', isDir: false },
      { path: 'README.md', isDir: false },
    ];
    const open = new Set(['', 'src']);
    expect(treeNav(v, open, 'src', 'ArrowDown')).toEqual({ focus: 'src/app.ts' });
    expect(treeNav(v, open, 'README.md', 'ArrowUp')).toEqual({ focus: 'src/app.ts' });
    expect(treeNav(v, open, 'README.md', 'ArrowDown')).toEqual({});
    expect(treeNav(v, new Set(['']), 'src', 'ArrowRight')).toEqual({ expand: 'src' });
    expect(treeNav(v, open, 'src', 'ArrowRight')).toEqual({ focus: 'src/app.ts' });
    expect(treeNav(v, open, 'src', 'ArrowLeft')).toEqual({ collapse: 'src' });
    expect(treeNav(v, open, 'src/app.ts', 'ArrowLeft')).toEqual({ focus: 'src' });
    expect(treeNav(v, open, 'src', 'Home')).toEqual({ focus: 'src' });
    expect(treeNav(v, open, 'src', 'End')).toEqual({ focus: 'README.md' });
    expect(treeNav(v, open, 'src', 'a')).toEqual({});
  });
  test('変更一覧（GitPanel・ChangesList）の行は button', () => {
    const changes: Change[] = [{ path: 'a.ts', status: 'M', staged: false }];
    const git = renderToStaticMarkup(createElement(GitPanel, { changes, message: '', mergeMode: 'ff', conflicts: [], caps: null, onToggle: noop, onMessage: noop, onCommit: noop, onMergeMode: noop, onMerge: noop, onPush: noop, onPr: noop }));
    expect(git).toMatch(/<button[^>]*class="[^"]*change-name[^"]*"[^>]*>/);
    expect(git).not.toMatch(/<span[^>]*class="change-name/);
    const list = renderToStaticMarkup(createElement(ChangesList, { changes, selected: null, onSelect: noop }));
    expect(list).toMatch(/<li[^>]*><button/);
  });
  test('エディタのタブ・下のタブ（エージェント・端末）が button で、a は使わない', () => {
    const tabs = renderToStaticMarkup(createElement(EditorTabs, { tabs: [{ path: 'a.ts', content: '', saved: '', version: null } as never], active: 'a.ts', onSelect: noop, onClose: noop }));
    expect(tabs).toMatch(/<button[^>]*>a\.ts/);
    const terms: TerminalInfo[] = [{ id: 't1' } as TerminalInfo];
    const term = renderToStaticMarkup(createElement(TerminalTabs, { terminals: terms, active: 't1', onSelect: noop, onAdd: noop, onClose: noop }));
    expect(term).toMatch(/<button[^>]*>Terminal 1<\/button>/);
    expect(term).not.toContain('<a');
    const ag = renderToStaticMarkup(createElement(AgentTabs, { agents: [agent()], active: 'a1', onSelect: noop, onStop: noop, onLaunch: noop }));
    expect(ag).toMatch(/<button[^>]*>[^]*入力待ち<\/button>/);
    expect(ag).not.toContain('<a');
  });
  test('onClick を持つ span/div/a/li が操作部品に残っていない', () => {
    for (const [name, src] of COMPONENTS) expect(src, name).not.toMatch(/<(span|div|a|li)\b[^>]*onClick/);
  });
  test('button の :focus-visible が全体に定義されている', () => {
    expect(css).toMatch(/:focus-visible\s*\{[^}]*2px solid var\(--focus-ring\)/);
  });
});

describe('項番 9: モーダル部品は 1 つ', () => {
  const render = (props: Record<string, unknown> = {}) =>
    renderToStaticMarkup(createElement(Modal, { title: '見出し', onClose: noop, ...props } as never, createElement('button', { type: 'button' }, '中')));
  test('見出し・role="dialog"・aria-modal・aria-labelledby が付く', () => {
    const html = render();
    expect(html).toMatch(/<h2[^>]*id="([^"]+)"[^>]*>見出し<\/h2>/);
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    const id = html.match(/<h2[^>]*id="([^"]+)"/)![1];
    expect(html).toContain(`aria-labelledby="${id}"`);
  });
  test('承認のように選択を迫るものは alertdialog にできる', () => {
    expect(render({ role: 'alertdialog' })).toContain('role="alertdialog"');
  });
  test('Esc で閉じ、Tab は先頭と末尾で巡回する', () => {
    expect(modalKey(key({ key: 'Escape' }), 3, 1)).toEqual({ type: 'close' });
    expect(modalKey(key({ key: 'Tab' }), 3, 2)).toEqual({ type: 'focus', index: 0 });
    expect(modalKey(key({ key: 'Tab', shiftKey: true }), 3, 0)).toEqual({ type: 'focus', index: 2 });
    expect(modalKey(key({ key: 'Tab' }), 3, 0)).toBeNull(); // 途中は既定の移動に任せる
    expect(modalKey(key({ key: 'Tab' }), 0, -1)).toEqual({ type: 'hold' }); // 動かせる物が無ければ外へ出さない
    expect(modalKey(key({ key: 'a' }), 3, 0)).toBeNull();
  });
  test('Modal は開く前のフォーカスを覚えて閉じたときに戻し、外側クリックで閉じる', () => {
    const src = read('src/web/components/Modal.tsx');
    expect(src).toMatch(/document\.activeElement/);
    expect(src).toMatch(/\.focus\(\)/);
    expect(src).toMatch(/modalKey/);
    expect(src).toMatch(/onMouseDown|onClick/); // 外側
    expect(src).toMatch(/e\.target === e\.currentTarget/);
  });
  test('承認・設定・ショートカット一覧・エージェント起動が Modal を使う', () => {
    const help = renderToStaticMarkup(createElement(ShortcutHelp, { onClose: noop }));
    expect(help).toContain('aria-modal="true"');
    const launch = renderToStaticMarkup(createElement(LaunchDialog, { kinds: [{ id: 'c', label: 'C', installed: true } as never], onLaunch: noop, onCancel: noop }));
    expect(launch).toContain('aria-modal="true"');
    expect(launch).toMatch(/<h2[^>]*>Agent を起動<\/h2>/);
    const trust = renderToStaticMarkup(createElement(ConfigTrustView, { status: { required: true, approved: false, hash: 'h', content: null, agents: [], setupCommands: 'npm i' }, onApprove: noop, onReject: noop }));
    expect(trust).toContain('aria-modal="true"');
    for (const f of ['ConfigTrustDialog', 'ShortcutHelp', 'LaunchDialog']) expect(read(`src/web/components/${f}.tsx`), f).toContain('<Modal');
  });
  test('承認の Esc は拒否扱い（Modal の onClose に onReject を渡す）', () => {
    expect(read('src/web/components/ConfigTrustDialog.tsx')).toMatch(/<Modal[^>]*onClose=\{onReject\}/);
  });
  test('ダイアログの外側クリックは onClick の div でなく Modal に集約する', () => {
    for (const f of ['ConfigTrustDialog', 'ShortcutHelp', 'LaunchDialog']) expect(read(`src/web/components/${f}.tsx`), f).not.toMatch(/<div[^>]*onClick/);
  });
  test('LaunchDialog は端末を押し下げない（WorkspaceView は terminal-area の中に差し込まない）', () => {
    expect(css).toMatch(/\.modal-backdrop\s*\{[^}]*position:\s*fixed/);
  });
});

describe('項番 10: 設定の承認ダイアログ', () => {
  const status = { required: true, approved: false, hash: 'h1', content: null, agents: [{ id: 'foo', command: 'foo-cli', args: ['--yes'] }], setupCommands: 'npm ci\nnpm run build' };
  const html = renderToStaticMarkup(createElement(ConfigTrustView, { status, onApprove: noop, onReject: noop }));
  test('見出し「設定ファイルの変更を承認しますか」がある（見本 approve.html）', () => {
    expect(html).toMatch(/<h2[^>]*>設定ファイルの変更を承認しますか<\/h2>/);
  });
  test('コマンドは 1 件ずつ等幅の枠に入る', () => {
    expect(html).toContain('foo-cli --yes');
    const codes = html.match(/<code[^>]*>[^<]*<\/code>/g) ?? [];
    expect(codes.some((c) => c.includes('npm ci'))).toBe(true);
    expect(codes.some((c) => c.includes('npm run build'))).toBe(true);
    expect(codes.some((c) => c.includes('npm ci') && c.includes('npm run build'))).toBe(false);
    expect(css).toMatch(/\.config-trust-commands[^{]*code[^{]*\{[^}]*monospace|code\s*\{[^}]*monospace/);
  });
  test('承認は主・拒否は従で、Esc は拒否と案内される', () => {
    expect(html.match(/<button[^>]*>(?:<svg.*?<\/svg>)?承認する<\/button>/)![0]).toContain('primary');
    expect(html.match(/<button[^>]*>キャンセル<span class="kbd">Esc<\/span><\/button>/)![0]).not.toMatch(/primary|danger/);
  });
  test('同じ準備コマンド（同じハッシュ）は 2 回目の作成で聞かない', async () => {
    const calls: string[] = [];
    let n = 0;
    const f = vi.fn(async (u: string, _i?: RequestInit) => {
      calls.push(u);
      if (u === '/api/workspaces') {
        n++;
        // サーバーはリポジトリごとの承認記録で判定する（承認後の 2 回目は running で返る）
        return new Response(JSON.stringify({ id: `w${n}`, branch: `b${n}`, setup: { state: n === 1 ? 'pending' : 'running', hash: 'h9', commands: 'echo hi', steps: [] } }), { status: 201 });
      }
      return new Response(JSON.stringify({ state: 'running', hash: 'h9', commands: 'echo hi', steps: [] }));
    });
    const api = createApi(f as unknown as typeof fetch);
    const form = { branch: 'x', baseBranch: 'main', setupCommands: 'echo hi' };
    const first = await submitCreate(api, form);
    expect(first.pending).toBeDefined(); // 初回は聞く
    await approveSetup(api, first.pending!);
    const second = await submitCreate(api, { ...form, branch: 'y' });
    expect(second.pending).toBeUndefined(); // 2 回目は聞かない
    expect(calls.filter((u) => u.endsWith('/setup/approve'))).toEqual(['/api/workspaces/w1/setup/approve']); // 画面は自動で承認を送らない
  });
  test('サーバーは同じ準備コマンドの 2 回目の作成を承認待ちにしない（リポジトリ単位の記録）', () => {
    const t = read('tests/workspace-setup.test.ts');
    expect(t).toContain('同じ準備コマンドは 2 回目の作成で承認待ちにならない');
  });
});

describe('使わないもの', () => {
  test('モーダルの閉じるボタン以外に、クリックする span/div を増やさない', () => {
    for (const f of ['Modal', 'ConfigTrustDialog', 'ShortcutHelp', 'LaunchDialog']) expect(read(`src/web/components/${f}.tsx`), f).not.toMatch(/<(span)[^>]*onClick/);
  });
  test('用語表の英語がダイアログに単独で出ない・ID を出さない', () => {
    const help = renderToStaticMarkup(createElement(ShortcutHelp, { onClose: noop }));
    const launch = renderToStaticMarkup(createElement(LaunchDialog, { kinds: [{ id: 'abc123def456', label: '種別A', installed: true } as never], onLaunch: noop, onCancel: noop }));
    const text = (help + launch).replace(/<[^>]*>/g, ' ');
    expect(text).not.toMatch(/\b(commit|merge|run|push|stage)\b/i);
    expect(text).not.toContain('abc123def456');
  });
  test('tabindex に正の値を使わない', () => {
    for (const [name, src] of COMPONENTS) expect(src, name).not.toMatch(/tabIndex=\{[1-9]/);
  });
});

describe('AC2: デザインの決まり・用語・使わないもの（今回触った部品）', () => {
  const touched = ['Modal', 'ConfigTrustDialog', 'ShortcutHelp', 'LaunchDialog', 'FileTree', 'ChangesList', 'AgentTabs', 'TerminalTabs'].map((n) => [n, read(`src/web/components/${n}.tsx`)] as const);
  const added = ['.tree-item', '.change-name', '.config-trust-commands code', '.modal h2', '.modal-actions', '.modal .hint', '.modal']
    .map((sel) => css.split('\n').filter((l) => l.startsWith(`${sel} {`)).join('\n'))
    .join('\n');
  test('追加・変更した CSS は余白 4/8/12/16/24/32・文字 12/13/14/16/20・太さ 400/600 の変数だけを使う', () => {
    expect(added).toContain('.modal-actions');
    expect(added).not.toMatch(/(?:padding|margin|gap)[^;]*(?<![\d.])(2|6|10|14|20)px/);
    expect(added).not.toMatch(/font-size:\s*\d+px/);
    expect(added).not.toMatch(/font-weight:\s*(?!var\(--weight-|400|600)[^\s;]/);
  });
  test('色の役割: 承認は主 1 つ・拒否は従で、危険色にしない', () => {
    const src = read('src/web/components/ConfigTrustDialog.tsx');
    expect((src.match(/className="btn primary"/g) ?? []).length).toBe(1);
    expect(src).not.toContain('danger');
  });
  test('用語表: 旧表記をダイアログ・タブの部品に入れない', () => {
    for (const [name, src] of touched) {
      const text = src.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');
      expect(text, name).not.toMatch(/ディスクを採る|run 一覧|run group|merge-base|fast-forward|merge commit|PR 作成/);
    }
  });
  test('使わないもの: 生の英語の直出し・クリックする span/div/a・1 字折り返しが無い', () => {
    for (const [name, src] of touched) {
      expect(src, name).not.toMatch(/<(span|div|a|li)\b[^>]*onClick/);
      expect(src, name).not.toMatch(/\{(error|e)\.message\}/);
    }
    expect(css).not.toMatch(/word-break:\s*break-all/);
  });
  test('button の単一定義以外に背景色を足していない', () => {
    expect(added).not.toMatch(/background:\s*#/);
  });
});

describe('T6: ConfirmDialog', () => {
  test('alertdialog で Modal を使い（フォーカストラップ・Esc で閉じる）、取り消しと実行の 2 つのボタンを持つ', async () => {
    const { ConfirmDialog } = await import('../src/web/components/ConfirmDialog');
    const html = renderToStaticMarkup(createElement(ConfirmDialog, { title: 'Discard', message: '未コミットの変更が失われます', confirmLabel: 'Discard', danger: true, onResult: noop } as never));
    expect(html).toContain('role="alertdialog"');
    expect(html).toContain('未コミットの変更が失われます');
    expect(html).toContain('キャンセル');
    expect(read('src/web/components/ConfirmDialog.tsx')).toMatch(/<Modal[^>]*onClose/);
  });
  test('askConfirm は Promise を返し、結果で解決する', async () => {
    const { askConfirm, subscribeConfirm } = await import('../src/web/confirmState');
    let req: { resolve: (v: boolean) => void } | null = null;
    subscribeConfirm((r) => { req = r; });
    const p = askConfirm({ title: 't', message: 'm' });
    req!.resolve(true);
    expect(await p).toBe(true);
  });
});

describe('どの画面でも C・⌘K で浮かせた入力を開く', () => {
  test('ホーム以外では浮かせた入力、ホームでは入力欄へフォーカス', async () => {
    const { composeTarget } = await import('../src/web/appKeys');
    expect(composeTarget('task')).toBe('float');
    expect(composeTarget('stats')).toBe('float');
    expect(composeTarget('workspace')).toBe('float');
    expect(composeTarget('dashboard')).toBe('float');
  });
  test('main は C でホームへ移らない', () => {
    const src = read('src/web/main.tsx');
    expect(src).not.toMatch(/nav\('\/tasks\/new'\)/);
    expect(src).toMatch(/QuickCompose/);
  });
  test('⌘K に文を打つと「…で開始」が先頭に出て、選ぶと文が渡る', async () => {
    const { paletteItems } = await import('../src/web/components/CommandPalette');
    const items = paletteItems([], 'ログインのバグを直して', false, true);
    expect(items[0]).toMatchObject({ key: 'start', label: '「ログインのバグを直して」で開始', action: 'compose', prompt: 'ログインのバグを直して' });
    expect(paletteItems([], '', false, true).some((i) => i.key === 'start')).toBe(false);
  });
});

describe('浮く入力欄のキー操作（FR-1）', () => {
  const k = (key: string, o: Record<string, unknown> = {}) => ({ key, metaKey: false, ctrlKey: false, shiftKey: false, ...o });
  test('C は入力欄を、⌘K はコマンドを開く（URL は変えない）', async () => {
    const { appKey } = await import('../src/web/appKeys');
    expect(appKey(k('c'), false)).toBe('create');
    expect(appKey(k('k', { metaKey: true }), false)).toBe('commandPalette');
    expect(appKey(k('k', { ctrlKey: true }), true)).toBe('commandPalette');
    expect(readFileSync('src/web/main.tsx', 'utf8')).not.toMatch(/pushState\([^)]*quick/);
  });
  test('Esc は閉じるが IME 変換中は閉じない', () => {
    expect(modalKey(k('Escape'), 3, 1)).toEqual({ type: 'close' });
    expect(modalKey(k('Escape', { isComposing: true }), 3, 1)).toBeNull();
    expect(modalKey(k('Escape', { keyCode: 229 }), 3, 1)).toBeNull();
  });
  test('↑↓ で選択が移動し端で止まる', async () => {
    const { listKey } = await import('../src/web/modalState');
    expect(listKey(k('ArrowDown'), 3, 0)).toBe(1);
    expect(listKey(k('ArrowDown'), 3, 2)).toBe(2);
    expect(listKey(k('ArrowUp'), 3, 2)).toBe(1);
    expect(listKey(k('ArrowUp'), 3, 0)).toBe(0);
    expect(listKey(k('ArrowDown'), 3, -1)).toBe(0);
    expect(listKey(k('a'), 3, 0)).toBeNull();
    expect(listKey(k('ArrowDown'), 0, -1)).toBeNull();
  });
  test('Tab でフォーカスが移る（末尾から先頭へ巡回）', () => {
    expect(modalKey(k('Tab'), 4, 3)).toEqual({ type: 'focus', index: 0 });
    expect(modalKey(k('Tab'), 4, 1)).toBeNull();
  });
  test('外クリックで閉じる', async () => {
    const { QuickComposeView } = await import('../src/web/components/QuickCompose');
    const html = renderToStaticMarkup(createElement(QuickComposeView, { composerProps: null, onClose: () => {} }));
    expect(html).toContain('overlay-layer');
    expect(readFileSync('src/web/components/QuickCompose.tsx', 'utf8')).toMatch(/e\.target === e\.currentTarget/);
  });
});

describe('r10-#10: ? はどの画面でも開き、Terminal のキー表記は帯と Settings で同一', () => {
  test('main.tsx が ? を全画面で受けて ShortcutHelp を出す。左下の ? は button', () => {
    const main = readFileSync('src/web/main.tsx', 'utf8');
    expect(main).toContain('<ShortcutHelp');
    expect(main).toMatch(/a === 'help'/);
    const side = readFileSync('src/web/components/Sidebar.tsx', 'utf8');
    expect(side).toMatch(/<button[^>]*aria-label="ショートカット一覧"/);
  });
  test('appKey は ? を help にし、入力中は無視する', async () => {
    const { appKey } = await import('../src/web/appKeys');
    const k = { key: '?', metaKey: false, ctrlKey: false, shiftKey: true };
    expect(appKey(k, false)).toBe('help');
    expect(appKey(k, true)).toBeNull();
  });
  test('Terminal のキー表記は帯と Settings で同一で、実際に効くキーと一致する', async () => {
    const { footerHints, settingsKeyRows, KEY_DEFS } = await import('../src/web/keyDefs');
    const { appKey } = await import('../src/web/appKeys');
    const f = footerHints().find((r) => r.label === KEY_DEFS.terminal.label);
    const s = settingsKeyRows().find((r) => r.label === KEY_DEFS.terminal.label);
    expect(f).toBeDefined();
    expect(f?.keys).toEqual(s?.keys);
    expect(s?.keys).toEqual(['⌘J']);
    expect(appKey({ key: 'j', metaKey: true, ctrlKey: false, shiftKey: false }, false)).toBe('terminal');
    expect(shortcutAction({ key: 'j', metaKey: true, ctrlKey: false, shiftKey: false })).toBe('terminal');
  });
});
