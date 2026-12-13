import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
import { GitPanel } from '../src/web/components/GitPanel';
import { latestOnly, toggleStage, canCommit, runCommit, runMerge, confirmAndRun, showRemoteActions } from '../src/web/gitPanelState';
import { BaseBranchMismatchError, MergeConflictError } from '../src/web/errors';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const setup = (respond: (u: string, init?: RequestInit) => Response = () => json({ ok: true })) => {
  const calls: string[] = [];
  const f = vi.fn(async (u: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${u} ${init?.body ?? ''}`.trim());
    return respond(u, init);
  });
  return { api: createApi(f as unknown as typeof fetch), calls };
};
const noop = () => {};
const baseProps = {
  changes: [
    { path: 'a.ts', status: 'M', staged: true },
    { path: 'b.ts', status: '?', staged: false },
  ],
  message: '',
  mergeMode: 'ff' as const,
  conflicts: [] as string[],
  caps: { remote: false, gh: false },
  onToggle: noop,
  onMessage: noop,
  onCommit: noop,
  onMergeMode: noop,
  onMerge: noop,
  onPush: noop,
  onPr: noop,
};
const render = (o: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(GitPanel, { ...baseProps, ...o }));

describe('stage / unstage', () => {
  test('未 stage のファイルをチェックすると stage API、外すと unstage API が呼ばれる', async () => {
    const { api, calls } = setup();
    await toggleStage(api, 'w1', { path: 'b.ts', status: '?', staged: false });
    await toggleStage(api, 'w1', { path: 'a.ts', status: 'M', staged: true });
    expect(calls).toEqual([
      'POST /api/workspaces/w1/stage {"files":["b.ts"]}',
      'POST /api/workspaces/w1/unstage {"files":["a.ts"]}',
    ]);
  });
  test('変更一覧にチェックボックスがあり stage 済みはチェック済み', () => {
    const html = render();
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    expect(html.match(/<input[^>]*type="checkbox"[^>]*checked=""/g)).toHaveLength(1);
  });
});

describe('commit', () => {
  test('メッセージが空・空白だと commit できず API も呼ばれない', async () => {
    expect(canCommit('', 1)).toBe(false);
    expect(canCommit('  ', 1)).toBe(false);
    expect(canCommit('msg', 0)).toBe(false);
    expect(canCommit('msg', 1)).toBe(true);
    expect(render()).toMatch(/<button[^>]*disabled[^>]*><svg[\s\S]*<\/svg>Commit/);
    const { api, calls } = setup();
    await expect(runCommit(api, 'w1', '  ', 1)).rejects.toThrow();
    expect(calls).toEqual([]);
  });
  test('メッセージ付きなら commit API が呼ばれる', async () => {
    const { api, calls } = setup();
    await runCommit(api, 'w1', ' fix ', 1);
    expect(calls).toEqual(['POST /api/workspaces/w1/commit {"message":"fix"}']);
  });
});

describe('merge', () => {
  test('ff / merge commit を選べる', async () => {
    const html = render({ mergeMode: 'merge' });
    expect(html).toContain('早送り');
    expect(html).toContain('マージコミットを作る');
    expect(html).toMatch(/value="merge"[^>]*checked=""|checked=""[^>]*value="merge"/);
    const { api, calls } = setup();
    await runMerge(api, 'w1', 'ff');
    await runMerge(api, 'w1', 'merge');
    expect(calls).toEqual([
      'POST /api/workspaces/w1/merge {"mode":"ff"}',
      'POST /api/workspaces/w1/merge {"mode":"merge"}',
    ]);
  });
  test('衝突すると衝突ファイル一覧が返り表示される', async () => {
    const { api } = setup(() => json({ error: 'merge が衝突したため中止しました', conflicts: ['x.ts', 'y.ts'] }, 409));
    const r = await runMerge(api, 'w1', 'ff');
    expect(r).toEqual({ ok: false, reason: 'merge が衝突したため中止しました', conflicts: ['x.ts', 'y.ts'] });
    const e = await api.merge('w1', 'ff').catch((x) => x);
    expect(e).toBeInstanceOf(MergeConflictError);
    const html = render({ conflicts: ['x.ts', 'y.ts'] });
    expect(html).toContain('x.ts');
    expect(html).toContain('y.ts');
    expect(html).toContain('衝突');
  });
});

describe('merge 先の不一致（409）', () => {
  test('現在ブランチ名と元ブランチ名を含む理由が結果に入り、衝突一覧は空', async () => {
    const reason = 'メイン作業場が other のため merge できない（元ブランチは main）';
    const { api } = setup(() => json({ error: reason, currentBranch: 'other', baseBranch: 'main' }, 409));
    const e = await api.merge('w1', 'ff').catch((x) => x);
    expect(e).toBeInstanceOf(BaseBranchMismatchError);
    expect(await runMerge(api, 'w1', 'ff')).toEqual({ ok: false, reason, conflicts: [] });
  });
});

describe('push / PR', () => {
  test('remote と gh が無いとボタンが DOM に無い', () => {
    for (const caps of [{ remote: false, gh: false }, { remote: true, gh: false }, { remote: false, gh: true }]) {
      const html = render({ caps });
      expect(html).not.toContain('push');
      expect(html).not.toContain('PR');
    }
    expect(showRemoteActions({ remote: false, gh: false })).toBe(false);
    expect(showRemoteActions(null)).toBe(false);
  });
  test('remote と gh があればボタンが出る', () => {
    const html = render({ caps: { remote: true, gh: true } });
    expect(html).toContain('Push');
    expect(html).toContain('Create PR');
  });
  test('確認ダイアログでキャンセルすると API が呼ばれない', async () => {
    const { api, calls } = setup();
    const confirm = vi.fn(() => false);
    const ran = await confirmAndRun(confirm, 'push しますか', () => api.push('w1'));
    expect(ran).toBe(false);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([]);
  });
  test('確認で OK なら confirm: true で push / PR が呼ばれる', async () => {
    const { api, calls } = setup();
    await confirmAndRun(() => true, 'x', () => api.push('w1'));
    await confirmAndRun(() => true, 'x', () => api.pr('w1', 't', 'b'));
    expect(calls).toEqual([
      'POST /api/workspaces/w1/push {"confirm":true}',
      'POST /api/workspaces/w1/pr {"confirm":true,"title":"t","body":"b"}',
    ]);
  });
});

describe('変更一覧の取得が重なったとき', () => {
  test('古い取得が後から返っても、新しい状態を上書きしない', async () => {
    const seen: string[] = [];
    const take = latestOnly<string>((v) => seen.push(v));
    let slow!: (v: string) => void;
    const first = take(new Promise<string>((r) => { slow = r; }));
    await take(Promise.resolve('staged'));
    slow('stale');
    await first;
    expect(seen).toEqual(['staged']);
  });
});
