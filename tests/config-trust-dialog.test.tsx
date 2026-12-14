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
  const el = node as ReactElement<{ onClick?: () => void; children?: ReactNode }>;
  const kids = ([] as ReactNode[]).concat(el.props.children ?? []);
  if (el.type === 'button' && kids.join('') === label) return el;
  for (const k of kids) {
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
    expect(html).toContain('承認');
    expect(html).toContain('拒否');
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

  test('承認ボタンで承認 API が呼ばれダイアログが閉じる', async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit) => json({ ...pending, approved: true }));
    const api = createApi(f as unknown as typeof fetch);
    const onClose = vi.fn();
    const view = ConfigTrustView({ status: pending, onApprove: () => void approveTrust(api, pending).then(onClose), onReject: () => rejectTrust(onClose) });
    findButton(view, '承認')!.props.onClick!();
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
    findButton(view, '拒否')!.props.onClick!();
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
