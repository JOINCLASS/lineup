import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
import { SplitEditor } from '../src/web/components/SplitEditor';
import { WorkspaceBar } from '../src/web/components/WorkspaceBar';
import { editTab, isDirty, openTab, saveTab, syncSaved, type Tab } from '../src/web/editorState';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const tab = (path: string, content = 'x'): Tab => ({ path, content, saved: content, version: 'v1' });
const Editor = ({ path, value }: { path: string; value: string }) => createElement('pre', { className: 'fake-editor' }, `${path}:${value}`);
const noop = () => {};
const render = (split: boolean, left: Tab[], right: Tab[], la: string | null = null, ra: string | null = null) =>
  renderToStaticMarkup(
    createElement(SplitEditor, {
      split,
      left: { tabs: left, active: la },
      right: { tabs: right, active: ra },
      focus: 'left',
      Editor,
      DiffEditor: ({ original, modified }: { original: string; modified: string }) => createElement('pre', null, `D[${original}|${modified}]`),
      onFocus: noop,
      onSelect: noop,
      onClose: noop,
      onChange: noop,
      onSave: noop,
      onTakeDisk: noop,
      onOverwrite: noop,
    }),
  );

describe('エディタの左右分割', () => {
  test('分割ボタンで 2 ペインが表示される', () => {
    const one = render(false, [], []);
    const bar = renderToStaticMarkup(createElement(WorkspaceBar, { workspace: { id: 'w', branch: 'b', path: '/p', isMain: false } as never, onSearch: noop, onSplit: noop, onSettings: noop, onHelp: noop, onDelete: noop }));
    expect(bar).toContain('aria-label="エディタを左右に分ける"');
    expect(one.match(/class="editor-pane/g)).toHaveLength(1);
    const two = render(true, [], []);
    expect(two.match(/class="editor-pane/g)).toHaveLength(2);
  });

  test('左右に別ファイルを開ける', () => {
    const html = render(true, [tab('a.ts', 'AA')], [tab('b.ts', 'BB')], 'a.ts', 'b.ts');
    expect(html).toContain('a.ts:AA');
    expect(html).toContain('b.ts:BB');
  });

  test('両ペインで同じファイルを開ける', () => {
    const html = render(true, [tab('a.ts', 'AA')], [tab('a.ts', 'AA')], 'a.ts', 'a.ts');
    expect(html.match(/a\.ts:AA/g)).toHaveLength(2);
    expect(openTab([tab('a.ts')], tab('a.ts'))).toHaveLength(1);
  });

  test('片方で保存すると他方の内容と版が更新される', async () => {
    const f = vi.fn(async () => json({ ok: true, version: 'v2' }));
    const api = createApi(f as unknown as typeof fetch);
    let left = editTab([tab('a.ts', 'old')], 'a.ts', 'new');
    const right = [tab('a.ts', 'old')];
    left = await saveTab(api, 'w1', left, 'a.ts');
    const synced = syncSaved(right, left[0]);
    expect(synced[0]).toMatchObject({ content: 'new', saved: 'new', version: 'v2' });
    expect(synced[0].conflict).toBeUndefined();
  });

  test('未保存の編集があるペインは上書きされず競合表示になる', () => {
    const right = editTab([tab('a.ts', 'old')], 'a.ts', 'mine');
    const synced = syncSaved(right, { path: 'a.ts', content: 'new', saved: 'new', version: 'v2' });
    expect(synced[0].content).toBe('mine');
    expect(isDirty(synced[0])).toBe(true);
    expect(synced[0].conflict).toEqual({ content: 'new', version: 'v2' });
    expect(syncSaved([tab('b.ts')], { path: 'a.ts', content: 'n', saved: 'n', version: 'v2' })[0]).toEqual(tab('b.ts'));
    const html = render(true, [], synced, null, 'a.ts');
    expect(html).toContain('conflict');
  });

  test('分割を解除すると 1 ペインに戻る', () => {
    const html = render(false, [tab('a.ts')], [tab('b.ts')], 'a.ts', 'b.ts');
    expect(html.match(/class="editor-pane/g)).toHaveLength(1);
    expect(html).not.toContain('b.ts:');
  });
});

// r10-#5: 幅で2列/1列を決める
import { SIDE_BY_SIDE_MIN_WIDTH, sideBySideFor } from '../src/web/diffLayout';
describe('Diff の2列/1列', () => {
  test('エディタの幅が閾値以上なら2列、未満なら1列', () => {
    expect(sideBySideFor(SIDE_BY_SIDE_MIN_WIDTH)).toBe(true);
    expect(sideBySideFor(SIDE_BY_SIDE_MIN_WIDTH - 1)).toBe(false);
    expect(sideBySideFor(880)).toBe(true); // 1440 幅・情報欄 320px のときの幅
    expect(sideBySideFor(0)).toBe(false);
  });
});
