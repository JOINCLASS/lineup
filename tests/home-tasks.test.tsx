import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, test, vi } from 'vitest';
import { Composer } from '../src/web/components/Composer';
import { ApprovalBand, HomeView } from '../src/web/components/Home';
import { FirstRun } from '../src/web/components/FirstRun';
import { filterTasks, groupTasks, homeKey, shouldReloadTasks, statusKeyOf, taskHref, type TaskRow } from '../src/web/taskListState';
import { violations, CONTRACT } from './support/structure';

const row = (o: Partial<TaskRow> = {}): TaskRow => ({
  id: 't1', title: '不具合を直す', prompt: 'p', kind: '不具合修正', agentKind: 'claude', model: 'sonnet', baseBranch: 'main', workspaceId: 'w1',
  status: 'active', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', state: 'working', ...o,
});
const rows = [
  row({ id: 'a', title: '作業中のタスク', state: 'working' }),
  row({ id: 'b', title: '要対応のタスク', state: 'attention', attentionReason: 'コマンドの許可待ち', agentKind: 'gemini', model: 'gemini-2.5-flash' }),
  row({ id: 'c', title: '競合のタスク', status: 'conflict', state: 'stopped' }),
  row({ id: 'd', title: '完了のタスク', state: 'done', status: 'completed', changes: { files: 3, added: 42, deleted: 11 }, verifyResult: { ok: true, output: '', at: '' } }),
  row({ id: 'e', title: '破棄のタスク', state: 'stopped', status: 'discarded' }),
];
const labels: Record<string, string> = { claude: 'Claude Code', gemini: 'Gemini CLI' };
const composer = createElement(Composer, {
  draft: { prompt: '', kind: '不具合修正', agentKind: 'claude', model: 'sonnet', baseBranch: 'main', verifyCommand: 'npm test' },
  kindInferred: true,
  choices: { usable: [{ agentKind: 'claude', label: 'Claude Code', model: 'sonnet', modelLabel: 'sonnet', count: null, passRate: null, avgCost: null, insufficient: false, recommended: true }], unusable: [] },
  kinds: ['不具合修正'], branches: ['main'], verifyCommands: ['npm test'], busy: false, running: 1, limit: 4, openMenu: null,
  onChange: () => {}, onMenu: () => {}, onStart: () => {},
});
const home = (o: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(HomeView, { tasks: rows, now: Date.parse('2026-01-01T00:10:00Z'), agentLabel: (k: string) => labels[k] ?? k, composer, ...o } as never));

describe('ホーム', () => {
  test('状態7種のグループ見出し（件数つき）と行が並ぶ', () => {
    expect(groupTasks(rows).map((g) => [g.state, g.items.length])).toEqual([['attention', 1], ['conflict', 1], ['working', 1], ['done', 1], ['discarded', 1]]);
    expect(statusKeyOf(rows[2])).toBe('conflict');
    expect(statusKeyOf(rows[4])).toBe('discarded');
    const h = home();
    expect((h.match(/class="group-head/g) ?? []).length).toBe(5);
    expect(h).toMatch(/class="gcount num">1</);
    for (const l of ['要対応', '競合', '作業中', '完了', 'Discard 済み']) expect(h).toContain(l);
    expect(h).toContain('href="/tasks/b"');
    expect(taskHref('a/b')).toBe('/tasks/a%2Fb');
  });
  test('行は固定列（状態｜題名と理由｜種類｜Agent · モデル｜Diff｜検証｜経過｜費用）で、Agent は表示名', () => {
    const h = home();
    expect(h).toContain('class="list-head"');
    for (const c of ['題名', '種類', 'Agent · モデル', 'Diff', '検証', '経過', '費用']) expect(h).toContain(`>${c}<`);
    expect(h).toMatch(/<span class="cell agent"[^>]*>[\s\S]*?<b>Gemini CLI<\/b><span class="agent-model"><span class="agent-sep">· <\/span>gemini-2.5-flash<\/span><\/span>/);
    expect(h).toContain('コマンドの許可待ち');
    expect(h).toContain('+42');
    expect(h).toContain('合格');
  });
  test('Agent · モデル列は 200px で、はみ出しても切らない（36px 行・貼り付く見出し）', () => {
    const css = readFileSync('src/web/styles.css', 'utf8');
    expect(css).toMatch(/\.row \{[^}]*grid-template-columns: 20px minmax\(0, 1fr\) 96px 200px/);
    expect(css).toMatch(/--row-h: 36px/);
    // 旧ダッシュボードのカード用の .cell（背景・枠・余白）を、一覧の行のセルに当てない
    expect(css).not.toMatch(/^\.cell \{/m);
    expect(css).toMatch(/\.group-head \{[^}]*position: sticky/);
    expect(css).toMatch(/\.row \.cell\.agent \{[^}]*overflow: visible[^}]*text-overflow: clip/);
  });
  test('絞り込み（すべて/進行中/完了・Agent・種類・題名）', () => {
    expect(filterTasks(rows, { state: 'all' }).length).toBe(5);
    expect(filterTasks(rows, { state: 'active' }).map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(filterTasks(rows, { state: 'done' }).map((t) => t.id)).toEqual(['d']);
    expect(filterTasks(rows, { agentKind: 'gemini' }).map((t) => t.id)).toEqual(['b']);
    expect(filterTasks(rows, { text: '競合' }).map((t) => t.id)).toEqual(['c']);
    const h = home();
    expect(h).toContain('aria-pressed="true"');
    expect(h).toContain('role="radiogroup"');
  });
  test('下の帯にキーのヒント、新しい行は row new', () => {
    const h = home({ newIds: ['a'] });
    expect(h).toContain('class="list-foot"');
    for (const t of ['移動', '開く', '指示を書く', '絞り込み', 'コマンド']) expect(h).toContain(t);
    expect(h).toMatch(/class="row new"[^>]*href="\/tasks\/a"/);
  });
  test('理由が長くても題名は切れない（理由のほうが縮む）', () => {
    const css = readFileSync('src/web/styles.css', 'utf8');
    expect(css).toMatch(/\.row \.title \.t \{[^}]*flex: 0 1 auto/);
    expect(css).toMatch(/\.row \.title \.reason \{[^}]*min-width: 0/);
    const h = home({ tasks: [row({ id: 'z', title: '題名そのまま', state: 'attention', attentionReason: 'あ'.repeat(200) })] });
    expect(h).toContain('<span class="t" title="題名そのまま">題名そのまま</span>');
  });
  test('選択中の行に selected が付く', () => {
    expect(home({ selectedId: 'b' })).toMatch(/class="row selected"[^>]*href="\/tasks\/b"/);
  });
  test('承認待ちのとき入力欄の前に帯が出る', () => {
    expect(home({ pendingApproval: true })).toContain('class="band approval"');
    expect(home()).not.toContain('band approval');
  });
  test('構造の約束（ホーム）', () => {
    const page = `<div class="app"><aside class="sidebar"></aside><main class="main">${home()}</main></div>`;
    expect(violations(page, CONTRACT['Tasks'])).toEqual([]);
    // 見本 HTML にも同じ約束が当たる
    expect(violations(readFileSync('docs/design/mockups/home.html', 'utf8'), CONTRACT['Tasks'])).toEqual([]);
  });
  test('承認帯のボタンでダイアログが開く', () => {
    const onReview = vi.fn();
    const tree = ApprovalBand({ onReview }) as ReactElement<{ children: ReactNode[] }>;
    const acts = (tree.props.children as ReactElement<{ children: ReactElement<{ onClick: () => void }> }>[]).find((c) => c && (c.props as { className?: string }).className === 'acts')!;
    acts.props.children.props.onClick();
    expect(onReview).toHaveBeenCalledTimes(1);
    expect(renderToStaticMarkup(createElement(ApprovalBand, { onReview }))).toContain('内容を見て承認');
  });
});

describe('T6: 幅 1200 未満の行と完了の畳み', () => {
  const css = readFileSync('src/web/styles.css', 'utf8');
  const narrow = css.slice(css.indexOf('@media (max-width: 1199px) {'));
  test('1199 以下は種類の列だけ隠し、Diff・検証・経過・費用は残す（列見出しも 1 段。r10-#10）', () => {
    expect(narrow).toMatch(/\.row \.c-kind, \.list-head \.c-kind \{ display: none; \}/);
    expect(narrow).not.toMatch(/\.c-verify[^{]*\{ display: none/);
    expect(narrow).toMatch(/\.row, \.list-head \{ grid-template-columns: 20px minmax\(240px, 1fr\) 168px 96px 80px 56px 64px; \}/);
    expect(narrow).not.toMatch(/\.c-diff[^{]*\{ display: none/);
    expect(css).toMatch(/\.list-head > span \{[^}]*white-space: nowrap/);
    const h = home();
    expect(h).toContain('class="c-verify">検証<');
    expect((h.match(/class="cell[^"]*c-verify/g) ?? []).length).toBe(rows.length - 1); // Discard 済みは既定で畳まれる
  });
  test('行は 36px で折り返さない', () => {
    expect(css).toMatch(/\.row \.cell \{[^}]*white-space: nowrap/);
    expect(css).toMatch(/--row-h: 36px/);
  });
  test('完了は直近 5 件だけ出し、残りは「もっと見る」で畳む', () => {
    const many = Array.from({ length: 8 }, (_, i) => row({ id: `d${i}`, title: `完了${i}`, state: 'done', status: 'completed' }));
    const h = home({ tasks: many });
    expect((h.match(/class="row/g) ?? []).length).toBe(5);
    expect(h).toContain('もっと見る');
    expect(home()).not.toContain('もっと見る');
  });
});

describe('初回の案内', () => {
  test('使える Agent が0のとき、入力欄の代わりに first-run が出る', () => {
    const none = home({ composer: null, firstRun: createElement(FirstRun, { agents: [], onRescan: () => {}, onRun: () => {} }) });
    expect(none).toContain('class="first-run"');
    expect(none).toContain('使える Agent がまだありません');
    expect(none).not.toContain('class="composer');
    expect(home()).not.toContain('first-run');
  });
  test('first-run の構造と未導入のコマンド', () => {
    const agents = [
      { id: 'claude', label: 'Claude Code', status: 'not-installed', statusLabel: '未導入', installCommand: 'npm install -g @anthropic-ai/claude-code' },
      { id: 'codex', label: 'Codex CLI', status: 'not-installed', statusLabel: '未導入', installCommand: 'npm install -g @openai/codex' },
    ] as never;
    const h = renderToStaticMarkup(createElement(FirstRun, { agents, onRescan: () => {}, onRun: () => {} }));
    expect(violations(h, [{ selector: '.first-run > h2 + p + .setup-list > .setup-row > .cmd', min: 2 }])).toEqual([]);
    expect(h).toContain('npm install -g @openai/codex');
    expect(h).toContain('再検出');
    expect(h).toContain('href="/settings/agents"');
  });
});

describe('キー操作', () => {
  const k = (key: string, o: Partial<{ metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }> = {}) => ({ key, metaKey: false, ctrlKey: false, shiftKey: false, ...o });
  test('J/K・Enter・C・/ が動く', () => {
    expect(homeKey(k('j'), false)).toBe('next');
    expect(homeKey(k('k'), false)).toBe('prev');
    expect(homeKey(k('Enter'), false)).toBe('open');
    expect(homeKey(k('c'), false)).toBe('compose');
    expect(homeKey(k('/'), false)).toBe('filter');
  });
  test('入力中は 1 文字キーを受けない', () => {
    for (const key of ['j', 'k', 'c', '/', 'Enter']) expect(homeKey(k(key), true)).toBeNull();
  });
  test('状態更新は SSE イベントで反映される', () => {
    expect(shouldReloadTasks({ type: 'agent-state', data: { id: 'a', state: 'idle' } })).toBe(true);
  });
});

describe('T7: 一覧の途中費用', () => {
  const live = { cost: { amount: 2.25, currency: 'USD' } };
  test('入力待ちの API cost $2.25 が一覧に出る', () => {
    expect(home({ tasks: [row({ id: 'w', state: 'waiting', ...live } as never)] })).toContain('$2.25');
  });
  test('今日の費用は途中 cost を含む', async () => {
    const { todayCost } = await import('../src/web/sidebarState');
    expect(todayCost([row({ createdAt: new Date().toISOString(), ...live } as never)])).toBeCloseTo(2.25);
  });
});

describe('T7: ⌘K の並び・印・見出し、既定モデル、/ の Esc', () => {
  test('r4-#5: ⌘K のタスクは状態順（要対応→競合→入力待ち→作業中→停止）', async () => {
    const { paletteItems } = await import('../src/web/components/CommandPalette');
    const ts = [
      row({ id: 'w', title: 'w', state: 'working' }),
      row({ id: 's', title: 's', state: 'stopped' }),
      row({ id: 'c', title: 'c', status: 'conflict', state: 'stopped' }),
      row({ id: 'a', title: 'a', state: 'attention' }),
      row({ id: 'i', title: 'i', state: 'waiting' }),
    ];
    expect(paletteItems(ts, '').filter((i) => i.group === 'タスク').map((i) => i.key)).toEqual(['a', 'c', 'i', 'w', 's']);
  });
  test('r4-#5: ⌘K の行に状態の印、「操作」「タスク」の見出し、Settings を開く', async () => {
    const { CommandPalette, paletteItems } = await import('../src/web/components/CommandPalette');
    expect(paletteItems([], '').map((i) => i.label)).toContain('Settings を開く');
    const h = renderToStaticMarkup(createElement(CommandPalette, { tasks: rows, onClose: () => {}, onPick: () => {} }));
    expect(h).toContain('data-testid="cmdk-heading"');
    expect(h).toMatch(/>操作</);
    expect(h).toMatch(/>タスク</);
    expect(h).toContain('data-task-status');
  });
  test('r10-#10: 推奨の無い種類の既定は入力単価が低いモデル', async () => {
    const { pickAgent } = await import('../src/web/composeState');
    const c = (model: string, inputPrice: number | null) => ({ agentKind: 'claude', label: 'C', model, modelLabel: model, count: null, passRate: null, avgCost: null, insufficient: false, recommended: false, inputPrice });
    expect(pickAgent({ usable: [c('opus', 15), c('sonnet', 3), c('haiku', 1)] }, null)?.model).toBe('haiku');
    expect(pickAgent({ usable: [c('opus', null), c('sonnet', 3)] }, null)?.model).toBe('sonnet');
    expect(pickAgent({ usable: [c('opus', null), c('sonnet', null)] }, null)?.model).toBe('opus');
  });
  test('r10-#10: / の絞り込み欄は Esc で閉じる', async () => {
    const { searchKeyAction } = await import('../src/web/taskListState');
    expect(searchKeyAction('Escape')).toBe('close');
    expect(searchKeyAction('a')).toBeNull();
  });
  test('r10-#10: 1024 幅でも検証の列を畳まない', () => {
    const css = readFileSync('src/web/styles.css', 'utf8');
    expect(css).not.toMatch(/\.row \.c-verify, \.list-head \.c-verify \{ display: none/);
  });
});

describe('第5版Q4 T2: 検証の列', () => {
  test('古い検証は列に「古い」だけを出し、詳しい文は title に置く', () => {
    const h = home({ tasks: [row({ id: 's', state: 'done', status: 'completed', verifyFreshness: 'stale', verifyResult: { ok: true, output: '', at: '' } })] });
    const cell = h.match(/<span[^>]*data-testid="verify-stale"[^>]*>[\s\S]*?<\/span>/)?.[0] ?? '';
    expect(cell).toMatch(/title="[^"]*コードが変わった[^"]*"/);
    expect(cell.replace(/<[^>]*>/g, '')).toBe('古い');
    expect(h).not.toContain('古い（再実行が必要）');
  });
});
