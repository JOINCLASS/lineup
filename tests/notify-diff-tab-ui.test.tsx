// 監査（.company/departments/dev/ai-workbench-review/ux-audit-2026-12-12.md）作業項目 5〜7 の完了の条件を表す画面テスト
//
// 画面とルートの対応:
//   項番 5 通知（トースト）… 全ルート共通（main.tsx）。作成=/、保存・コミット・取り込み・送信・削除=/workspaces/:id、採用=/runs/:id と /runs/:id/compare
//   項番 6 Monaco の再配置とはみ出し防止 … /workspaces/:id（.editor-area・.changes-col）
//   項番 7 差分をエディタのタブとして開く … /workspaces/:id（EditorTabs・SplitEditor）
// 監査の記載との照合:
//   5「7操作すべてで成功が見える。git の hint は「詳細」を開くまで出ない」、成功は 4 秒で消え失敗は残る、フォーム内に出したエラーは帯に出さない
//   6「1440→1280 に縮めても右の欄に重ならない」… automaticLayout・min-width:0・overflow:hidden と、Chrome があれば座標検査
//   7「変更を押すと「app.ts（差分）」のタブが開く。×で閉じる。エディタが縮まない」
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { chromium } from 'playwright-core';
import { createNotifier, SUCCESS, summarizeError } from '../src/web/toastState';
import { ToastStack } from '../src/web/components/Toasts';
import { EditorTabs } from '../src/web/components/EditorTabs';
import { SplitEditor } from '../src/web/components/SplitEditor';
import { diffTabTitle, isDirty, openDiffTab, refreshTabs, saveTab, type Tab } from '../src/web/editorState';
import { ApiError } from '../src/web/errors';

const read = (p: string) => readFileSync(p, 'utf8');
const css = read('src/web/styles.css');
const rule = (selector: string) => {
  const m = css.match(new RegExp(`(?:^|\\})\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`));
  return m?.[1] ?? '';
};

describe('項番 5: 通知部品', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  test('成功は 4 秒で消え、失敗は閉じるまで残る', () => {
    const n = createNotifier();
    n.success('保存しました');
    n.error(new Error('boom'));
    expect(n.list().map((x) => x.kind)).toEqual(['success', 'error']);
    vi.advanceTimersByTime(3999);
    expect(n.list()).toHaveLength(2);
    vi.advanceTimersByTime(2);
    expect(n.list().map((x) => x.kind)).toEqual(['error']);
    vi.advanceTimersByTime(600_000);
    expect(n.list()).toHaveLength(1);
    n.dismiss(n.list()[0].id);
    expect(n.list()).toEqual([]);
  });

  test('購読者に変更が届く', () => {
    const n = createNotifier();
    const seen: number[] = [];
    const off = n.subscribe((l) => seen.push(l.length));
    n.success('a');
    off();
    n.success('b');
    expect(seen).toEqual([1]);
  });

  test('git の英文は日本語の要約にし、生の文は詳細に回す', () => {
    const raw = 'CONFLICT (content): Merge conflict in a.ts\nhint: Resolve all conflicts manually';
    const s = summarizeError(new ApiError(raw));
    expect(s.message).toMatch(/[ぁ-んァ-ン]/);
    expect(s.message).not.toContain('hint');
    expect(s.detail).toContain('hint: Resolve all conflicts manually');
    const f = summarizeError(new Error("Body cannot be empty when content-type is set to 'application/json'"));
    expect(f.message).not.toContain('Body cannot');
    expect(f.detail).toContain('Body cannot be empty');
    expect(summarizeError(new Error('Failed to fetch')).message).toContain('サーバー');
  });

  test('日本語の文はそのまま要約になり、詳細は無い', () => {
    expect(summarizeError(new Error('コミットするファイルがありません'))).toEqual({ message: 'コミットするファイルがありません' });
  });

  test('失敗の詳細は <details> の中だけに入り、閉じた状態で出る', () => {
    const html = renderToStaticMarkup(
      createElement(ToastStack, { toasts: [], notices: [{ id: 1, kind: 'error', message: '取り込みで衝突しました', detail: 'hint: Resolve all conflicts manually' }], onDismiss() {} }),
    );
    expect(html).toContain('取り込みで衝突しました');
    expect(html).toMatch(/<details>\s*<summary>詳細を表示<\/summary>[^]*hint: Resolve[^]*<\/details>/);
    expect(html.replace(/<details>[^]*<\/details>/, '')).not.toContain('hint:');
    expect(html).toContain('role="alert"');
  });

  test('成功は status、閉じるボタンは失敗だけに付く', () => {
    const html = renderToStaticMarkup(createElement(ToastStack, { toasts: [], notices: [{ id: 1, kind: 'success', message: '保存しました' }], onDismiss() {} }));
    expect(html).toContain('保存しました');
    expect(html).toContain('role="status"');
    expect(html).not.toContain('閉じる');
  });

  test('7 操作（作成・保存・コミット・取り込み・送信・採用・削除）の成功文が日本語で揃う', () => {
    expect(Object.keys(SUCCESS).sort()).toEqual(['adopt', 'commit', 'create', 'delete', 'merge', 'push', 'save']);
    for (const m of Object.values(SUCCESS)) expect(m).toMatch(/[ぁ-ん]/);
    // 用語表: push→送信（push）は括弧付きで残す
    const text = Object.values(SUCCESS).join(' ').replace('送信（push）', '送信');
    expect(text).not.toMatch(/\b(commit|merge|push|run|ff)\b/i);
  });

  test('各画面が通知部品を呼ぶ（成功 7 操作と失敗）', () => {
    const wv = read('src/web/components/WorkspaceView.tsx');
    for (const k of ['save', 'commit', 'merge', 'push', 'delete']) expect(wv).toContain(`notify.success(SUCCESS.${k}`);
    expect(wv).toContain('notify.error(');
    const main = read('src/web/main.tsx');
    expect((main.match(/notify\.success\(SUCCESS\.adopt/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(read('src/web/components/CreateWorkspaceDialog.tsx')).toContain('notify.success(SUCCESS.create');
  });

  test('作業場バーにエラーを流さず、フォーム内に出したエラーは帯に出さない', () => {
    expect(read('src/web/components/WorkspaceView.tsx')).not.toContain('ErrorView');
    expect(read('src/web/main.tsx')).not.toMatch(/<CreateWorkspaceDialog[^>]*onError/);
  });

  test('トーストは 1 つの領域に並べ、失敗と成功で色が違う', () => {
    expect(rule('.toast-stack')).toMatch(/position:\s*fixed/);
    expect(rule('.toast-stack')).toMatch(/flex-direction:\s*column/);
    // デザインの決まり: 状態の色は役割表（:root の --state-*）から取り、直書きしない
    expect(rule('.toast.error')).toContain('var(--state-failed)');
    expect(rule('.toast.success')).toContain('var(--state-success)');
    const root = css.match(/:root\s*\{([^}]*)\}/)![1];
    expect(root).toMatch(/--state-failed:\s*#e06c75/);
    expect(root).toMatch(/--state-success:\s*#4caf50/);
  });

  test('デザインの決まり・使わないもの: 今回触った部品は余白・文字を変数で指定し、クリックする span/div と ID 表示が無い', () => {
    const added = ['.toast.success', '.toast.error', '.toast details', '.toast pre', '.editor-tabs .tab'].map(rule).join('\n');
    expect(added).not.toMatch(/(?<![\w-])(2|6|10|14|20)px/);
    expect(added).not.toMatch(/font-weight:\s*(?!400|600|var)/);
    expect(added).not.toMatch(/background(-color)?:\s*#/);
    for (const f of ['Toasts', 'EditorTabs', 'SplitEditor']) {
      expect(read(`src/web/components/${f}.tsx`), f).not.toMatch(/<(span|div)[^>]*onClick/);
    }
    // 生の英語のエラー文を直出ししない（詳細の折りたたみの中だけ）
    expect(read('src/web/components/Toasts.tsx')).not.toMatch(/\{n\.detail\}(?![^]*<\/details>)/);
  });
});

describe('項番 6: Monaco の再配置と欄のはみ出し防止', () => {
  test('エディタと差分の両方が automaticLayout: true', () => {
    const src = read('src/web/components/MonacoPanes.tsx');
    expect((src.match(/automaticLayout:\s*true/g) ?? []).length).toBe(2);
  });
  test('.editor-area・.changes-col は min-width:0 と overflow:hidden', () => {
    for (const sel of ['.editor-area', '.changes-col']) {
      expect(rule(sel), sel).toContain('min-width: 0');
      expect(rule(sel), sel).toMatch(/overflow(-x)?:\s*hidden/);
    }
  });
  test('.workspace-view の中央列は縮められる（1fr でなく minmax(0, 1fr)）', () => {
    expect(css).not.toMatch(/\.workspace-view\s*\{[^}]*\/\s*240px 1fr 260px/);
    expect(read('src/web/components/WorkspaceView.tsx')).toContain('px minmax(0, 1fr)');
  });
});

// 座標検査: Chrome が無ければ skip。styles.css を使い、1440→1280 に縮めたときに欄が重ならないことを測る
const chrome = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);
describe.skipIf(!chrome)('項番 6: 座標検査（1440→1280）', () => {
  test('中央の欄が右の変更欄に重ならず、コミット欄が画面内にある', async () => {
    const page = await chrome!.newPage({ viewport: { width: 1440, height: 900 } });
    try {
      await page.setContent(
        `<style>${css}</style><div class="layout"><header></header><div style="display:contents"><div class="workspace-view" style="grid-template-columns:240px minmax(0, 1fr) 260px;grid-template-rows:auto 1fr 260px">` +
          `<div class="ws-bar"></div><div class="file-tree"></div><div class="editor-area"><pre style="width:2000px;margin:0">wide content</pre></div>` +
          `<div class="changes-col"><textarea id="msg"></textarea></div><div class="terminal-area"></div></div></div></div>`,
      );
      for (const w of [1440, 1280]) {
        await page.setViewportSize({ width: w, height: 800 });
        const r = await page.evaluate(() => {
          const b = (s: string) => document.querySelector(s)!.getBoundingClientRect();
          return { ed: b('.editor-area'), ch: b('.changes-col'), msg: b('#msg'), vw: innerWidth };
        });
        expect(r.ed.right, `${w}: エディタが右の欄に重ならない`).toBeLessThanOrEqual(r.ch.left + 0.5);
        expect(r.ch.right, `${w}: 右の欄が画面内`).toBeLessThanOrEqual(r.vw + 0.5);
        expect(r.msg.right, `${w}: コミット欄が画面内`).toBeLessThanOrEqual(r.vw + 0.5);
      }
    } finally {
      await page.close();
    }
  });
});

const tab = (o: Partial<Tab> = {}): Tab => ({ path: 'src/app.ts', content: 'a', saved: 'a', ...o });
const diff = { path: 'src/app.ts', head: 'old', working: 'new' };

describe('項番 7: 差分をエディタのタブとして開く', () => {
  test('openDiffTab は「app.ts（差分）」のタブを足し、同じ差分は重ねず更新する', () => {
    const t1 = openDiffTab([tab()], diff);
    expect(t1).toHaveLength(2);
    expect(diffTabTitle('src/app.ts')).toBe('app.ts（差分）');
    expect(t1[1].diff).toEqual({ head: 'old', working: 'new' });
    const t2 = openDiffTab(t1, { ...diff, working: 'newer' });
    expect(t2).toHaveLength(2);
    expect(t2[1].diff?.working).toBe('newer');
    expect(t2[0].path).not.toBe(t2[1].path);
  });
  test('差分タブは未保存扱いにならず、保存と自動更新で触られない', async () => {
    const [d] = openDiffTab([], diff);
    expect(isDirty(d)).toBe(false);
    const api = { file: vi.fn(), writeFile: vi.fn() };
    expect(await saveTab(api as never, 'w', [d], d.path)).toEqual([d]);
    expect(await refreshTabs(api as never, 'w', [d])).toEqual([d]);
    expect(api.file).not.toHaveBeenCalled();
    expect(api.writeFile).not.toHaveBeenCalled();
  });
  test('タブの表示は「（差分）」付きで、× は button（キーでも閉じられる）', () => {
    const tabs = openDiffTab([tab()], diff);
    const html = renderToStaticMarkup(createElement(EditorTabs, { tabs, active: tabs[1].path, onSelect() {}, onClose() {} }));
    expect(html).toContain('app.ts（差分）');
    expect(html).toMatch(/<button[^>]*aria-label="app.ts（差分）を閉じる"/);
    expect(html).not.toMatch(/<span[^>]*onClick/);
  });
  test('差分タブがアクティブなら左右差分を出し、エディタは出さない', () => {
    const tabs = openDiffTab([tab()], diff);
    const Diff = (p: { original: string; modified: string }) => createElement('i', { className: 'fake-diff' }, `${p.original}>${p.modified}`);
    const Code = () => createElement('b', { className: 'fake-code' });
    const noop = () => {};
    const html = renderToStaticMarkup(
      createElement(SplitEditor, {
        split: false, onToggleSplit: noop, left: { tabs, active: tabs[1].path }, right: { tabs: [], active: null }, focus: 'left',
        Editor: Code, DiffEditor: Diff as never, onFocus: noop, onSelect: noop, onClose: noop, onChange: noop, onSave: noop, onTakeDisk: noop, onOverwrite: noop,
      }),
    );
    expect(html).toContain('old&gt;new');
    expect(html).not.toContain('fake-code');
  });
  test('WorkspaceView は差分を下の DiffPanel でなくタブとして開く', () => {
    const wv = read('src/web/components/WorkspaceView.tsx');
    expect(wv).toContain('openDiffTab(');
    expect(wv).not.toContain('<DiffPanel');
    expect(css).not.toMatch(/\.editor-area > \.diff-panel/);
  });
});
