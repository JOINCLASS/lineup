// T7: 差分表示の hunk 単位 Stage / Unstage 操作
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
import { HunkPanel } from '../src/web/components/HunkPanel';
import { parseDiff } from '../src/web/hunkDiff';
import { applyHunkAndReload, loadHunks, runHunk } from '../src/web/hunkState';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const setup = (respond: (u: string, init?: RequestInit) => Response = () => json({ ok: true })) => {
  const calls: string[] = [];
  const f = vi.fn(async (u: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${u} ${init?.body ?? ''}`.trim());
    return respond(u, init);
  });
  return { api: createApi(f as unknown as typeof fetch), calls };
};

const modified = (path: string, body: string) =>
  `diff --git a/${path} b/${path}\nindex 111..222 100644\n--- a/${path}\n+++ b/${path}\n${body}`;
const H1 = '@@ -1,2 +1,2 @@\n-a\n+A\n b\n';
const H2 = '@@ -10,2 +10,2 @@\n-x\n+X\n y\n';
const newFile = `diff --git a/n.ts b/n.ts\nnew file mode 100644\nindex 000..222\n--- /dev/null\n+++ b/n.ts\n@@ -0,0 +1 @@\n+n\n`;
const binary = `diff --git a/i.png b/i.png\nindex 111..222 100644\nBinary files a/i.png and b/i.png differ\n`;
const noop = () => {};
const render = (unstaged: string, staged = '', error = '') =>
  renderToStaticMarkup(
    createElement(HunkPanel, { unstaged: parseDiff(unstaged), staged: parseDiff(staged), error, onStage: noop, onUnstage: noop }),
  );

describe('parseDiff', () => {
  test('hunk ごとにヘッダー付きのパッチ本文に分割する', () => {
    const [f] = parseDiff(modified('a.ts', H1 + H2));
    expect(f.path).toBe('a.ts');
    expect(f.hunks).toHaveLength(2);
    expect(f.hunks[1].patch).toBe(modified('a.ts', H2));
  });
});

describe('hunk ボタン', () => {
  test('各 hunk に Stage ボタンが表示される', () => {
    const html = render(modified('a.ts', H1 + H2));
    expect(html.match(/>Stage</g)).toHaveLength(2);
    expect(html).not.toMatch(/<button[^>]*disabled/);
  });
  test('stage 済み hunk には Unstage が表示される', () => {
    const html = render('', modified('a.ts', H1));
    expect(html.match(/>Stage を外す</g)).toHaveLength(1);
    expect(html).not.toContain('>Stage<');
  });
  test('untracked とバイナリではボタンが無効になる', () => {
    const html = render(newFile + binary);
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons.every((b) => b.includes('disabled'))).toBe(true);
  });
  test('エラーが表示される', () => {
    expect(render(modified('a.ts', H1), '', 'boom')).toMatch(/role="alert"[^>]*>boom/);
  });
});

describe('操作', () => {
  test('Stage はパッチ本文つきで hunk API を呼ぶ', async () => {
    const { api, calls } = setup();
    const [f] = parseDiff(modified('a.ts', H1));
    await runHunk(api, 'w1', f, f.hunks[0], 'stage');
    expect(calls[0]).toBe('POST /api/workspaces/w1/hunk ' + JSON.stringify({ path: 'a.ts', patch: f.hunks[0].patch, op: 'stage' }));
  });
  test('unstage も同様', async () => {
    const { api, calls } = setup();
    const [f] = parseDiff(modified('a.ts', H1));
    await runHunk(api, 'w1', f, f.hunks[0], 'unstage');
    expect(calls[0]).toContain('"op":"unstage"');
  });
  test('loadHunks は unstaged / staged の差分を取得して解析する', async () => {
    const { api, calls } = setup((u) =>
      json({ text: u.includes('scope=staged') ? modified('s.ts', H1) : modified('u.ts', H2), truncated: false }),
    );
    const r = await loadHunks(api, 'w1');
    expect(calls).toEqual(['GET /api/workspaces/w1/diff?scope=unstaged', 'GET /api/workspaces/w1/diff?scope=staged']);
    expect(r.staged[0].path).toBe('s.ts');
    expect(r.unstaged[0].path).toBe('u.ts');
  });
  test('API 失敗は例外として伝わる', async () => {
    const { api } = setup(() => json({ error: 'パッチが適用できません' }, 400));
    const [f] = parseDiff(modified('a.ts', H1));
    await expect(runHunk(api, 'w1', f, f.hunks[0], 'stage')).rejects.toThrow('パッチが適用できません');
  });
});

describe('適用後の再読込', () => {
  const diffs = (state: { u: string; s: string }) => (u: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      state.u = modified('a.ts', '@@ -9,2 +9,2 @@\n-x\n+X\n y\n'); // 行番号がずれた残りの hunk
      state.s = modified('a.ts', H1);
      return json({ ok: true });
    }
    return json({ text: u.includes('scope=staged') ? state.s : state.u, truncated: false });
  };
  test('hunk を stage すると差分が再取得され残りの hunk が最新になる', async () => {
    const st = { u: modified('a.ts', H1 + H2), s: '' };
    const { api, calls } = setup(diffs(st));
    const [f] = parseDiff(st.u);
    const r = await applyHunkAndReload(api, 'w1', f, f.hunks[0], 'stage');
    expect(calls.map((c) => c.split(' ').slice(0, 2).join(' '))).toEqual([
      'POST /api/workspaces/w1/hunk',
      'GET /api/workspaces/w1/diff?scope=unstaged',
      'GET /api/workspaces/w1/diff?scope=staged',
    ]);
    expect(r.error).toBe('');
    expect(r.hunks?.unstaged[0].hunks[0].patch).toContain('@@ -9,2 +9,2 @@');
    expect(r.hunks?.staged).toHaveLength(1);
  });
  test('unstage 後も差分が再取得される', async () => {
    const st = { u: '', s: modified('a.ts', H1) };
    const { api, calls } = setup(diffs(st));
    const [f] = parseDiff(st.s);
    await applyHunkAndReload(api, 'w1', f, f.hunks[0], 'unstage');
    expect(calls.filter((c) => c.startsWith('GET'))).toHaveLength(2);
  });
  test('409 のとき理由がエラーに出て、差分も再取得される', async () => {
    const { api, calls } = setup((_u, init) =>
      init?.method === 'POST' ? json({ error: '現在の差分と一致しない hunk です' }, 409) : json({ text: modified('a.ts', H2), truncated: false }),
    );
    const [f] = parseDiff(modified('a.ts', H1));
    const r = await applyHunkAndReload(api, 'w1', f, f.hunks[0], 'stage');
    expect(r.error).toBe('現在の差分と一致しない hunk です');
    expect(r.hunks?.unstaged[0].hunks[0].patch).toContain('@@ -10,2');
    expect(calls.filter((c) => c.startsWith('GET'))).toHaveLength(2);
  });
});

describe('塊ごとの取り消す', () => {
  test('未 stage の塊に「取り消す」が出て、API は discard で呼ばれる', async () => {
    const html = renderToStaticMarkup(
      createElement(HunkPanel, { unstaged: parseDiff(modified('a.ts', H1)), staged: [], error: '', onStage: noop, onUnstage: noop, onRevert: noop }),
    );
    expect(html).toContain('取り消す');
    const { api, calls } = setup();
    const [f] = parseDiff(modified('a.ts', H1));
    await runHunk(api, 'w1', f, f.hunks[0], 'discard');
    expect(calls[0]).toContain('"op":"discard"');
  });
});
