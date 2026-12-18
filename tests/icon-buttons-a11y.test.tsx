import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { WorkspaceBar } from '../src/web/components/WorkspaceBar';
import { TerminalTabs } from '../src/web/components/TerminalTabs';
import { AgentTabs } from '../src/web/components/AgentTabs';
import { EditorTabs } from '../src/web/components/EditorTabs';
import { HomeView } from '../src/web/components/Home';
import { Sidebar } from '../src/web/components/Sidebar';
import { LoadErrorGuide } from '../src/web/components/ErrorBoundary';
import { GitPanel } from '../src/web/components/GitPanel';

const noop = () => {};
const ws: any = { id: 'w', branch: 'b', path: '/a/b/c', isMain: false };
const el = (c: any, p: any) => renderToStaticMarkup(createElement(c, p));

describe('アイコンだけのボタン', () => {
  const htmls = [
    el(WorkspaceBar, { workspace: ws, onPalette: noop, onSearch: noop, onSplit: noop, onSettings: noop, onHelp: noop, onDelete: noop }),
    el(TerminalTabs, { terminals: [{ id: 't1' }], active: 't1', onSelect: noop, onAdd: noop, onClose: noop }),
    el(AgentTabs, { agents: [{ id: 'a', kindId: 'x', status: 'exited' }, { id: 'b', kindId: 'x', status: 'running' }], kinds: [], active: null, onSelect: noop, onStop: noop, onClose: noop, onLaunch: noop }),
    el(EditorTabs, { tabs: [{ path: 'a.ts' }], active: 'a.ts', onSelect: noop, onClose: noop }),
    el(LoadErrorGuide, { message: 'm', onReload: noop }),
  ];
  test('すべて空でない aria-label と title を持ち、アイコンは aria-hidden', () => {
    const iconOnly = htmls.flatMap((h) => [...h.matchAll(/<button[^>]*icon-btn[^>]*>.*?<\/button>/g)].map((m) => m[0]));
    expect(iconOnly.length).toBeGreaterThanOrEqual(9);
    for (const b of iconOnly) {
      expect(b).toMatch(/aria-label="[^"]+"/);
      expect(b).toMatch(/title="[^"]+"/);
      expect(b).toMatch(/<svg[^>]*aria-hidden="true"/);
    }
  });
  test('aria-label が旧文言と同じ意味', () => {
    const all = htmls.join('');
    for (const l of ['ファイルを開く', '検索', 'エディタを左右に分ける', 'Terminal を閉じる', 'Terminal を追加', '閉じる', '停止', '再読み込み', 'a.tsを閉じる']) {
      expect(all).toContain(`aria-label="${l}"`);
    }
  });
});

describe('アイコン＋文字ボタン', () => {
  test('ホーム: 絞り込みは svg と文字、アイコンだけのボタンは aria-label を持つ', () => {
    // 絞り込みは一覧があるときだけ出る（空の画面には出さない。T7）
    const t = { id: 'a', title: 't', prompt: 'p', kind: 'k', agentKind: 'claude', model: 'm', baseBranch: 'main', workspaceId: 'w', status: 'active', createdAt: '', updatedAt: '', state: 'working' };
    const h = el(HomeView, { tasks: [t], now: 0, agentLabel: (k: string) => k, composer: null });
    expect(h).toMatch(/<button[^>]*class="btn ghost"[^>]*><svg[^>]*aria-hidden="true"[\s\S]*<\/svg>Agent/);
    expect(h).toMatch(/<button[^>]*class="btn ghost icon-only"[^>]*aria-label="題名で絞り込む"/);
  });
  test('Sidebar: New task', () => {
    const h = el(Sidebar, { workspaces: [] });
    expect(h).toMatch(/<a[^>]*class="btn primary md block new-task"[^>]*><svg[^>]*aria-hidden="true"[\s\S]*<\/svg><span class="nl">New task<\/span>/);
  });
  test('AgentTabs: Agent を起動', () => {
    const h = el(AgentTabs, { agents: [], kinds: [], active: null, onSelect: noop, onStop: noop, onLaunch: noop });
    expect(h).toMatch(/class="btn ghost sm[^"]*"[^>]*><svg[^>]*aria-hidden="true"[\s\S]*<\/svg>Agent を起動/);
  });
  test('GitPanel: Commit / Push / Create PR', () => {
    const h = el(GitPanel, {
      changes: [{ path: 'a', status: 'M', staged: true }], message: 'm', mergeMode: 'ff', conflicts: [],
      caps: { git: true, remote: true, gh: true } as any, onToggle: noop, onMessage: noop, onCommit: noop, onMergeMode: noop, onMerge: noop, onPush: noop, onPr: noop,
    });
    expect(h).toMatch(/class="btn primary[^"]*"[^>]*><svg[^>]*aria-hidden="true"[\s\S]*<\/svg>Commit/);
    for (const t of ['Push', 'Create PR']) expect(h).toMatch(new RegExp(`<button[^>]*><svg[^>]*aria-hidden="true"[^>]*>[\\s\\S]*?</svg>${t}`));
  });
});
