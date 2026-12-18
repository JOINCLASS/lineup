// 監査 作業項目 14 の完了の条件（docs/audit-items-11-20.md）を DOM・ソースで確かめる
//   14 作業場の作成をモーダルにする … ダッシュボード（左の欄の「＋作業場」・作成モーダル）
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { CreateWorkspaceDialog } from '../src/web/components/CreateWorkspaceDialog';
import { Dashboard } from '../src/web/components/Dashboard';
import { Sidebar } from '../src/web/components/Sidebar';
import { AgentTabs } from '../src/web/components/AgentTabs';
import type { AgentKind, AgentSession, Workspace } from '../src/web/types';

const read = (p: string) => readFileSync(p, 'utf8');
const noop = () => {};

const ws = (id: string, branch: string): Workspace => ({ id, branch, path: `/w/${id}`, changedCount: 0 }) as unknown as Workspace;
const agent: AgentSession = { id: 'a1', workspaceId: 'w1', kindId: 'fake-a', status: 'idle', exitCode: null, startedAt: 0, lastOutput: '' };
const kinds: AgentKind[] = [{ id: 'fake-a', label: '擬似エージェントA', command: 'a', args: [], installed: true }];

describe('項番 14: 作業場の作成をモーダルにする', () => {
  test('作成はモーダル（dialog）で開く', () => {
    const html = renderToStaticMarkup(createElement(CreateWorkspaceDialog, { api: {} as never, onCreated: noop, onCancel: noop }));
    expect(html).toContain('modal-backdrop');
    expect(html).toMatch(/role="dialog"[^>]*aria-modal="true"/);
    expect(html).toContain('Workspace を作成');
    expect(html).toContain('stack-form');
  });
  test('「New workspace」は Workspaces 画面にあり（左の欄には無い）、インラインの作成フォームを置かない', () => {
    const side = renderToStaticMarkup(createElement(Sidebar, { workspaces: [] }));
    expect(side).not.toContain('New workspace');
    const dash = renderToStaticMarkup(createElement(Dashboard, { workspaces: [], agents: [], kinds: [], now: 0, onAdd: noop }));
    expect(dash).toMatch(/<button[^>]*>New workspace<\/button>/);
    const main = read('src/web/main.tsx');
    expect(main).not.toMatch(/route\.page === 'dashboard' && <CreateWorkspaceDialog/);
    expect(main).toMatch(/\{creating && \(\s*<CreateWorkspaceDialog/);
  });
  test('作成後はその作業場へ移動する', () => {
    const main = read('src/web/main.tsx');
    expect(main).toMatch(/onCreated=\{\(id\)[^}]*workspaceHref\(id\)/s);
  });
  test('作業場に着いたら「Agent を起動」が帯の右に出る（設計 9.9: ghost sm）', () => {
    const html = renderToStaticMarkup(createElement(AgentTabs, { agents: [], kinds, active: null, onSelect: noop, onStop: noop, onLaunch: noop }));
    expect(html).toMatch(/<button[^>]*class="btn ghost sm[^"]*"[^>]*><svg[^>]*aria-hidden="true"[\s\S]*<\/svg>Agent を起動<\/button>/);
  });
  test('ダッシュボードの最上部が一覧になる', () => {
    const html = renderToStaticMarkup(createElement(Dashboard, { workspaces: [ws('w1', 'feat/a')], agents: [agent], kinds, now: 1 }));
    expect(html.startsWith('<div class="grid">')).toBe(true);
  });
});
