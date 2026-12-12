// T10: 本物の配線（startServer・実 git・擬似エージェント）と画面ロジック（createApi・描画）で、
// 分割エディタ・hunk stage・一括置換・採点表示を一気通貫で通す
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test } from 'vitest';
import { spawnPty } from '../src/server/pty';
import { startServer } from '../src/server/start';
import { createApi } from '../src/web/api';
import { HunkPanel } from '../src/web/components/HunkPanel';
import { SearchPanel } from '../src/web/components/SearchPanel';
import { SplitEditor } from '../src/web/components/SplitEditor';
import { editTab, isDirty, loadTab, openTab, saveTab, syncSaved } from '../src/web/editorState';
import { loadHunks, runHunk } from '../src/web/hunkState';
import { allKeys, buildTargets, matchKey, toggleKey } from '../src/web/replaceState';

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

const cleanups: Array<() => Promise<unknown> | void> = [];
const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
  if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
  else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
});

const lines = (n: number, edit: Record<number, string> = {}) =>
  Array.from({ length: n }, (_, i) => edit[i + 1] ?? 'line' + (i + 1)).join('\n') + '\n';

async function boot(agents: unknown[] = []) {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-it8-')));
  const repo = join(tmp, 'repo');
  mkdirSync(repo);
  process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'cfg');
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' });
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  g('config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'a.txt'), lines(40));
  writeFileSync(join(repo, 'r1.txt'), 'foo one\nfoo two\n');
  writeFileSync(join(repo, 'r2.txt'), 'foo three\n');
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ agents }));
  g('add', '.');
  g('commit', '-qm', 'init');
  const s = await startServer({ repo, port: 0, webRoot: join(tmp, 'noweb') });
  cleanups.push(() => s.close());
  const base = s.url.replace(/\/$/, '');
  const token = s.token!;
  const authed = ((u: string, init?: RequestInit) => fetch(base + u, init)) as typeof fetch;
  const api = createApi(authed, token);
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'x-workbench': '1', authorization: 'Bearer ' + token, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json().catch(() => null)) as any };
  };
  if (agents.length) {
    const t = await call('GET', '/api/config-trust');
    expect((await call('POST', '/api/config-trust', { hash: t.json.hash })).status).toBe(200);
  }
  const id = (await api.workspaces())[0].id;
  return { repo, g, api, call, id, base, token };
}

const until = async (fn: () => boolean, ms = 10000) => {
  const t = Date.now();
  while (!fn()) {
    if (Date.now() - t > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 25));
  }
};

describe('一括置換（検索→プレビュー→一部外す→適用）', () => {
  test('結果表示と実ファイルが一致する', async () => {
    const h = await boot();
    const p = await h.api.replacePreview(h.id, 'foo', 'bar', false);
    const html = renderToStaticMarkup(
      createElement(SearchPanel, {
        query: 'foo', caseSensitive: false, result: null, onQuery() {}, onCase() {}, onSearch() {}, onOpen() {},
        replaceTo: 'bar', onReplaceTo() {}, onPreview() {}, onApply() {}, onToggle() {},
        preview: p, selected: allKeys(p), applyResults: null,
      } as never),
    );
    expect(html).toContain('r1.txt');
    let sel = allKeys(p);
    sel = toggleKey(sel, matchKey('r1.txt', 2));
    sel = toggleKey(sel, matchKey('r2.txt', 1));
    const r = await h.api.replaceApply(h.id, 'foo', 'bar', false, buildTargets(p, sel));
    expect(r.results.filter((x) => x.status === 200).map((x) => x.path)).toContain('r1.txt');
    expect(readFileSync(join(h.repo, 'r1.txt'), 'utf8')).toBe('bar one\nfoo two\n');
    expect(readFileSync(join(h.repo, 'r2.txt'), 'utf8')).toBe('foo three\n');
  });
});

describe('hunk の stage / unstage（画面ロジック）', () => {
  test('複数 hunk の 1 つだけ stage し、unstage すると git の状態が変わる', async () => {
    const h = await boot();
    writeFileSync(join(h.repo, 'a.txt'), lines(40, { 2: 'X2', 38: 'X38' }));
    let d = await loadHunks(h.api, h.id);
    const file = d.unstaged.find((f) => f.path === 'a.txt')!;
    expect(file.hunks.length).toBe(2);
    const html = renderToStaticMarkup(createElement(HunkPanel, { unstaged: d.unstaged, staged: d.staged, error: '', onStage() {}, onUnstage() {} }));
    expect(html).toContain('Stage');
    await runHunk(h.api, h.id, file, file.hunks[0], 'stage');
    expect(h.g('diff', '--cached')).toContain('+X2');
    expect(h.g('diff', '--cached')).not.toContain('+X38');
    d = await loadHunks(h.api, h.id);
    const sf = d.staged.find((f) => f.path === 'a.txt')!;
    await runHunk(h.api, h.id, sf, sf.hunks[0], 'unstage');
    expect(h.g('diff', '--cached')).toBe('');
  });
});

describe('分割エディタ', () => {
  test('同一ファイルを両ペインで開き、片方の保存が他方に反映される', async () => {
    const h = await boot();
    const t0 = await loadTab(h.api, h.id, 'r2.txt');
    let left = openTab([], t0);
    let right = openTab([], t0);
    const Editor = ({ path, value }: { path: string; value: string }) => createElement('pre', null, `${path}:${value}`);
    const html = renderToStaticMarkup(
      createElement(SplitEditor, {
        split: true, onToggleSplit() {}, left: { tabs: left, active: 'r2.txt' }, right: { tabs: right, active: 'r2.txt' }, focus: 'left',
        Editor, DiffEditor: () => null, onFocus() {}, onSelect() {}, onClose() {}, onChange() {}, onSave() {}, onTakeDisk() {}, onOverwrite() {},
      } as never),
    );
    expect(html.match(/class="editor-pane/g)).toHaveLength(2);
    left = editTab(left, 'r2.txt', 'saved from left\n');
    left = await saveTab(h.api, h.id, left, 'r2.txt');
    expect(readFileSync(join(h.repo, 'r2.txt'), 'utf8')).toBe('saved from left\n');
    right = syncSaved(right, left[0]);
    expect(right[0]).toMatchObject({ content: 'saved from left\n', version: left[0].version });
    // 未保存の編集があるペインは上書きされない
    right = editTab(right, 'r2.txt', 'mine');
    left = editTab(left, 'r2.txt', 'again\n');
    left = await saveTab(h.api, h.id, left, 'r2.txt');
    right = syncSaved(right, left[0]);
    expect(right[0].content).toBe('mine');
    expect(isDirty(right[0])).toBe(true);
    expect(right[0].conflict?.content).toBe('again\n');
  });
});

