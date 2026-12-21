import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
import { ConfigTrustView, TokenPersistView } from '../src/web/components/ConfigTrustDialog';
import { ApprovalBanner } from '../src/web/components/ApprovalBanner';
import { SettingsNav, SettingsScreen } from '../src/web/components/SettingsScreen';
import { agentsBadgeCount, showApprovalBand, trustChanges } from '../src/web/settingsState';
import { approveTrust, needsApproval, rejectTrust, setTokenPersist } from '../src/web/configTrustState';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const pending = {
  required: true,
  approved: false,
  hash: 'h1',
  content: '{}',
  agents: [
    { id: 'foo', command: 'foo-cli', args: ['--yes'] },
    { id: 'bar', command: 'bar-cli', args: [] as string[] },
  ],
};

function findButton(node: ReactNode, label: string): ReactElement<{ onClick?: () => void }> | null {
  if (!isValidElement(node)) return null;
  const el = node as ReactElement<{ onClick?: () => void; children?: ReactNode; footer?: ReactNode }>;
  const kids = ([] as ReactNode[]).concat(el.props.children ?? []);
  const text = kids.filter((k) => typeof k === 'string').join('');
  if (el.type === 'button' && text === label) return el;
  for (const k of [...kids, el.props.footer].flat(Infinity as 1)) {
    const r = findButton(k, label);
    if (r) return r;
  }
  return null;
}

describe('設定承認ダイアログ', () => {
  test('未承認の設定があるときコマンド一覧が表示される', () => {
    expect(needsApproval(pending)).toBe(true);
    const html = renderToStaticMarkup(createElement(ConfigTrustView, { status: pending, onApprove() {}, onReject() {} }));
    expect(html).toContain('foo-cli --yes');
    expect(html).toContain('bar-cli');
    expect(html).toContain('承認する');
    expect(html).toContain('キャンセル');
  });

  test('変更の一覧に検証コマンド・モデル・単価が出る。鍵名と JSON は出さない', () => {
    const content = JSON.stringify({
      verifyCommands: ['npm test'],
      models: [{ agentKind: 'claude', model: 'sonnet', price: { input: 3, output: 15 } }, { agentKind: 'gemini', model: 'gemini-2.5-pro' }],
    });
    const html = renderToStaticMarkup(createElement(ConfigTrustView, { status: { ...pending, content }, onApprove() {}, onReject() {} }));
    expect(html).toContain('変更の一覧');
    expect(html).toContain('npm test');
    expect(html).toContain('sonnet');
    expect(html).toContain('gemini-2.5-pro');
    for (const k of ['verifyCommands', 'models', 'price', 'agentKind', 'agents', '&quot;']) expect(html, k).not.toContain(k);
    expect(html).not.toMatch(/[{}]/);
    expect(html).toContain('href="/settings/config-files"');
    expect(trustChanges({ ...pending, content }).flatMap((g) => g.rows).length).toBeGreaterThanOrEqual(5);
  });
  test('承認後に入力欄の「Agent n / 上限」が再読み込みなしで更新される', async () => {
    const { reloadLimit } = await import('../src/web/configTrustState');
    const api = { taskOptions: async () => ({ maxConcurrentTasks: 8 }) } as never;
    const set = vi.fn();
    await reloadLimit(api, set);
    expect(set).toHaveBeenCalledWith(8);
    expect(readFileSync('src/web/main.tsx', 'utf8')).toContain('reloadLimit(api, setLimit)');
  });

  test('承認ボタンで承認 API が呼ばれダイアログが閉じる', async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit) => json({ ...pending, approved: true }));
    const api = createApi(f as unknown as typeof fetch);
    const onClose = vi.fn();
    const view = ConfigTrustView({ status: pending, onApprove: () => void approveTrust(api, pending).then(onClose), onReject: () => rejectTrust(onClose) });
    findButton(view, '承認する')!.props.onClick!();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0];
    expect(url).toContain('/api/config-trust');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({ hash: 'h1' });
  });

  test('拒否ボタンで承認 API は呼ばれずダイアログが閉じる', () => {
    const f = vi.fn();
    const onClose = vi.fn();
    const view = ConfigTrustView({ status: pending, onApprove: () => void approveTrust(createApi(f as unknown as typeof fetch), pending), onReject: () => rejectTrust(onClose) });
    findButton(view, 'キャンセル')!.props.onClick!();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(f).not.toHaveBeenCalled();
  });

  test('承認済み・承認不要ならダイアログは出ない', () => {
    expect(needsApproval({ ...pending, approved: true })).toBe(false);
    expect(needsApproval({ ...pending, required: false })).toBe(false);
    expect(renderToStaticMarkup(createElement(ConfigTrustView, { status: { ...pending, approved: true }, onApprove() {}, onReject() {} }))).toBe('');
  });
});

describe('承認帯の「内容を見て承認」ボタン', () => {
  const label = '内容を見て承認';

  test('帯にボタンが出て、押すと onReview が呼ばれる', () => {
    expect(renderToStaticMarkup(createElement(ApprovalBanner, { onReview() {} }))).toContain(label);
    expect(renderToStaticMarkup(createElement(ApprovalBanner, {}))).not.toContain(label);
    const onReview = vi.fn();
    findButton(ApprovalBanner({ onReview }), label)!.props.onClick!();
    expect(onReview).toHaveBeenCalledTimes(1);
  });

  test('Settings › 設定ファイルの本文に同じ「内容を見て承認」がある（承認待ちのときだけ）', () => {
    const api = { settings: async () => ({ persistToken: true }), taskOptions: async () => ({ maxConcurrentTasks: 4 }) } as never;
    const render = (pendingApproval: boolean) =>
      renderToStaticMarkup(createElement(SettingsScreen, { api, section: 'config-files', tasks: [], workspaces: [], go() {}, pendingApproval, onReviewApproval() {} }));
    expect(render(true)).toContain(label);
    expect(render(false)).not.toContain(label);
  });

  test('承認後に左の区分の丸が消える', async () => {
    const f = vi.fn(async () => json({ ...pending, approved: true }));
    const after = await approveTrust(createApi(f as unknown as typeof fetch), pending);
    expect(needsApproval(after)).toBe(false);
    expect(renderToStaticMarkup(createElement(SettingsNav, { section: 'general', agentsCount: 0, pendingApproval: needsApproval(after) }))).not.toContain('count-pill');
  });
});

describe('トークン保存の切り替え', () => {
  const onChange = () => {};
  test('切り替え項目が表示され既定は保存', () => {
    const html = renderToStaticMarkup(createElement(TokenPersistView, { persistToken: true, onChange }));
    expect(html).toContain('トークンを保存する');
    expect(html).toMatch(/checked/);
    expect(renderToStaticMarkup(createElement(TokenPersistView, { persistToken: false, onChange }))).not.toMatch(/checked/);
  });

  test('切り替えると設定 API に保存の有無が送られる', async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit) => json({ persistToken: false }));
    const api = createApi(f as unknown as typeof fetch);
    expect(await setTokenPersist(api, false)).toBe(false);
    const [url, init] = f.mock.calls[0];
    expect(url).toContain('/api/settings');
    expect(init?.method).toBe('PUT');
    expect(JSON.parse(String(init?.body))).toEqual({ persistToken: false });
  });

  test('トークンの値が画面に表示されない', () => {
    const props = { persistToken: true, onChange, token: 'secret-abc' };
    expect(renderToStaticMarkup(createElement(TokenPersistView, props))).not.toContain('secret-abc');
  });
});

// ---- T7: Settings › Agents と承認ダイアログの3つの入口 ----
import { existsSync, readFileSync } from 'node:fs';
import { AgentsView } from '../src/web/components/AgentsView';
import { Sidebar } from '../src/web/components/Sidebar';
import { paletteItems } from '../src/web/components/CommandPalette';
import { copyCommand, runInNewTerminal, agentSteps } from '../src/web/agentsState';
import { parseRoute } from '../src/web/route';
import type { AgentDetection } from '../src/web/types';

const det = (id: string, status: AgentDetection['status'], statusLabel: string, extra: Partial<AgentDetection> = {}): AgentDetection => ({
  id, label: id, command: id, path: status === 'not-installed' ? null : `/bin/${id}`, version: '1.0.0', status, statusLabel, installCommand: null, ...extra,
});
const four = [
  det('claude', 'available', '使える'),
  det('codex', 'login-required', 'ログインが必要'),
  det('aider', 'unknown', '不明', { version: null }),
  det('ollama', 'not-installed', '未導入', { path: null, version: null }),
];
const noop = () => {};

/** data-xxx 属性を持つ要素を集める */
function collect(node: ReactNode, attr: string, out: Array<ReactElement<Record<string, unknown>>> = []) {
  if (!isValidElement(node)) return out;
  const e = node as ReactElement<Record<string, unknown>>;
  // 状態を持たない部品（AgentItem など）は中身を展開して探す。状態を持つ部品（RepoSwitch など）は描画の外では呼べないので飛ばす
  if (typeof e.type === 'function') {
    try {
      return collect((e.type as (p: unknown) => ReactNode)(e.props), attr, out);
    } catch {
      return out;
    }
  }
  if (e.props[attr]) out.push(e);
  for (const k of ([] as ReactNode[]).concat((e.props.children as ReactNode) ?? []).flat(Infinity as 1)) collect(k, attr, out);
  return out;
}

describe('Agents 画面', () => {
  test('4状態（使える・ログインが必要・不明・未導入）が表示される', () => {
    const html = renderToStaticMarkup(createElement(AgentsView, { agents: four, onRescan: noop, onCopy: noop, onRun: noop }));
    for (const s of ['使える', 'ログインが必要', '不明', '未導入', '再検出']) expect(html).toContain(s);
    expect(html).toContain('/bin/claude');
    expect(html).toContain('codex login');
    expect(html).toContain('brew install ollama');
  });

  test('コピーでコマンドがクリップボードに入る', async () => {
    const writeText = vi.fn(async () => {});
    await copyCommand({ writeText }, 'codex login');
    expect(writeText).toHaveBeenCalledWith('codex login');
  });

  test('Terminal で実行は新しい Terminal を開き Enter 以外を自動送信しない', async () => {
    const sent: string[] = [];
    const api = { addTerminal: vi.fn(async () => ({ id: 't1', workspaceId: 'w1', pid: 1 })) };
    const socket = { send: (d: string) => sent.push(d), close() {}, onopen: null as null | (() => void) };
    await runInNewTerminal({ api, openSocket: () => socket }, 'w1', 'codex login');
    socket.onopen!();
    expect(api.addTerminal).toHaveBeenCalledWith('w1');
    const typed = sent.map((s) => (JSON.parse(s) as { type: string; data?: string }).data ?? '').join('');
    expect(typed).toBe('codex login\r');
  });

  test('「Terminal で実行」ボタンは固定のコマンドで onRun を呼ぶ', () => {
    const onRun = vi.fn();
    const view = AgentsView({ agents: [four[1]], onRescan: noop, onCopy: noop, onRun });
    const btns = collect(view, 'data-run');
    expect(btns.length).toBeGreaterThan(0);
    (btns[0].props.onClick as () => void)();
    expect(onRun).toHaveBeenCalledWith('codex login');
    expect(agentSteps(four[1]).map((s) => s.command)).toContain('codex login');
  });

  test('再検出で表示が更新される', () => {
    const onRescan = vi.fn();
    const view = AgentsView({ agents: four, onRescan, onCopy: noop, onRun: noop });
    (collect(view, 'data-rescan')[0].props.onClick as () => void)();
    expect(onRescan).toHaveBeenCalledTimes(1);
    const after = renderToStaticMarkup(createElement(AgentsView, { agents: [det('codex', 'available', '使える')], onRescan, onCopy: noop, onRun: noop }));
    expect(after).not.toContain('ログインが必要');
    expect(after).toContain('使える');
  });

  test('/settings/agents がルートになる', () => {
    expect(parseRoute('/settings/agents', '')).toEqual({ page: 'settings', section: 'agents' });
  });

  test('コマンドの確認日がコードコメントにある', () => {
    const src = readFileSync('src/web/agentsState.ts', 'utf8');
    expect(src).toMatch(/\/\/.*確認日: 20\d\d-\d\d-\d\d/);
  });
});

describe('承認ダイアログの3つの入口', () => {
  test('ダイアログは見本どおり「承認する」「キャンセル」を持つ', () => {
    const html = renderToStaticMarkup(createElement(ConfigTrustView, { status: pending, onApprove() {}, onReject() {} }));
    expect(html).toContain('設定ファイルの変更を承認しますか');
    expect(html).toContain('承認する');
    expect(html).toContain('キャンセル');
    expect(html).toContain('dialog wide');
  });

  test('承認待ちの帯から開く', () => {
    expect(renderToStaticMarkup(createElement(ApprovalBanner, { onReview() {} }))).toContain('内容を見て承認');
  });

  test('帯の文言は動作に合わせる（変わったものだけ止まり、ほかは前回承認のまま）', () => {
    const html = renderToStaticMarkup(createElement(ApprovalBanner, { hasPrevious: true }));
    expect(html).toContain('変わった Agent・モデル・検証コマンドだけ使えません');
    expect(html).toContain('前回承認した設定のまま');
    expect(html).not.toContain('増えた');
  });

  test('左の欄の「設定の承認待ち」から開く', () => {
    const onReviewApproval = vi.fn();
    const props = { pendingApproval: true, onReviewApproval };
    expect(renderToStaticMarkup(createElement(Sidebar, props))).toContain('設定の承認待ち');
    expect(renderToStaticMarkup(createElement(Sidebar, {}))).not.toContain('設定の承認待ち');
    const btn = collect(Sidebar(props), 'data-approve')[0];
    (btn.props.onClick as () => void)();
    expect(onReviewApproval).toHaveBeenCalledTimes(1);
  });

  test('⌘K に「設定を承認」が出る（承認待ちのときだけ）', () => {
    expect(paletteItems([], '承認', true).map((i) => i.action)).toContain('approve');
    expect(paletteItems([], '承認', false).map((i) => i.action)).not.toContain('approve');
  });

  test('承認・拒否が動く', async () => {
    const f = vi.fn(async () => json({ ...pending, approved: true }));
    const after = await approveTrust(createApi(f as unknown as typeof fetch), pending);
    expect(needsApproval(after)).toBe(false);
    const close = vi.fn();
    rejectTrust(close);
    expect(close).toHaveBeenCalled();
  });
});

describe("版の表示", () => {
  test("警告つきの --version でも版の語だけを1行で出す", async () => {
    const { shortVersion } = await import("../src/web/components/AgentsView");
    expect(shortVersion("Warning: could not connect to a running Ollama instance\nclient version is 0.5.1")).toBe("0.5.1");
    expect(shortVersion(null)).toBeNull();
  });
});

// ---- T6: Settings 5区分と承認の帯 ----
describe('Settings 5区分', () => {
  const sections = ['general', 'agents', 'tasks', 'config-files', 'keys'] as const;
  const api = { settings: async () => ({ persistToken: true }), taskOptions: async () => ({ maxConcurrentTasks: 4 }) } as never;
  test('5 区分が各 URL でルートになる（/settings は一般、旧 /settings/config も設定ファイル）', () => {
    for (const x of sections) expect(parseRoute(`/settings/${x}`, '')).toEqual({ page: 'settings', section: x });
    expect(parseRoute('/settings', '')).toEqual({ page: 'settings', section: 'general' });
    expect(parseRoute('/settings/config', '')).toEqual({ page: 'settings', section: 'config-files' });
  });
  test('各区分の画面が出て、左の区分に 5 つのリンクと現在地がある', () => {
    for (const x of sections) {
      const html = renderToStaticMarkup(createElement(SettingsScreen, { api, section: x, tasks: [], workspaces: [], go() {}, pendingApproval: false, onReviewApproval() {} }));
      expect(html, x).toContain('class="subnav"');
      for (const href of sections) expect(html).toContain(`href="/settings/${href}"`);
      expect(html.match(/aria-current="page"/g)).toHaveLength(1);
      expect(html).toContain(`href="/settings/${x}" aria-current="page"`);
    }
  });
  test('旧設定ダイアログが存在しない', () => {
    expect(existsSync('src/web/components/SettingsDialog.tsx')).toBe(false);
    for (const f of ['src/web/main.tsx', 'src/web/components/WorkspaceView.tsx']) expect(readFileSync(f, 'utf8')).not.toContain('SettingsDialog');
  });
  test('Agents の数の丸は「ログインが必要」と「不明」だけを数える', () => {
    expect(agentsBadgeCount(four)).toBe(2);
    expect(agentsBadgeCount([four[0], four[3]])).toBe(0);
    const on = renderToStaticMarkup(createElement(SettingsNav, { section: 'general', agentsCount: 2, pendingApproval: false }));
    expect(on).toMatch(/Agents<span class="count-pill attn num"[^>]*>2<\/span>/);
    expect(renderToStaticMarkup(createElement(SettingsNav, { section: 'general', agentsCount: 0, pendingApproval: false }))).not.toContain('count-pill');
    expect(renderToStaticMarkup(createElement(SettingsNav, { section: 'general', agentsCount: 0, pendingApproval: true }))).toMatch(/設定ファイル<span class="count-pill[^>]*>1<\/span>/);
  });
  test('⌘, が settings の合図になり、/settings/general へ移る', async () => {
    const { appKey } = await import('../src/web/appKeys');
    const e = (key: string, metaKey: boolean) => ({ key, metaKey, ctrlKey: false, shiftKey: false });
    expect(appKey(e(',', true), false)).toBe('settings');
    expect(appKey(e(',', true), true)).toBe('settings');
    expect(appKey(e(',', false), false)).toBeNull();
    expect(readFileSync('src/web/main.tsx', 'utf8')).toContain("'/settings/general'");
  });
});

describe('承認待ちの帯の出る画面', () => {
  test('設定ファイルの区分とタスク画面（タスクの帯がある）では出さず、ほかの画面では出る', () => {
    expect(showApprovalBand({ page: 'settings', section: 'config-files' }, true)).toBe(false);
    expect(showApprovalBand({ page: 'task', id: 'a' }, true)).toBe(false);
    for (const r of [{ page: 'stats' }, { page: 'workspaces' }, { page: 'settings', section: 'general' }, { page: 'workspace', id: 'w' }] as const) expect(showApprovalBand(r, true), r.page).toBe(true);
    expect(showApprovalBand({ page: 'stats' }, false)).toBe(false);
  });
});

describe('T7: 承認ダイアログのコマンドと Agent の絶対パス', () => {
  const css = readFileSync('src/web/styles.css', 'utf8');
  const rule = (sel: string) => css.split('\n').filter((l) => l.startsWith(sel + ' {')).join('\n');
  test('r10-#10: 承認ダイアログのコマンドは切れずに折り返す', () => {
    const r = rule('.change');
    expect(r).not.toMatch(/white-space:\s*nowrap/);
    expect(r).not.toMatch(/overflow:\s*hidden/);
    expect(css).toMatch(/\.change code \{[^}]*overflow-wrap:\s*anywhere/);
  });
  test('r10-#10: Agent のコマンドの絶対パスは省略せず折り返す', () => {
    const html = renderToStaticMarkup(createElement(AgentsView, { agents: four, onRescan: noop, onCopy: noop, onRun: noop }));
    expect(html).toContain('loc-full');
    expect(css).toMatch(/\.agent-facts \.loc-full \{[^}]*overflow-wrap:\s*anywhere/);
    expect(css).toMatch(/\.agent-facts dd \{[^}]*min-width:\s*0/);
  });
});
