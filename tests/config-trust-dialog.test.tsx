import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
import { ConfigTrustView, TokenPersistView } from '../src/web/components/ConfigTrustDialog';
import { ApprovalBanner } from '../src/web/components/ApprovalBanner';
import { SettingsDialog } from '../src/web/components/SettingsDialog';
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

  test('verifyCommands・models・price などのタスク設定が表示される', () => {
    const content = JSON.stringify({
      verifyCommands: ['npm test'],
      models: [{ agentKind: 'claude', model: 'sonnet', price: { input: 3, output: 15 } }],
    });
    const html = renderToStaticMarkup(createElement(ConfigTrustView, { status: { ...pending, content }, onApprove() {}, onReject() {} }));
    expect(html).toContain('verifyCommands');
    expect(html).toContain('npm test');
    expect(html).toContain('models');
    expect(html).toContain('sonnet');
    expect(html).toContain('price');
    expect(html).toContain('&quot;input&quot;:3');
  });

  test('models は 1 件 1 行で整形され、はみ出さない', () => {
    const content = JSON.stringify({ models: [{ agentKind: 'claude', model: 'sonnet', price: { input: 3, output: 15 } }, { agentKind: 'gemini', model: 'gemini-2.5-pro' }] });
    const html = renderToStaticMarkup(createElement(ConfigTrustView, { status: { ...pending, content }, onApprove() {}, onReject() {} }));
    expect(html).toContain('class="config-trust-models"');
    expect(html).toContain('gemini-2.5-pro');
    expect(html).not.toContain('&quot;model&quot;:&quot;sonnet&quot;,&quot;price&quot;');
    const css = readFileSync('src/web/styles.css', 'utf8');
    expect(css).toMatch(/\.config-trust-setting pre[^{]*\{[^}]*white-space: pre-wrap/);
    expect(css).toMatch(/\.config-trust-setting pre[^{]*\{[^}]*overflow-wrap: anywhere/);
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
  const api = { configTrust: async () => pending } as never;

  function findEl(node: ReactNode, pred: (e: ReactElement<Record<string, unknown>>) => boolean): ReactElement<Record<string, unknown>> | null {
    if (!isValidElement(node)) return null;
    const el = node as ReactElement<Record<string, unknown>>;
    if (pred(el)) return el;
    for (const k of ([] as ReactNode[]).concat((el.props.children as ReactNode) ?? [])) {
      const r = findEl(k, pred);
      if (r) return r;
    }
    return null;
  }

  test('帯にボタンが出て、押すと onReview が呼ばれる', () => {
    expect(renderToStaticMarkup(createElement(ApprovalBanner, { onReview() {} }))).toContain(label);
    expect(renderToStaticMarkup(createElement(ApprovalBanner, {}))).not.toContain(label);
    const onReview = vi.fn();
    findButton(ApprovalBanner({ onReview }), label)!.props.onClick!();
    expect(onReview).toHaveBeenCalledTimes(1);
  });

  test('Settings の承認帯のボタンでダイアログが開く', () => {
    const onReview = vi.fn();
    const screen = SettingsDialog({ api, open: true, onClose() {}, pendingApproval: true, onReviewApproval: onReview });
    const banner = findEl(screen, (e) => e.type === ApprovalBanner);
    expect(banner).not.toBeNull();
    expect(banner!.props.onReview).toBe(onReview);
    const none = SettingsDialog({ api, open: true, onClose() {}, pendingApproval: false, onReviewApproval: onReview });
    expect(findEl(none, (e) => e.type === ApprovalBanner)).toBeNull();
  });

  test('ダイアログに verifyCommands・models・price・agents の4項目が表示される', () => {
    const content = JSON.stringify({ verifyCommands: ['npm test'], models: [{ agentKind: 'claude', model: 'sonnet', price: { input: 3, output: 15 } }] });
    const html = renderToStaticMarkup(createElement(ConfigTrustView, { status: { ...pending, content }, onApprove() {}, onReject() {} }));
    for (const k of ['verifyCommands', 'models', 'price', 'agents']) expect(html).toContain(k);
  });

  test('承認後に帯が消える', async () => {
    const f = vi.fn(async () => json({ ...pending, approved: true }));
    const after = await approveTrust(createApi(f as unknown as typeof fetch), pending);
    expect(needsApproval(after)).toBe(false);
    expect(renderToStaticMarkup(createElement(SettingsDialog, { api, open: true, onClose() {}, pendingApproval: needsApproval(after) }))).not.toContain('banner approval');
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
import { readFileSync } from 'node:fs';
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
    expect(parseRoute('/settings/agents', '')).toEqual({ page: 'settings-agents' });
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
