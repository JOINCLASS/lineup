import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
import { CompareBoard } from '../src/web/components/CompareBoard';
import { RunCompare } from '../src/web/components/RunCompare';
import { BASE, loadSide, compareHref, switchTarget } from '../src/web/compareState';
import { parseRoute } from '../src/web/route';
import { diff } from '../src/server/gitOps';

const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
const run = {
  id: 'r1', instruction: 'x', baseBranch: 'main', shortName: 'fix', createdAt: 0,
  items: [
    { workspaceId: 'w1', kind: 'claude', branch: 'try/fix-claude', startedAt: 0 },
    { workspaceId: 'w2', kind: 'codex', branch: 'try/fix-codex', startedAt: 0 },
  ],
};
const noop = () => {};

describe('/runs/:id/compare', () => {
  test('ルート解析: left / right クエリを読む', () => {
    expect(parseRoute('/runs/r1/compare', '?left=w1&right=w2')).toEqual({ page: 'runCompare', id: 'r1', left: 'w1', right: 'w2' });
    expect(parseRoute('/runs/r1/compare', '')).toEqual({ page: 'runCompare', id: 'r1' });
  });

  test('left と right に応じた差分が左右に表示される', () => {
    const html = renderToStaticMarkup(createElement(RunCompare, {
      run, left: 'w1', right: 'w2',
      leftDiff: { text: '+left-line', truncated: false }, rightDiff: { text: '+right-line', truncated: false },
      onChange: noop,
    }));
    const l = html.indexOf('+left-line');
    const r = html.indexOf('+right-line');
    expect(l).toBeGreaterThan(-1);
    expect(r).toBeGreaterThan(l);
    expect(html).toContain('try/fix-claude');
    expect(html).toContain('try/fix-codex');
  });

  test('元ブランチを左に選べる', async () => {
    const html = renderToStaticMarkup(createElement(RunCompare, {
      run, left: BASE, right: 'w1', leftDiff: { text: '', truncated: false }, rightDiff: { text: '+r', truncated: false }, onChange: noop,
    }));
    expect(html).toMatch(/<option value="base" selected="">元ブランチ \(main\)/);
    // 元ブランチ側は差分取得を行わない
    const f = vi.fn(async () => json({ text: 'x', truncated: false }));
    const api = createApi(f as unknown as typeof fetch);
    expect(await loadSide(api, run, BASE)).toEqual({ text: '', truncated: false });
    expect(f).not.toHaveBeenCalled();
    await loadSide(api, run, 'w1');
    expect((f.mock.calls[0] as unknown[])[0]).toBe('/api/workspaces/w1/diff?base=main');
  });

  test('未コミットの変更が差分に含まれる', async () => {
    const repo = realpathSync(mkdtempSync(join(tmpdir(), 'cmp-')));
    const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' });
    g('init', '-q', '-b', 'main');
    g('config', 'user.email', 't@e.com');
    g('config', 'user.name', 't');
    g('config', 'commit.gpgsign', 'false');
    writeFileSync(join(repo, 'a.txt'), 'a\n');
    g('add', '.');
    g('commit', '-qm', 'i');
    writeFileSync(join(repo, 'a.txt'), 'a\nuncommitted\n');
    const d = await diff(repo, { base: 'main' });
    expect(d.text).toContain('+uncommitted');
  });

  test('対象の切替でクエリが更新される', () => {
    expect(compareHref('r1', 'w1', 'w2')).toBe('/runs/r1/compare?left=w1&right=w2');
    expect(compareHref('r1', BASE, 'w2')).toBe('/runs/r1/compare?left=base&right=w2');
    const go = vi.fn();
    switchTarget(go, 'r1', { left: 'w1', right: 'w2' }, 'left', BASE);
    expect(go).toHaveBeenCalledWith('/runs/r1/compare?left=base&right=w2');
    switchTarget(go, 'r1', { left: 'w1', right: 'w2' }, 'right', 'w1');
    expect(go).toHaveBeenLastCalledWith('/runs/r1/compare?left=w1&right=w1');
  });

  test('差分が上限超過なら省略の表示が出る', () => {
    const html = renderToStaticMarkup(createElement(RunCompare, {
      run, left: 'w1', right: 'w2',
      leftDiff: { text: '+a', truncated: true }, rightDiff: { text: '+b', truncated: false }, onChange: noop,
    }));
    expect(html.match(/差分が大きいため省略/g)?.length).toBe(1);
  });
});

const cand = (id: string, kind: string, over: Record<string, unknown> = {}) => ({
  id, kind, branch: `try/fix-${kind}`, state: 'idle', changedFiles: 2, additions: 10, deletions: 3, verify: { state: 'not-run' }, ...over,
});
const vr = (state: string) => ({ state, exitCode: state === 'passed' ? 0 : 1, tail: '', durationMs: 1200, timedOut: false });
const data = (over: Record<string, unknown> = {}) => ({
  runId: 'r1', baseBranch: 'main', adopted: null, verifyCommand: null,
  candidates: [cand('w1', 'claude', { changedFiles: 4, additions: 21, deletions: 5, verify: vr('passed') }),
    cand('w2', 'codex', { verify: vr('failed') }),
    cand('w3', 'gemini')],
  ...over,
});
const board = (props: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(CompareBoard, {
  data: data(), files: [], onPick: noop, onFile: noop, onVerify: noop, onAdopt: noop, ...props,
} as never));

describe('比較ボード（3候補以上）', () => {
  test('3候補の変更ファイル数・行数・検証結果が列で表示される', () => {
    const html = board();
    expect(html.match(/class="cand-col/g)?.length).toBe(3);
    expect(html).toContain('変更ファイル数');
    expect(html).toContain('+21');
    expect(html).toContain('−5');
    expect(html).toContain('成功');
    expect(html).toContain('失敗');
  });

  test('検証未実行は「未実行」と表示される', () => {
    expect(board().match(/未実行/g)?.length).toBe(1);
    const html = board({ data: data({ candidates: [cand('w1', 'claude'), cand('w2', 'codex'), cand('w3', 'gemini')] }) });
    expect(html.match(/未実行/g)?.length).toBe(3);
  });

  test('2候補とファイルを選ぶと左右の差分が表示される', () => {
    const html = board({
      a: 'w1', b: 'w2', files: ['a.txt'], file: 'a.txt',
      diff: { file: 'a.txt', a: { exists: true, content: 'LEFT-BODY' }, b: { exists: true, content: 'RIGHT-BODY' } },
    });
    expect(html.indexOf('LEFT-BODY')).toBeGreaterThan(-1);
    expect(html.indexOf('RIGHT-BODY')).toBeGreaterThan(html.indexOf('LEFT-BODY'));
  });

  test('片側にしか無いファイルも差分として表示される', () => {
    const html = board({
      a: 'w1', b: 'w2', files: ['new.txt'], file: 'new.txt',
      diff: { file: 'new.txt', a: { exists: false, content: '' }, b: { exists: true, content: 'ONLY-RIGHT' } },
    });
    expect(html).toContain('ONLY-RIGHT');
    expect(html).toContain('存在しない');
  });

  test('検証を実行すると候補ごとに成功/失敗が更新される', async () => {
    const calls: string[] = [];
    const f = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.endsWith('/verify')) return json({ state: 'done', command: 'npm test', results: {} });
      return json(data({ verifyCommand: 'npm test', candidates: [
        cand('w1', 'claude', { verify: vr('failed') }), cand('w2', 'codex', { verify: vr('passed') }), cand('w3', 'gemini', { verify: vr('passed') })] }));
    });
    const api = createApi(f as unknown as typeof fetch);
    const { runVerifyAndReload } = await import('../src/web/compareBoardState');
    const next = await runVerifyAndReload(api, 'r1', 'npm test');
    expect(calls[0]).toBe('POST /api/runs/r1/verify');
    expect(calls[1]).toBe('GET /api/runs/r1/compare');
    expect(next.candidates.map((c) => c.verify.state)).toEqual(['failed', 'passed', 'passed']);
    expect(board({ data: next })).not.toContain('未実行');
  });

  test('採用すると採用候補に印が付き、他候補に「採用済み: <名前>」が出る', () => {
    const one = board({ data: data({ adopted: { workspaceId: 'w2', at: 1 } }) });
    expect(one.match(/adopted-badge/g)?.length).toBe(1);
    expect(one).toContain('採用済み: try/fix-codex');
    expect(one.match(/<button[^>]*disabled=""[^>]*>採用/g)?.length).toBe(3);
    const two = board({ data: data({ adopted: { workspaceId: 'w3', at: 2 } }) });
    expect(two.match(/adopted-badge/g)?.length).toBe(1);
    expect(two).toContain('採用済み: try/fix-gemini');
  });

  test('比較表に所要時間・検証結果・ファイル数・行数が横並びで出る', () => {
    const html = board({ data: data({ candidates: [cand('w1', 'claude', { changedFiles: 4, additions: 21, deletions: 5, elapsedMs: 65000, verify: vr('passed') }), cand('w2', 'codex', { verify: vr('failed') })] }) });
    const table = html.slice(html.indexOf('<table'), html.indexOf('</table>'));
    expect(table).toContain('所要時間');
    expect(table).toContain('検証結果');
    expect(table).toContain('変更ファイル数');
    expect(table).toContain('行数');
    expect(table).toContain('1分5秒');
    expect(table).toContain('+21');
    expect(table).toContain('成功');
    expect(table).toContain('失敗');
    expect(table.match(/<th[^>]*scope="col"/g)?.length).toBeGreaterThanOrEqual(2);
  });

  test('採用の印は再読み込み後（サーバー保存）も残る', async () => {
    const { compareRun } = await import('../src/server/runCompare');
    const runs = {
      status: async () => ({ id: 'r1', baseBranch: 'main', adopted: { workspaceId: 'w1', at: 5 }, items: [{ workspaceId: 'w1', kind: 'claude', branch: 'b', state: 'idle', changedFiles: 0, additions: 0, deletions: 0 }] }),
    };
    const d = await compareRun(runs as never, 'r1');
    expect(d.adopted).toEqual({ workspaceId: 'w1', at: 5 });
    expect(board({ data: d })).toContain('adopted-badge');
  });
});
