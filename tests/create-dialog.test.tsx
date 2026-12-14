import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { Composer } from '../src/web/components/Composer';
import { createApi } from '../src/web/api';
import { CreateWorkspaceView } from '../src/web/components/CreateWorkspaceDialog';
import { approveSetup, loadCreateOptions, submitCreate } from '../src/web/createDialogState';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const routes = () =>
  vi.fn(async (u: string, _i?: RequestInit) => {
    if (u === '/api/repo/branches') return json({ branches: ['develop', 'main'], current: 'main' });
    if (u === '/api/repo') return json({ name: 'r', branch: 'main', path: '/r', warnings: [], setupCommands: 'npm ci\nnpm run build' });
    if (u === '/api/workspaces') return json({ id: 'w1', branch: 'feat/x', setup: { state: 'pending', hash: 'h9', commands: 'echo hi', steps: [] } }, 201);
    if (u === '/api/workspaces/w1/setup/approve') return json({ state: 'running', hash: 'h9', commands: 'echo hi', steps: [] });
    return json({}, 404);
  });
const noop = () => {};

describe('作成ダイアログ', () => {
  test('ブランチ一覧が選択肢に表示され既定は現在ブランチ', async () => {
    const opts = await loadCreateOptions(createApi(routes() as unknown as typeof fetch));
    expect(opts.branches).toEqual(['develop', 'main']);
    expect(opts.baseBranch).toBe('main');
    const html = renderToStaticMarkup(
      createElement(CreateWorkspaceView, { branches: opts.branches, form: { branch: '', baseBranch: opts.baseBranch, setupCommands: opts.setupCommands }, onChange: noop, onSubmit: noop }),
    );
    // 素の select をやめ、Select 部品は今の値を表示し、隠し入力で値を持つ
    expect(html).toContain('role="combobox"');
    expect(html).toMatch(/<span>main<\/span>/);
  });

  test('準備コマンド欄にリポジトリ設定の値が初期表示される', async () => {
    const opts = await loadCreateOptions(createApi(routes() as unknown as typeof fetch));
    expect(opts.setupCommands).toBe('npm ci\nnpm run build');
    const html = renderToStaticMarkup(
      createElement(CreateWorkspaceView, { branches: opts.branches, form: { branch: '', baseBranch: 'main', setupCommands: opts.setupCommands }, onChange: noop, onSubmit: noop }),
    );
    expect(html).toContain('Setup command');
    expect(html).toContain('npm ci\nnpm run build');
  });

  test('送信時に baseBranch と setupCommands が API に渡る', async () => {
    const f = routes();
    await submitCreate(createApi(f as unknown as typeof fetch), { branch: 'feat/x', baseBranch: 'develop', setupCommands: 'echo hi' });
    const call = f.mock.calls.find((c) => c[0] === '/api/workspaces')!;
    expect(call[1]?.method).toBe('POST');
    expect(JSON.parse(String(call[1]?.body))).toEqual({ branch: 'feat/x', baseBranch: 'develop', setupCommands: 'echo hi' });
  });

  test('各入力にラベルがあり縦に並ぶ', async () => {
    const html = renderToStaticMarkup(
      createElement(CreateWorkspaceView, { branches: ['main'], form: { branch: '', baseBranch: 'main', setupCommands: '' }, onChange: noop, onSubmit: noop }),
    );
    expect(html).toContain('<form class="stack-form"');
    const labels = html.match(/<label>[\s\S]*?<\/label>/g) ?? [];
    expect(labels).toHaveLength(3);
    for (const l of labels) expect(l).toMatch(/<(input|textarea)|role="combobox"/);
  });

  test('承認待ちが返ると設定の承認ダイアログが表示され、承認で承認 API が呼ばれる', async () => {
    const f = routes();
    const api = createApi(f as unknown as typeof fetch);
    const r = await submitCreate(api, { branch: 'feat/x', baseBranch: 'main', setupCommands: 'echo hi' });
    expect(r.pending).toEqual({ workspaceId: 'w1', hash: 'h9', commands: 'echo hi' });
    const html = renderToStaticMarkup(
      createElement(CreateWorkspaceView, { branches: ['main'], form: { branch: '', baseBranch: 'main', setupCommands: '' }, pending: r.pending, onChange: noop, onSubmit: noop, onApprove: noop, onReject: noop }),
    );
    expect(html).toContain('設定ファイルの変更を承認しますか');
    expect(html).toContain('echo hi');
    await approveSetup(api, r.pending!);
    const call = f.mock.calls.find((c) => c[0] === '/api/workspaces/w1/setup/approve')!;
    expect(JSON.parse(String(call[1]?.body))).toEqual({ hash: 'h9' });
  });
});

describe('入力欄の承認待ち', () => {
  test('検証の選択に「承認待ち」が出て、押すとダイアログが開く', () => {
    const onReview = vi.fn();
    const props = {
      draft: { prompt: '', kind: '不具合修正', agentKind: 'claude', model: 'sonnet', baseBranch: 'main', verifyCommand: '' },
      kindInferred: true, choices: { usable: [], unusable: [] }, kinds: ['不具合修正'], branches: ['main'], verifyCommands: [], busy: false, running: 0, limit: 4,
      openMenu: null, approvalPending: true, onReviewApproval: onReview, onChange: noop, onMenu: noop, onStart: noop,
    } as never;
    expect(renderToStaticMarkup(createElement(Composer, props))).toContain('検証: 承認待ち');
    const find = (n: unknown): { props: { onClick?: () => void; title?: string } } | null => {
      if (!n || typeof n !== 'object') return null;
      const e = n as { type?: unknown; props?: { children?: unknown; onClick?: unknown } };
      if (e.type === 'button' && e.props?.onClick === onReview) return e as never;
      for (const k of ([] as unknown[]).concat(e.props?.children ?? [])) {
        const r = find(k);
        if (r) return r;
      }
      return null;
    };
    const btn = find(Composer(props));
    expect(btn).not.toBeNull();
    btn!.props.onClick!();
    expect(onReview).toHaveBeenCalledTimes(1);
  });
});

describe('指示を複製して書き直す', () => {
  test('指示・種類・Base branch を引き継いで入力欄が開く', async () => {
    const { duplicateDraft } = await import('../src/web/composeState');
    expect(duplicateDraft({ prompt: '認証を直す', kind: '不具合修正', baseBranch: 'develop' } as never)).toEqual({ prompt: '認証を直す', kind: '不具合修正', baseBranch: 'develop' });
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/web/components/QuickCompose.tsx', 'utf8');
    expect(src).toMatch(/initial\.kind/);
    expect(src).toMatch(/initial\.baseBranch/);
    expect(readFileSync('src/web/main.tsx', 'utf8')).toMatch(/onCompose=\{\(d\) => setQuick\(d\)\}/);
  });
});
