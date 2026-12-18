import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { buildApp } from '../src/server/app';
import { spawnPty } from '../src/server/pty';
import { stopTaskAgents, withDefaults } from './helpers';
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
    expect(html).toContain('マージコミット');
    expect(html).toContain('role="radiogroup"');
    expect(html).toMatch(/aria-checked="true"[^>]*data-value="merge"/);
    expect(html).not.toContain('type="radio"');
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

// ---- T2: 競合タスクの流れ（実 git のサーバー API） ----
const ptyOk = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const closers: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});

async function conflicted() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-t2-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'ignore' });
  g(repo, 'init', '-b', 'main');
  g(repo, 'config', 'user.email', 't@e.com');
  g(repo, 'config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hello\n');
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ agents: [{ id: 'claude', label: 'Fake', command: 'sh', args: ['-c', 'cat', 'sh'], promptMode: 'immediate' }], allowCustomModel: true, verifyCommands: ['true'] }));
  g(repo, 'add', '.');
  g(repo, 'commit', '-m', 'init');
  const app = withDefaults(await buildApp({ repo, taskStoreDir: realpathSync(mkdtempSync(join(tmpdir(), 'wb-t2s-'))) }));
  closers.push(() => app.close());
  const call = (method: 'GET' | 'POST', url: string, payload?: unknown) => app.inject({ method, url, payload: payload as never });
  const t = (await call('POST', '/api/tasks', { title: 'T', prompt: 'p', kind: '調査', agentKind: 'claude', model: 'm1', baseBranch: 'main', verifyCommand: 'true' })).json();
  const w = (await call('GET', '/api/workspaces')).json().find((x: { id: string }) => x.id === t.workspaceId);
  writeFileSync(join(w.path, 'README.md'), 'from-task\n');
  writeFileSync(join(repo, 'README.md'), 'from-main\n');
  g(repo, 'commit', '-am', 'm');
  await stopTaskAgents(call as never, t.workspaceId);
  const c = await call('POST', '/api/tasks/' + t.id + '/complete', { acknowledgeUnverified: true });
  expect(c.json().status).toBe('conflict');
  return { call, t, w };
}

describe('競合タスクの API（実 git）', () => {
  test.skipIf(!ptyOk)('競合タスクでも検証結果が保存される', async () => {
    const { call, t } = await conflicted();
    expect((await call('POST', '/api/tasks/' + t.id + '/verify')).statusCode).toBe(200);
    const d = (await call('GET', '/api/tasks/' + t.id)).json();
    expect(d.status).toBe('conflict');
    expect(d.verification?.ok).toBe(true);
  });

  test.skipIf(!ptyOk)('未解決の競合ファイルを Stage でき、未解決のままの Commit は実原因を返す', async () => {
    const { call, t, w } = await conflicted();
    expect((await call('POST', '/api/tasks/' + t.id + '/conflict/prepare')).json().files).toEqual(['README.md']);
    type Ch = Array<{ path: string; status: string; staged: boolean }>;
    let ch = (await call('GET', '/api/workspaces/' + w.id + '/changes')).json() as Ch;
    expect(ch.find((c) => c.path === 'README.md')).toMatchObject({ status: 'U', staged: false });
    const bad = await call('POST', '/api/workspaces/' + w.id + '/commit', { message: 'x' });
    expect(bad.statusCode).toBeGreaterThanOrEqual(400);
    expect(bad.json().error).toContain('README.md');
    expect(bad.json().error).toContain('未解決');
    expect(typeof bad.json().detail).toBe('string');
    writeFileSync(join(w.path, 'README.md'), 'resolved\n');
    expect((await call('POST', '/api/workspaces/' + w.id + '/stage', { files: ['README.md'] })).statusCode).toBe(200);
    ch = (await call('GET', '/api/workspaces/' + w.id + '/changes')).json() as Ch;
    expect(ch.find((c) => c.path === 'README.md')?.staged).toBe(true);
    expect((await call('POST', '/api/workspaces/' + w.id + '/commit', { message: 'resolve' })).statusCode).toBe(200);
  });
});
