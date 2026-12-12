// T7: DELETE・hunk 検査・改修画面を、モックなしの実配線（startServer・実 git）で通す
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test } from 'vitest';
import { startServer } from '../src/server/start';
import { createApi } from '../src/web/api';
import { Dashboard } from '../src/web/components/Dashboard';
import { Header } from '../src/web/components/Header';
import { HunkPanel } from '../src/web/components/HunkPanel';
import { loadHunks, runHunk } from '../src/web/hunkState';

const cleanups: Array<() => Promise<unknown> | void> = [];
const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
  if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
  else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
});

const lines = (n: number, edit: Record<number, string> = {}) =>
  Array.from({ length: n }, (_, i) => edit[i + 1] ?? 'line' + (i + 1)).join('\n') + '\n';

async function boot() {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-it9-')));
  const repo = join(tmp, 'repo');
  mkdirSync(repo);
  process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'cfg');
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  g('config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'a.txt'), lines(40));
  writeFileSync(join(repo, 'del.txt'), 'x\n');
  mkdirSync(join(repo, 'dir'));
  writeFileSync(join(repo, 'dir', 'f.txt'), 'f\n');
  g('add', '.');
  g('commit', '-qm', 'init');
  const s = await startServer({ repo, port: 0, webRoot: join(tmp, 'noweb') });
  cleanups.push(() => s.close());
  const base = s.url.replace(/\/$/, '');
  const token = s.token!;
  const good = { 'x-workbench': '1', authorization: 'Bearer ' + token };
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = good) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...headers, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json().catch(() => null)) as any };
  };
  const api = createApi(((u: string, init?: RequestInit) => fetch(base + u, init)) as typeof fetch, token);
  const id = (await call('GET', '/api/workspaces')).json[0].id as string;
  return { repo, g, call, api, id, good };
}

describe('DELETE（実サーバー）', () => {
  test('ファイル・フォルダの DELETE が成功する', async () => {
    const h = await boot();
    const r = await h.call('DELETE', `/api/workspaces/${h.id}/file?path=del.txt`);
    expect(r.status).toBe(200);
    expect(existsSync(join(h.repo, 'del.txt'))).toBe(false);
    await h.api.deleteFolder(h.id, 'dir');
    expect(existsSync(join(h.repo, 'dir'))).toBe(false);
  });

  test('不正なトークン・X-Workbench なしは拒否され、ファイルは残る', async () => {
    const h = await boot();
    const url = `/api/workspaces/${h.id}/file?path=del.txt`;
    const bad = await h.call('DELETE', url, undefined, { 'x-workbench': '1', authorization: 'Bearer wrong' });
    expect([401, 403]).toContain(bad.status);
    const noHeader = await h.call('DELETE', url, undefined, { authorization: h.good.authorization });
    expect(noHeader.status).toBe(403);
    expect(existsSync(join(h.repo, 'del.txt'))).toBe(true);
  });
});

describe('hunk 検査（実 git）', () => {
  test('正しい hunk の stage → 再取得 → unstage が通る', async () => {
    const h = await boot();
    writeFileSync(join(h.repo, 'a.txt'), lines(40, { 2: 'X2', 38: 'X38' }));
    let d = await loadHunks(h.api, h.id);
    const file = d.unstaged.find((f) => f.path === 'a.txt')!;
    expect(file.hunks.length).toBe(2);
    await runHunk(h.api, h.id, file, file.hunks[0], 'stage');
    expect(h.g('diff', '--cached')).toContain('+X2');
    expect(h.g('diff', '--cached')).not.toContain('+X38');
    d = await loadHunks(h.api, h.id);
    expect(d.unstaged.find((f) => f.path === 'a.txt')!.hunks.length).toBe(1);
    const sf = d.staged.find((f) => f.path === 'a.txt')!;
    await runHunk(h.api, h.id, sf, sf.hunks[0], 'unstage');
    expect(h.g('diff', '--cached')).toBe('');
  });

  test('作業ツリーに無い hunk と mode 変更パッチは 409 で index とモードが変わらない', async () => {
    const h = await boot();
    writeFileSync(join(h.repo, 'a.txt'), lines(40, { 2: 'X2' }));
    const patch = h.g('diff', '--no-color', '--', 'a.txt');
    const url = `/api/workspaces/${h.id}/hunk`;
    const forged = await h.call('POST', url, { path: 'a.txt', patch: patch.replace('+X2', '+FORGED'), op: 'stage' });
    expect(forged.status).toBe(409);
    const mode = await h.call('POST', url, {
      path: 'a.txt',
      patch: patch.replace('index ', 'old mode 100644\nnew mode 100755\nindex '),
      op: 'stage',
    });
    expect(mode.status).toBe(409);
    expect(h.g('diff', '--cached')).toBe('');
    expect(h.g('ls-files', '-s', 'a.txt')).toContain('100644');
  });
});

describe('改修した主要画面', () => {
  test('実サーバーの作業場一覧で未ログイン状態の / が崩れず描画される', async () => {
    const h = await boot();
    const workspaces = await h.api.workspaces();
    expect(workspaces.length).toBeGreaterThan(0);
    const header = renderToStaticMarkup(createElement(Header, { repo: { name: 'repo', branch: 'main' } }));
    expect(header).toContain('repo');
    const html = renderToStaticMarkup(createElement(Dashboard, { workspaces, agents: [], kinds: [], now: Date.now() }));
    expect(html.length).toBeGreaterThan(0);
    writeFileSync(join(h.repo, 'a.txt'), lines(40, { 2: 'X2' }));
    const d = await loadHunks(h.api, h.id);
    const panel = renderToStaticMarkup(createElement(HunkPanel, { unstaged: d.unstaged, staged: d.staged, error: '', onStage() {}, onUnstage() {} }));
    expect(panel).toContain('a.txt');
  });
});
