import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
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
