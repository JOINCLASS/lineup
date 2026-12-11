import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
import { ConfigTrustView } from '../src/web/components/ConfigTrustDialog';
import { approveTrust, needsApproval, rejectTrust } from '../src/web/configTrustState';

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
