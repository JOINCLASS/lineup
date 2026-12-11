import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
import { RunNew, RunList, RunDetail } from '../src/web/components/Runs';
import { canStartRun, startRun, adoptRun } from '../src/web/runsState';
import { Dashboard } from '../src/web/components/Dashboard';
import { parseRoute } from '../src/web/route';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const setup = (respond: (u: string) => Response = () => json({ ok: true })) => {
  const calls: string[] = [];
  const f = vi.fn(async (u: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${u} ${init?.body ?? ''}`.trim());
    return respond(u);
  });
  return { api: createApi(f as unknown as typeof fetch), calls };
};
const kinds = [
  { id: 'claude', label: 'Claude', command: 'claude', args: [], installed: true },
  { id: 'codex', label: 'Codex', command: 'codex', args: [], installed: true },
];
const noop = () => {};
const newProps = { kinds, branches: ['main'], instruction: 'x', baseBranch: 'main', shortName: '', busy: false, error: '', onChange: noop, onStart: noop };

describe('/runs/new', () => {
  test('種別を 1 つも選ばないと開始ボタンが無効', () => {
    expect(canStartRun('do it', [])).toBe(false);
    expect(canStartRun('do it', ['claude'])).toBe(true);
    expect(canStartRun('  ', ['claude'])).toBe(false);
    const off = renderToStaticMarkup(createElement(RunNew, { ...newProps, selected: [] }));
    expect(off).toContain('並列で試す');
    expect(off).toMatch(/<button[^>]*disabled=""[^>]*>開始/);
    const on = renderToStaticMarkup(createElement(RunNew, { ...newProps, selected: ['claude'] }));
    expect(on).not.toMatch(/<button[^>]*disabled=""[^>]*>開始/);
  });
  test('開始で POST /api/runs が呼ばれ /runs/:id へ遷移する', async () => {
    const { api, calls } = setup(() => json({ run: { id: 'r1' }, failures: [] }));
    const go = vi.fn();
    await startRun(api, { instruction: 'do it', baseBranch: 'main', shortName: '', kindIds: ['claude'] }, go);
    expect(calls[0]).toMatch(/^POST \/api\/runs \{.*"kindIds":\["claude"\]/);
    expect(go).toHaveBeenCalledWith('/runs/r1');
  });
});

const run = {
  id: 'r1', instruction: 'x', baseBranch: 'main', shortName: 'fix', createdAt: Date.UTC(2026, 0, 2, 3, 4),
  items: [
    { workspaceId: 'w1', kind: 'claude', branch: 'try/fix-claude', startedAt: 1000, state: 'running', elapsedMs: 65000, changedFiles: 3, diffLines: 42 },
    { workspaceId: 'w2', kind: 'codex', branch: 'try/fix-codex', startedAt: 1000, state: 'exited', elapsedMs: 5000, changedFiles: 1, diffLines: 7 },
  ],
};

describe('/runs', () => {
  test('一覧にグループ名・作成日時・作業場数・状態の要約が出る', () => {
    const html = renderToStaticMarkup(createElement(RunList, { runs: [run] }));
    expect(html).toContain('fix');
    expect(html).toContain('href="/runs/r1"');
    expect(html).toContain('2026');
    expect(html).toContain('作業場 2');
    expect(html).toContain('動作中 1');
    expect(html).toContain('終了 1');
  });
});

describe('/runs/:id', () => {
  test('詳細に作業場ごとの状態・経過時間・変更ファイル数・差分行数が出る', () => {
    const html = renderToStaticMarkup(createElement(RunDetail, { run, cleanup: false, busy: false, error: '', result: null, onCleanup: noop, onAdopt: noop }));
    expect(html).toContain('try/fix-claude');
    expect(html).toContain('動作中');
    expect(html).toContain('1分5秒');
    expect(html).toContain('変更 3');
    expect(html).toContain('差分 42 行');
    expect(html).toContain('これを採用');
    expect(html).toContain('/workspaces/w1');
    expect(html).toContain('/runs/r1/compare?left=w1&amp;right=w2');
  });
  test('「これを採用」で片付け選択に応じた adopt が呼ばれる', async () => {
    const { api, calls } = setup(() => json({ mode: 'ff', removed: ['w2'], kept: [] }));
    await adoptRun(api, 'r1', 'w1', true);
    await adoptRun(api, 'r1', 'w1', false);
    expect(calls).toEqual([
      'POST /api/runs/r1/adopt {"workspaceId":"w1","cleanup":true}',
      'POST /api/runs/r1/adopt {"workspaceId":"w1","cleanup":false}',
    ]);
  });
});

describe('導線', () => {
  test('ダッシュボードに /runs/new への導線がある', () => {
    const empty = renderToStaticMarkup(createElement(Dashboard, { workspaces: [], agents: [], kinds, now: 0 }));
    expect(empty).toContain('href="/runs/new"');
    expect(empty).toContain('並列で試す');
    const ws = [{ id: 'w1', path: '/p', branch: 'b', changedCount: 0, ahead: null, behind: null, isMain: false }];
    const ag = [{ id: 'a1', workspaceId: 'w1', kindId: 'claude', status: 'running' as const, exitCode: null, startedAt: 0, lastOutput: '' }];
    expect(renderToStaticMarkup(createElement(Dashboard, { workspaces: ws, agents: ag, kinds, now: 0 }))).toContain('href="/runs/new"');
  });
  test('ルート解析', () => {
    expect(parseRoute('/runs/new', '')).toEqual({ page: 'runNew' });
    expect(parseRoute('/runs', '')).toEqual({ page: 'runs' });
    expect(parseRoute('/runs/abc', '')).toEqual({ page: 'run', id: 'abc' });
  });
});
