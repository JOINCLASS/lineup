import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
import { RunNew, RunList, RunDetail } from '../src/web/components/Runs';
import { canStartRun, startRun, adoptRun, countsToAgents, validateCounts } from '../src/web/runsState';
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
const newProps = { kinds, branches: ['main'], instruction: 'x', baseBranch: 'main', shortName: '', verifyCommand: '', busy: false, error: '', onChange: noop, onStart: noop };

describe('/runs/new', () => {
  test('種別を 1 つも選ばないと開始ボタンが無効', () => {
    expect(canStartRun('do it', {})).toBe(false);
    expect(canStartRun('do it', { claude: 1 })).toBe(true);
    expect(canStartRun('  ', { claude: 1 })).toBe(false);
    const off = renderToStaticMarkup(createElement(RunNew, { ...newProps, counts: {} }));
    expect(off).toContain('並列で試す');
    expect(off).toMatch(/<button[^>]*disabled=""[^>]*>開始/);
    const on = renderToStaticMarkup(createElement(RunNew, { ...newProps, counts: { claude: 1 } }));
    expect(on).not.toMatch(/<button[^>]*disabled=""[^>]*>開始/);
  });
  test('開始で POST /api/runs が呼ばれ /runs/:id へ遷移する', async () => {
    const { api, calls } = setup(() => json({ run: { id: 'r1' }, failures: [] }));
    const go = vi.fn();
    await startRun(api, { instruction: 'do it', baseBranch: 'main', shortName: '', counts: { claude: 2, codex: 1 } }, go);
    expect(calls[0]).toMatch(/^POST \/api\/runs \{.*"agents":\[\{"kind":"claude","count":2\},\{"kind":"codex","count":1\}\]/);
    expect(go).toHaveBeenCalledWith('/runs/r1');
  });
  test('本数入力欄・接頭辞・検証コマンドが表示される', () => {
    const html = renderToStaticMarkup(createElement(RunNew, { ...newProps, counts: { claude: 2 } }));
    expect(html).toContain('本数');
    expect(html).toContain('ブランチ接頭辞');
    expect(html).toContain('検証コマンド');
    expect(html).toContain('value="2"');
  });
  test('countsToAgents は 0 を除く', () => {
    expect(countsToAgents({ claude: 2, codex: 0 })).toEqual([{ kind: 'claude', count: 2 }]);
  });
  test('本数が上限を超えると入力エラーが出て開始できない', () => {
    expect(validateCounts({ claude: 4, codex: 3 })).toMatch(/6/);
    expect(validateCounts({ claude: 2 })).toBe('');
    expect(canStartRun('x', { claude: 4, codex: 3 })).toBe(false);
    const html = renderToStaticMarkup(createElement(RunNew, { ...newProps, counts: { claude: 4, codex: 3 } }));
    expect(html).toContain('合計本数は 6 以下');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>開始/);
  });
  test('起動成功で比較画面へ遷移する', async () => {
    const { api } = setup(() => json({ run: { id: 'r1', items: [{ workspaceId: 'a' }, { workspaceId: 'b' }] }, failures: [] }));
    const go = vi.fn();
    await startRun(api, { instruction: 'x', baseBranch: 'main', shortName: '', counts: { claude: 2 } }, go);
    expect(go).toHaveBeenCalledWith('/runs/r1/compare?left=a&right=b');
  });
  test('全失敗時に候補ごとの理由がエラー表示される', async () => {
    const { api } = setup(() => json({ error: '全候補の起動に失敗した（claude: 未導入 / codex: boom）', failures: [{ kind: 'claude', branch: 'try/x-claude', reason: '未導入' }, { kind: 'codex', branch: 'try/x-codex', reason: 'boom' }] }, 400));
    const go = vi.fn();
    const err = await startRun(api, { instruction: 'x', baseBranch: 'main', shortName: '', counts: { claude: 1, codex: 1 } }, go).catch((e: Error) => e);
    expect(go).not.toHaveBeenCalled();
    const html = renderToStaticMarkup(createElement(RunNew, { ...newProps, counts: { claude: 1 }, error: (err as Error).message }));
    expect(html).toContain('claude: 未導入');
    expect(html).toContain('codex: boom');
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

describe('/runs/:id 採用後', () => {
  const adopted = { ...run, adopted: { workspaceId: 'w1', at: 1 } };
  const props = { cleanup: false, busy: false, error: '', result: null, onCleanup: noop, onAdopt: noop };
  const html = renderToStaticMarkup(createElement(RunDetail, { run: adopted, ...props }));
  test('採用済み run で採用ボタンが disabled になる', () => {
    expect(html.match(/<button[^>]*disabled=""[^>]*>これを採用/g)?.length).toBe(2);
    expect(renderToStaticMarkup(createElement(RunDetail, { run, ...props }))).not.toMatch(/<button[^>]*disabled=""[^>]*>これを採用/);
  });
  test('採用候補に印が付く', () => {
    expect(html.match(/adopted-badge/g)?.length).toBe(1);
    expect(html.indexOf('adopted-badge')).toBeGreaterThan(html.indexOf('try/fix-claude'));
    expect(html.indexOf('adopted-badge')).toBeLessThan(html.indexOf('try/fix-codex'));
  });
  test('他候補に「採用済み: <名前>」が表示される', () => {
    expect(html).toContain('採用済み: try/fix-claude');
  });
  test('並列で試すフォームが縦並びでラベル付き', () => {
    const f = renderToStaticMarkup(createElement(RunNew, { ...newProps, counts: {} }));
    expect(f).toContain('stack-form');
    expect(f.match(/<label/g)?.length).toBeGreaterThanOrEqual(4);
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
