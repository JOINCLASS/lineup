import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { parseRoute, workspaceHref } from '../src/web/route';
import { createApi } from '../src/web/api';
import { FileTree } from '../src/web/components/FileTree';
import { EditorTabs } from '../src/web/components/EditorTabs';
import { ChangesList } from '../src/web/components/ChangesList';
import { WorkspacesView } from '../src/web/components/WorkspacesView';
import { DiffPanel } from '../src/web/components/DiffPanel';
import { isSaveKey, loadTab, openTab, editTab, saveTab, isDirty } from '../src/web/editorState';

import { readFileSync } from 'node:fs';
import { WorkspaceBar } from '../src/web/components/WorkspaceBar';

describe('Workspace の上の帯は v3 の変数', () => {
  const css = readFileSync('src/web/styles.css', 'utf8');
  const rule = (sel: string) => css.split('\n').find((l) => l.startsWith(`${sel} {`)) ?? '';
  test('高さ・色が他画面の page-head と一致', () => {
    const bar = rule('.ws-bar');
    expect(bar).toContain('height: var(--header-h)');
    expect(bar).toContain('border-bottom: 1px solid var(--border-subtle)');
    expect(bar).not.toMatch(/var\(--bg-panel\)|var\(--line\)|height: 40px/);
    expect(rule('.page-head')).toContain('height: var(--header-h)');
  });
  test('details 要素を使わない', () => {
    const ws = { id: 'w', path: '/a/b', branch: 'main', isMain: true } as never;
    const html = renderToStaticMarkup(createElement(WorkspaceBar, { workspace: ws, onSearch() {}, onSettings() {}, onHelp() {}, onDelete() {} }));
    expect(html).not.toContain('<details');
    expect(readFileSync('src/web/components/GitPanel.tsx', 'utf8')).not.toMatch(/<details|<summary/);
  });
});

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

describe('ファイルの木', () => {
  const root = [
    { name: 'node_modules', path: 'node_modules', type: 'dir' as const, ignored: true },
    { name: 'src', path: 'src', type: 'dir' as const, ignored: false },
    { name: 'dist.js', path: 'dist.js', type: 'file' as const, ignored: true },
    { name: 'a.ts', path: 'a.ts', type: 'file' as const, ignored: false },
  ];
  test('ignored を薄く表示し node_modules は畳んだまま', () => {
    const html = renderToStaticMarkup(
      createElement(FileTree, {
        entries: { '': root, node_modules: [{ name: 'xyz', path: 'node_modules/xyz', type: 'file' as const, ignored: true }] },
        expanded: new Set(['']),
        onToggle() {},
        onOpen() {},
      }),
    );
    const ic = '(?:<svg[^>]*>(?:(?!</svg>)[\\s\\S])*</svg>)*';
    expect(html).toMatch(new RegExp(`class="[^"]*ignored[^"]*"[^>]*>${ic}[^<]*node_modules`));
    expect(html).toMatch(new RegExp(`class="[^"]*ignored[^"]*"[^>]*>${ic}[^<]*dist\\.js`));
    expect(html).not.toMatch(new RegExp(`class="[^"]*ignored[^"]*"[^>]*>${ic}[^<]*a\\.ts`));
    expect(html).not.toContain('xyz');
  });
  test('展開で初めて子を取得する（遅延読み込み）', async () => {
    const calls: string[] = [];
    const api = createApi((async (u: string) => {
      calls.push(u);
      return json([]);
    }) as unknown as typeof fetch);
    await api.tree('w1');
    expect(calls).toEqual(['/api/workspaces/w1/tree?path=']);
    await api.tree('w1', 'node_modules');
    expect(calls[1]).toBe('/api/workspaces/w1/tree?path=node_modules');
  });
});

describe('エディタのタブと保存', () => {
  const noop = { onSelect() {}, onClose() {} };
  test('Ctrl+S / Cmd+S を保存キーと判定する', () => {
    expect(isSaveKey({ key: 's', ctrlKey: true, metaKey: false })).toBe(true);
    expect(isSaveKey({ key: 'S', ctrlKey: false, metaKey: true })).toBe(true);
    expect(isSaveKey({ key: 's', ctrlKey: false, metaKey: false })).toBe(false);
  });
  test('保存で API が呼ばれ未保存印が消える', async () => {
    const f = vi.fn(async () => json({ ok: true }));
    const api = createApi(f as unknown as typeof fetch);
    let tabs = openTab([], { path: 'a.ts', content: 'x', saved: 'x' });
    tabs = editTab(tabs, 'a.ts', 'y');
    expect(isDirty(tabs[0])).toBe(true);
    tabs = await saveTab(api, 'w1', tabs, 'a.ts');
    expect(f).toHaveBeenCalledWith(
      '/api/workspaces/w1/file',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify({ path: 'a.ts', content: 'y' }) }),
    );
    expect(isDirty(tabs[0])).toBe(false);
    expect(renderToStaticMarkup(createElement(EditorTabs, { tabs, active: 'a.ts', ...noop }))).not.toContain('●');
  });
  test('未保存のタブに印が付く', () => {
    const tabs = editTab(openTab([], { path: 'a.ts', content: 'x', saved: 'x' }), 'a.ts', 'z');
    const html = renderToStaticMarkup(createElement(EditorTabs, { tabs, active: 'a.ts', ...noop }));
    expect(html).toContain('●');
    expect(html).toContain('a.ts');
  });
  test('バイナリ・大きいファイルは開かず旨を表示する', async () => {
    const api = createApi((async () => json({ error: 'ファイルが大きすぎる' }, 400)) as unknown as typeof fetch);
    const tab = await loadTab(api, 'w1', 'big.bin');
    expect(tab.unsupported).toBe('ファイルが大きすぎる');
    const html = renderToStaticMarkup(createElement(EditorTabs, { tabs: [tab], active: 'big.bin', ...noop }));
    expect(html).toContain('開けません');
    expect(html).toContain('ファイルが大きすぎる');
  });
});

test('/workspaces の HTML に作業場へのリンクが埋め込まれる', async () => {
  const { embedWorkspaces } = await import('../src/server/workspacesPage');
  const html = embedWorkspaces('<body><div id="root"></div></body>', [{ id: 'abc', branch: 'feat/x' }] as never);
  expect(html).toContain('href="/workspaces/abc"');
  expect(html).toContain('__WORKSPACES__');
});

describe('エディタ領域の整理（T7）', () => {
  const noop = () => {};
  const view = async () => {
    const { WorkspaceView } = await import('../src/web/components/WorkspaceView');
    const api = createApi((async () => json([])) as unknown as typeof fetch);
    return renderToStaticMarkup(createElement(WorkspaceView, { api, workspace: { id: 'w1', branch: 'b', path: '/p', isMain: false } as never, onDeleted: noop }));
  };
  test('差分が閉じているとき何も描画しない（高さ0）', () => {
    const Stub = () => null;
    expect(renderToStaticMarkup(createElement(DiffPanel, { diff: null, Editor: Stub }))).toBe('');
  });
  test('検索が閉じているとき何も描画しない（高さ0）', async () => {
    const { SearchPanel } = await import('../src/web/components/SearchPanel');
    const html = renderToStaticMarkup(createElement(SearchPanel, { open: false, query: '', caseSensitive: false, result: null, onQuery: noop, onCase: noop, onSearch: noop, onOpen: noop }));
    expect(html).toBe('');
  });
  test('変更一覧は1か所だけ（ChangesList を別に出さない）', async () => {
    const html = await view();
    expect(html.match(/class="git-panel"/g)).toHaveLength(1);
    expect(html).not.toContain('class="changes"');
    expect(html).not.toContain('class="changes-head"');
  });
  test('トークン設定は作業場画面に直置きせずSettings ページから操作する', async () => {
    const html = await view();
    expect(html).not.toContain('トークンを保存する');
    expect(html).toMatch(/role="menuitem"[^>]*>(?:<svg[\s\S]*?<\/svg>)?Settings<\/button>/);
  });
});

describe('強制削除の失敗理由（T4）', () => {
  test('force=stop が拒否されたら理由を含むエラーが画面の表示用文字列になる', async () => {
    const { deleteWorkspaceSafely } = await import('../src/web/terminalState');
    const { errorMessage } = await import('../src/web/errors');
    const f = vi.fn(async (_u: string, i?: RequestInit) => {
      void i;
      return _u.includes('force=stop')
        ? json({ error: '未コミットの変更があるため削除できない' }, 409)
        : json({ error: '稼働中のエージェント 1 件・端末 0 件がある', running: { agents: [{}], terminals: [] } }, 409);
    });
    const api = createApi(f as unknown as typeof fetch);
    const err = await deleteWorkspaceSafely(api, 'w1', () => true).catch((e: unknown) => e);
    expect(errorMessage(err)).toContain('未コミットの変更があるため削除できない');
    expect(errorMessage(err)).toContain('Terminal は止めていない');
  });
  test('WorkspaceView は削除失敗を fail で表示する', async () => {
    const src = (await import('node:fs')).readFileSync('src/web/components/WorkspaceView.tsx', 'utf8');
    expect(src).toMatch(/deleteWorkspaceSafely[\s\S]*catch \(e\) \{\s*fail\(e\)/);
  });
});

test('/workspaces は作業場一覧ページ（各作業場へのリンク元）', () => {
  expect(parseRoute('/workspaces', '')).toEqual({ page: 'workspaces' });
});

describe('変更一覧と差分', () => {
  const changes = [
    { path: 'a.ts', status: 'M' },
    { path: 'n.ts', status: '?' },
  ];
  test('変更一覧に「変更」と各ファイルが出る', () => {
    const html = renderToStaticMarkup(createElement(ChangesList, { changes, selected: null, onSelect() {} }));
    expect(html).toContain('変更');
    expect(html).toContain('a.ts');
    expect(html).toContain('n.ts');
  });
  test('変更ファイルの選択で差分エディタが表示される', () => {
    const Stub = ({ original, modified }: { original: string; modified: string }) =>
      createElement('div', { 'data-diff': `${original}->${modified}` });
    const none = renderToStaticMarkup(createElement(DiffPanel, { diff: null, Editor: Stub }));
    expect(none).not.toContain('data-diff');
    const html = renderToStaticMarkup(createElement(DiffPanel, { diff: { path: 'a.ts', head: 'old', working: 'new' }, Editor: Stub }));
    expect(html).toContain('data-diff="old-&gt;new"');
  });
  test('api: 変更・差分・削除', async () => {
    const calls: [string, string | undefined][] = [];
    const api = createApi((async (u: string, i?: RequestInit) => {
      calls.push([u, i?.method]);
      return json({});
    }) as unknown as typeof fetch);
    await api.changes('w1');
    await api.diff('w1', 'a b.ts');
    await api.deleteWorkspace('w1');
    expect(calls).toEqual([
      ['/api/workspaces/w1/changes', undefined],
      ['/api/workspaces/w1/diff?path=a%20b.ts', undefined],
      ['/api/workspaces/w1', 'DELETE'],
    ]);
  });
});

describe('/workspaces 一覧（T9）', () => {
  test('完了・Discard 済みの Workspace は出ない', async () => {
    const { WorkspacesView } = await import('../src/web/components/WorkspacesView');
    const t = (o: Record<string, unknown>) => ({ id: 't', title: 'タスク', kind: '不具合修正', agentKind: 'claude', model: '', workspaceId: 'w', baseBranch: 'main', createdAt: '2026-01-01T00:00:00Z', updatedAt: '', state: 'done', ...o });
    const html = renderToStaticMarkup(
      createElement(WorkspacesView, {
        workspaces: [{ id: 'w1', branch: 'feat/live' }] as never,
        tasks: [t({ id: 'a', title: '完了した件', status: 'completed', workspaceId: 'w2' }), t({ id: 'b', title: '捨てた件', status: 'aborted', workspaceId: 'w3' }), t({ id: 'c', title: '作業中の件', status: 'active', state: 'working', workspaceId: 'w1' })] as never,
      }),
    );
    expect(html).toContain('Workspaces');
    expect(html).not.toContain('完了した件');
    expect(html).not.toContain('捨てた件');
    expect(html).toContain('作業中の件');
    expect(html).toContain('feat/live');
  });
});

describe('ファイル木のアイコン化と Workspace カード（T8）', () => {
  const entries = {
    '': [
      { name: 'src', path: 'src', type: 'dir' as const, ignored: false },
      { name: 'open', path: 'open', type: 'dir' as const, ignored: false },
      { name: 'a.ts', path: 'a.ts', type: 'file' as const, ignored: false },
    ],
    open: [{ name: 'b.ts', path: 'open/b.ts', type: 'file' as const, ignored: false }],
  };
  const render = (expanded: string[], onCreate?: () => void) =>
    renderToStaticMarkup(createElement(FileTree, { entries, expanded: new Set(['', ...expanded]), onToggle() {}, onOpen() {}, onCreate }));
  test('▸・▾・＋ の文字が 0 件', () => {
    expect(render(['open'], () => {})).not.toMatch(/[▸▾＋]/);
  });
  test('アイコンで展開状態を示す', () => {
    const html = render(['open']);
    expect(html).toContain('data-icon="folder-open"');
    expect(html).toContain('data-icon="folder"');
    expect(html).toContain('data-icon="file"');
  });
  test('Workspace カードにタスク題名が出る', async () => {
    const { WorkspacesView } = await import('../src/web/components/WorkspacesView');
    const html = renderToStaticMarkup(
      createElement(WorkspacesView, {
        workspaces: [{ id: 'w1', branch: 'feat/x' }] as never,
        tasks: [{ id: 'a', title: '題名のテスト', kind: 'x', agentKind: 'claude', model: '', workspaceId: 'w1', baseBranch: 'main', createdAt: '2026-01-01T00:00:00Z', updatedAt: '', state: 'working', status: 'active' }] as never,
      }),
    );
    expect(html).toContain('ws-table');
    expect(html).toContain('題名のテスト');
  });
  test('タスク画面からのリンクで該当 Workspace のファイルが開く', () => {
    const href = `${workspaceHref('w1')}?file=${encodeURIComponent('src/a b.ts')}`;
    expect(parseRoute(href.split('?')[0], href.slice(href.indexOf('?')))).toMatchObject({ page: 'workspace', id: 'w1', file: 'src/a b.ts' });
  });
});

describe('変更の札と Workspaces 表', () => {
  test('変更・新規・削除・改名・競合の札が出て git 記号が出ない', () => {
    const html = renderToStaticMarkup(
      createElement(ChangesList, {
        changes: [
          { path: 'a.ts', status: 'M' },
          { path: 'b.ts', status: '?' },
          { path: 'c.ts', status: 'D' },
          { path: 'd.ts', status: 'R' },
          { path: 'e.ts', status: 'U' },
        ],
        selected: null,
        onSelect() {},
      }),
    );
    for (const l of ['変更', '新規', '削除', '改名', '競合']) expect(html).toContain(l);
    expect(html).not.toMatch(/>\s*[MD?RU]\s*</);
  });
  test('Workspaces 表に名前・状態・変更数が出る', () => {
    const html = renderToStaticMarkup(
      createElement(WorkspacesView, {
        workspaces: [{ id: 'w1', path: '/x', branch: 'feat/a', changedCount: 3, ahead: 0, behind: 0, isMain: false }],
        tasks: [
          { id: 't1', title: '認証を直す', workspaceId: 'w1', status: 'active', state: 'working', agentKind: 'claude', model: '', createdAt: '2026-01-01T00:00:00Z' } as never,
        ],
        now: Date.parse('2026-01-01T01:00:00Z'),
      }),
    );
    expect(html).toContain('<table');
    for (const h of ['名前', '状態', '変更数']) expect(html).toContain(h);
    expect(html).toContain('認証を直す');
    expect(html).toContain('作業中');
    expect(html).toMatch(/>3</);
  });
});

describe('Workspaces 画面を設計の部品に揃える（T3）', () => {
  const mk = (i: number, o: Record<string, unknown> = {}) => ({
    id: `d${i}`, title: `タスク${i}`, workspaceId: 'wmain', baseBranch: 'main', status: 'active', state: 'working',
    agentKind: ['claude', 'codex', 'gemini'][i % 3], model: '', createdAt: '2026-01-01T00:00:00Z', ...o,
  });
  const main = { id: 'wmain', path: '/x', branch: 'main', changedCount: 0, ahead: 0, behind: 0, isMain: true };
  const render = (tasks: unknown[], workspaces: unknown[] = [main]) =>
    renderToStaticMarkup(createElement(WorkspacesView, { workspaces: workspaces as never, tasks: tasks as never, now: Date.parse('2026-01-01T00:18:00Z') }));
  const rows = [mk(0), mk(1, { state: 'stopped', createdAt: '2025-12-31T14:18:00Z' }), mk(2)];

  test('上の帯に見出し・件数・New workspace ボタンが出る', () => {
    const html = render(rows);
    expect(html).toMatch(/<header class="page-head"[^>]*>[\s\S]*<h1 class="page-title">Workspaces<\/h1>/);
    expect(html).toMatch(/class="count[^"]*"[^>]*>3</);
    expect(html).toMatch(/<button[^>]*class="btn primary"[^>]*>[\s\S]*New workspace/);
  });
  test('行が 1 件以上のとき空の状態の案内が出ない', () => {
    const html = render(rows);
    expect(html).not.toContain('Workspace がありません');
    expect(html).not.toContain('class="empty');
  });
  test('行が 0 件のときだけ空の状態の部品で案内が出る', () => {
    const html = render([], []);
    expect(html).toContain('class="empty"');
    expect(html).toContain('Workspace がありません');
    expect(html).not.toContain('empty-guide');
    expect(html).not.toContain('<ul');
  });
  test('状態列に状態の部品（アイコンと文言）が出る', () => {
    const html = render(rows);
    expect(html).toMatch(/<span class="status s-working"><svg[\s\S]*?<\/svg><span class="lbl">作業中<\/span>/);
    expect(html).toContain('class="status s-stopped"');
  });
  test('経過に「0分」「0秒」の端数が出ない', () => {
    const html = render(rows);
    expect(html).toContain('>18分<');
    expect(html).toContain('>10時間<');
    expect(html).not.toMatch(/\s0(分|秒)/);
  });
  test('ブランチ列がタスクのブランチで全行 main ではない', () => {
    const html = render(rows);
    expect(html).toContain('task/d0');
    expect(html).not.toMatch(/<td class="mono[^"]*">(<a[^>]*>)?main</);
    expect(html).toContain('title="Base: main"');
  });
  test('Agent 列が Claude Code・Codex CLI・Gemini CLI のみ', () => {
    const html = render(rows);
    const cells = [...html.matchAll(/<td class="ws-agent">([^<]*)</g)].map((m) => m[1]);
    expect(cells.length).toBe(3);
    for (const c of cells) expect(['Claude Code', 'Codex CLI', 'Gemini CLI']).toContain(c);
  });
});

describe('Workspaces の件数の判定関数（T5）', () => {
  test('作業中・要対応・入力待ち・停止・競合とタスクに付かない Workspace だけを数える', async () => {
    const { visibleWorkspaces, workspaceCount } = await import('../src/web/workspaceCount');
    const t = (id: string, o: Record<string, unknown>) => ({ id, title: id, workspaceId: `w-${id}`, status: 'active', state: 'working', ...o });
    const tasks = [
      t('a', { state: 'working' }), t('b', { state: 'attention' }), t('c', { state: 'waiting' }), t('d', { state: 'stopped' }),
      t('e', { status: 'conflict', state: 'conflict' }),
      t('f', { status: 'completed', state: 'done' }), t('g', { status: 'discarded', state: 'done' }), t('h', { status: 'aborted', state: 'stopped' }),
    ];
    const workspaces = [{ id: 'w-a' }, { id: 'w-f' }, { id: 'orphan' }];
    const v = visibleWorkspaces(workspaces as never, tasks as never);
    expect(v.tasks.map((x) => x.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(v.orphans.map((w) => w.id)).toEqual(['orphan']);
    expect(workspaceCount(workspaces as never, tasks as never)).toBe(6);
  });
  test('WorkspacesView は完了済みを出さず見出しの数が行数と一致する', () => {
    const t = (o: Record<string, unknown>) => ({ id: 't', title: 'タスク', kind: '不具合修正', agentKind: 'claude', model: '', workspaceId: 'w', baseBranch: 'main', createdAt: '2026-01-01T00:00:00Z', updatedAt: '', state: 'working', status: 'active', ...o });
    const html = renderToStaticMarkup(createElement(WorkspacesView, { workspaces: [] as never, tasks: [t({ id: 'a', title: '生きた件' }), t({ id: 'b', title: '完了した件', status: 'completed', state: 'done' })] as never }));
    expect(html).toContain('生きた件');
    expect(html).not.toContain('完了した件');
    expect(html).toContain('<span class="count-pill">1</span>');
  });
  test('行のタイトルがそのタスクの Workspace 画面へのリンクになる', () => {
    const t = { id: 't', title: '作業中の件', kind: '不具合修正', agentKind: 'claude', model: '', workspaceId: 'w1', baseBranch: 'main', createdAt: '2026-01-01T00:00:00Z', updatedAt: '', state: 'working', status: 'active' };
    const html = renderToStaticMarkup(createElement(WorkspacesView, { workspaces: [{ id: 'w1', branch: 'feat/live' }] as never, tasks: [t] as never }));
    expect(html).toMatch(/href="\/workspaces\/w1"[^>]*>作業中の件/);
  });
});

describe('Workspace の Git 欄と差分（T4 / 設計 9.9）', () => {
  const noop2 = () => {};
  const props = {
    changes: [] as { path: string; status: string; staged?: boolean }[],
    message: '', mergeMode: 'ff' as const, conflicts: [] as string[], caps: { remote: false, gh: false },
    onToggle: noop2, onMessage: noop2, onCommit: noop2, onMergeMode: noop2, onMerge: noop2, onPush: noop2, onPr: noop2,
  };
  const render = (o: Record<string, unknown>) =>
    import('../src/web/components/GitPanel').then(({ GitPanel }) => renderToStaticMarkup(createElement(GitPanel, { ...props, ...o } as never)));

  test('未 commit が 0 でも Base との差が一覧に出る', async () => {
    const html = await render({ baseChanges: [{ path: 'src/login.ts', status: 'M' }, { path: 'new.ts', status: '?' }] });
    expect(html).toContain('src/login.ts');
    expect(html).toContain('new.ts');
    expect(html).not.toContain('変更はありません');
  });
  test('Base との差も 0 のときだけ「変更はありません」', async () => {
    expect(await render({ baseChanges: [] })).toContain('変更はありません');
    expect(await render({})).toContain('変更はありません');
    expect(await render({ changes: [{ path: 'a.ts', status: 'M', staged: false }], baseChanges: [] })).not.toContain('変更はありません');
  });
  test('Git 欄は設計 9.9 の構成（変更 n・Stage 済み/未 Stage のまとまり・Commit・Merge）', async () => {
    const html = await render({ changes: [{ path: 'a.ts', status: 'M', staged: true }, { path: 'b.ts', status: 'M', staged: false }, { path: 'c.ts', status: '?', staged: false }] });
    const text = html.replace(/<[^>]+>/g, ' ');
    expect(text).toMatch(/変更\s+3/);
    expect(text).toMatch(/Stage 済み\s+1/);
    expect(text).toMatch(/未 Stage\s+2/);
    expect(html).toContain('class="commit-box"');
    expect(html).toMatch(/class="[^"]*\bmerge-box\b/);
  });
  test('main の Workspace（hideMerge）には Merge の導線が出ず、そうでなければ出る', async () => {
    expect(await render({ hideMerge: true })).not.toMatch(/merge-box|merge-btn/);
    expect(await render({})).toMatch(/merge-btn/);
  });
  test('検証の状態（実行中・成功・失敗）が Merge の欄に出る', async () => {
    expect(await render({ verifyState: { phase: 'running' } })).toMatch(/data-testid="merge-verify"[^>]*>[^<]*検証を実行中/);
    expect(await render({ verifyState: { phase: 'done', ok: true } })).toMatch(/data-testid="merge-verify"[^>]*>[^<]*検証に成功/);
    expect(await render({ verifyState: { phase: 'done', ok: false } })).toMatch(/data-testid="merge-verify"[^>]*>[^<]*検証に失敗/);
    expect(await render({})).not.toContain('merge-verify');
  });
  test('Workspace の File・差分がタスク画面と同じ api.diff（base 付き）を読む', async () => {
    const { baseDiffRequest } = await import('../src/web/editorState');
    const calls: string[] = [];
    const api = createApi((async (u: string) => { calls.push(u); return json({ path: 'a.ts', head: '', working: 'x' }); }) as unknown as typeof fetch);
    await baseDiffRequest(api, 'w1', 'a.ts', 'main');
    await baseDiffRequest(api, 'w1', 'a.ts');
    expect(calls).toEqual(['/api/workspaces/w1/diff?path=a.ts&base=main', '/api/workspaces/w1/diff?path=a.ts']);
  });
  test('新規ファイルの Diff に直前のファイルの行が混ざらない', async () => {
    const { diffModelKey } = await import('../src/web/components/diffModelKey');
    expect(diffModelKey('a.ts', 'old line', 'new line')).not.toBe(diffModelKey('b.ts', '', 'brand new'));
    expect(diffModelKey('b.ts', '', 'v1')).not.toBe(diffModelKey('b.ts', '', 'v2'));
    expect(diffModelKey(undefined, '', 'x')).not.toBe(diffModelKey(undefined, 'y', 'z'));
  });
});

// r4-#1: Workspace を v3 の部品で再構成（素のラジオ・minimap・旧配色・全体 button 規則）
describe('r4-#1: Workspace の v3 再構成', () => {
  const css = readFileSync('src/web/styles.css', 'utf8');
  const git = readFileSync('src/web/components/GitPanel.tsx', 'utf8');
  const panes = readFileSync('src/web/components/MonacoPanes.tsx', 'utf8');
  test('Git の欄に素のラジオ（input type=radio）が無く、v3 の .radio を使う', () => {
    expect(git).not.toMatch(/type="radio"|radio-dot/);
    expect(git).toMatch(/role="radio"/);
    expect(css).not.toMatch(/\.radio input/);
  });
  test('旧配色の変数は v3 トークンの別名で、旧色の値を持たない', () => {
    for (const [old, v3] of [['bg-raised', 'bg-elevated'], ['primary', 'accent'], ['bg-panel', 'bg-app'], ['bg-select', 'bg-active'], ['line', 'border']]) {
      expect(css).toMatch(new RegExp(`--${old}:\\s*var\\(--${v3}\\)`));
    }
    expect(css).not.toMatch(/--(bg-raised|primary|bg-panel|bg-select|line):\s*#/);
  });
  test('全体の button 規則は見た目（背景色・枠・主色）を持たない', () => {
    const base = css.split('\n').find((l) => l.startsWith('button {')) ?? '';
    expect(base).toContain('background: none');
    expect(base).not.toMatch(/#[0-9a-fA-F]{3,6}|--primary|--bg-raised|min-height/);
  });
  test('Workspace のエディタとタスク画面の File 表示は同じ MonacoFileView・同じ設定（minimap なし）', () => {
    expect(panes).toMatch(/function MonacoFileView/);
    expect(panes).toMatch(/<MonacoFileView\s+path=\{modelKey/);
    expect(panes).toMatch(/<MonacoFileView path=\{`view:/);
    expect(panes).toMatch(/\.\.\.DIFF_VIEW_OPTIONS/);
    expect(readFileSync('src/web/components/diffOptions.ts', 'utf8')).toMatch(/minimap: \{ enabled: false \}/);
  });
});

describe('Workspace 内の競合解決（T4）', () => {
  const noop = () => {};
  const base = {
    changes: [] as { path: string; status: string; staged?: boolean }[], message: '', mergeMode: 'ff' as const, conflicts: [] as string[], caps: { remote: false, gh: false },
    onToggle: noop, onMessage: noop, onCommit: noop, onMergeMode: noop, onMerge: noop, onPush: noop, onPr: noop,
  };
  const render = (o: Record<string, unknown>) =>
    import('../src/web/components/GitPanel').then(({ GitPanel }) => renderToStaticMarkup(createElement(GitPanel, { ...base, ...o } as never)));
  const blk = (line: number) => ({ line, task: ['タスク側の行'], main: ['main 側の行'] });
  const stageBtn = /<button[^>]*>Stage<\/button>/;

  test('競合で Merge を断られた応答から、一覧・塊・次の一歩が出る', async () => {
    const { MergeConflictError } = await import('../src/web/errors');
    const e = new MergeConflictError('取り込みに失敗', ['src/app.ts', 'src/router.ts']);
    const { guideFromRefusal } = await import('../src/web/conflictGuide');
    const html = await render({ conflictFiles: e.conflicts, conflictGuide: guideFromRefusal(e.conflicts), merging: false, onPrepareConflict: noop });
    expect(html).toContain('data-testid="conflict-guide"');
    expect(html).toContain('src/app.ts');
    expect(html).toContain('src/router.ts');
    expect(html).toMatch(/data-testid="conflict-next"[^>]*>[^<]*Base を取り込/);
    expect(html).toContain('Base を取り込んで直す');
    // 取り込み後（merge の途中）は塊が出る
    const detail = [{ path: 'src/app.ts', marks: 2, blocks: [blk(3), blk(9)] }, { path: 'src/router.ts', marks: 0, blocks: [] }];
    const h2 = await render({ conflictFiles: ['src/app.ts', 'src/router.ts'], conflictGuide: detail, merging: true });
    expect(h2).toContain('タスク側の行');
    expect(h2).toContain('main 側の行');
    expect(h2.match(/data-testid="conflict-block"/g)).toHaveLength(2);
  });

  test('印が 0 のファイルは札が「解決済み」になり Stage ボタンが出る。残るファイルには出ない', async () => {
    const detail = [{ path: 'a.ts', marks: 0, blocks: [] }, { path: 'b.ts', marks: 1, blocks: [blk(2)] }];
    const html = await render({ conflictFiles: ['a.ts', 'b.ts'], conflictGuide: detail, merging: true, onStageConflict: noop });
    const row = (p: string) => html.split('data-testid="conflict-file"').find((x) => x.includes(`>${p}<`)) ?? '';
    expect(row('a.ts')).toContain('解決済み');
    expect(row('a.ts')).toMatch(stageBtn);
    expect(row('b.ts')).toContain('未解決');
    expect(row('b.ts')).not.toMatch(stageBtn);
  });

  test('全解決で「n ファイルとも直しました…」が実数で出る', async () => {
    const mk = (n: number) => Array.from({ length: n }, (_, i) => ({ path: `f${i}.ts`, marks: 0, blocks: [] }));
    for (const n of [2, 3]) {
      const html = await render({ conflictFiles: mk(n).map((d) => d.path), conflictGuide: mk(n), merging: true, onStageConflict: noop });
      expect(html).toContain(`${n} ファイルとも直しました。Stage して Commit すると Merge できます`);
    }
    const part = await render({ conflictFiles: ['a', 'b'], conflictGuide: [{ path: 'a', marks: 0, blocks: [] }, { path: 'b', marks: 1, blocks: [blk(1)] }], merging: true });
    expect(part).not.toContain('ファイルとも直しました');
  });
});
