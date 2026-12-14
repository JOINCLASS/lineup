import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';
import { createApi } from '../src/web/api';
import { Dashboard } from '../src/web/components/Dashboard';
import { AgentTabs } from '../src/web/components/AgentTabs';
import { Sidebar } from '../src/web/components/Sidebar';
import { TerminalTabs } from '../src/web/components/TerminalTabs';
import { ensureTerminals, terminalPath, deleteWorkspaceSafely } from '../src/web/terminalState';
import { agentTransitions, notifyTransitions, baseLabel } from '../src/web/dashboardState';
import { connectEvents } from '../src/web/useEvents';
import type { AgentSession, Workspace } from '../src/web/types';

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const ws = (o: Partial<Workspace> = {}): Workspace => ({ id: 'w1', path: '/r/w1', branch: 'feat', changedCount: 2, ahead: 1, behind: 3, isMain: false, ...o });
const agent = (o: Partial<AgentSession> = {}): AgentSession => ({ id: 'a1', workspaceId: 'w1', kindId: 'claude', status: 'running', exitCode: null, startedAt: 0, lastOutput: '', ...o });

describe('端末タブ', () => {
  test('＋で端末が追加され、閉じるで個別に消える', async () => {
    let list = [{ id: 't1', workspaceId: 'w1', pid: 1 }];
    const calls: string[] = [];
    const f = vi.fn(async (u: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${u}`);
      if (init?.method === 'POST') {
        const t = { id: 't2', workspaceId: 'w1', pid: 2 };
        list = [...list, t];
        return json(t);
      }
      if (init?.method === 'DELETE') {
        list = list.filter((t) => !u.endsWith('/' + t.id));
        return json({ ok: true });
      }
      return json(list);
    });
    const api = createApi(f as unknown as typeof fetch);
    await api.addTerminal('w1');
    expect((await api.terminals('w1')).map((t) => t.id)).toEqual(['t1', 't2']);
    await api.closeTerminal('w1', 't1');
    expect((await api.terminals('w1')).map((t) => t.id)).toEqual(['t2']);
    expect(calls).toContain('DELETE /api/workspaces/w1/terminals/t1');
    const html = renderToStaticMarkup(createElement(TerminalTabs, { terminals: list, active: 't2', onSelect() {}, onAdd() {}, onClose() {} }));
    expect(html).toContain('aria-label="Terminal を追加"');
    expect(html).toContain('Terminal 1');
    expect(html).toContain('aria-label="Terminal を閉じる"');
  });

  test('作業場を切り替えても同じ端末に再接続する（作り直さない）', async () => {
    const created: string[] = [];
    const api = {
      terminals: async () => [{ id: 't9', workspaceId: 'w1', pid: 1 }],
      addTerminal: async () => (created.push('x'), { id: 'new', workspaceId: 'w1', pid: 2 }),
    };
    const a = await ensureTerminals(api as never, 'w1');
    const b = await ensureTerminals(api as never, 'w1');
    expect(a.map((t) => t.id)).toEqual(['t9']);
    expect(b.map((t) => t.id)).toEqual(['t9']);
    expect(created).toEqual([]);
    expect(terminalPath('w1', 't9')).toBe('/ws/terminal/w1?term=t9');
    const empty = { terminals: async () => [], addTerminal: api.addTerminal };
    expect((await ensureTerminals(empty as never, 'w1')).map((t) => t.id)).toEqual(['new']);
  });
});

describe('稼働中の作業場の削除', () => {
  const running = { error: '稼働中のエージェント 1 件・端末 1 件がある', running: { agents: [{ id: 'a1' }], terminals: [{ id: 't1' }] } };
  test('409 で『止めて削除』確認が出て、承認で force=stop を送る', async () => {
    const urls: string[] = [];
    const f = vi.fn(async (u: string, init?: RequestInit) => {
      urls.push(`${init?.method} ${u}`);
      return u.includes('force=stop') ? json({ ok: true }) : json(running, 409);
    });
    const api = createApi(f as unknown as typeof fetch);
    const ask = vi.fn((_m: string) => true);
    expect(await deleteWorkspaceSafely(api, 'w1', ask)).toBe(true);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask.mock.calls[0][0]).toContain('止めて削除');
    expect(urls).toEqual(['DELETE /api/workspaces/w1', 'DELETE /api/workspaces/w1?force=stop']);
  });
  test('拒否すれば止めない', async () => {
    const f = vi.fn(async () => json(running, 409));
    const api = createApi(f as unknown as typeof fetch);
    expect(await deleteWorkspaceSafely(api, 'w1', () => false)).toBe(false);
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe('入力待ち・終了の印と通知', () => {
  test('agent-state の idle・exited でダッシュボードに印が出る', () => {
    const html = renderToStaticMarkup(
      createElement(Dashboard, {
        workspaces: [ws()],
        agents: [agent({ id: 'a1', status: 'idle' }), agent({ id: 'a2', status: 'exited', exitCode: 0 })],
        kinds: [],
        now: 0,
      }),
    );
    expect(html).toMatch(/class="mark idle"/);
    expect(html).toMatch(/class="mark exited"/);
    expect(html).toContain('入力待ち');
  });
  test('動作中には印が付かない', () => {
    const html = renderToStaticMarkup(createElement(Dashboard, { workspaces: [ws()], agents: [agent()], kinds: [], now: 0 }));
    expect(html).not.toContain('class="mark');
  });
  test('Electron の通知呼び出しが行われる', () => {
    const prev = new Map([
      ['a1', 'running'],
      ['a2', 'running'],
    ]);
    const next = [agent({ id: 'a1', status: 'idle' }), agent({ id: 'a2', status: 'running' }), agent({ id: 'a3', status: 'exited' })];
    const ts = agentTransitions(prev, next);
    expect(ts.map((t) => `${t.id}:${t.status}`)).toEqual(['a1:idle']);
    const made: Array<[string, unknown]> = [];
    class N {
      constructor(title: string, opts?: unknown) {
        made.push([title, opts]);
      }
    }
    notifyTransitions(ts, N as never);
    expect(made).toHaveLength(1);
    expect(made[0][0]).toContain('入力待ち');
  });
});

describe('一覧・数の自動更新', () => {
  test('workspace-added/removed のイベントが再読み込みなしに届く', () => {
    const listeners: Record<string, (m: { data: string }) => void> = {};
    class ES {
      addEventListener(t: string, fn: (m: { data: string }) => void) {
        listeners[t] = fn;
      }
      close() {}
    }
    const seen: string[] = [];
    connectEvents((e) => seen.push(e.type), undefined, ES as never);
    listeners['workspace-added']({ data: '{"id":"w2"}' });
    listeners['workspace-removed']({ data: '{"id":"w2"}' });
    expect(seen).toEqual(['workspace-added', 'workspace-removed']);
  });
  test('左の欄の Workspaces の件数は props に追随する（一覧は出さない）', () => {
    const one = renderToStaticMarkup(createElement(Sidebar, { workspaces: [ws()] }));
    const two = renderToStaticMarkup(createElement(Sidebar, { workspaces: [ws(), ws({ id: 'w2', branch: 'other', changedCount: 7 })] }));
    expect(one).toContain('Workspaces</span><span class="count num">1</span>');
    expect(two).toContain('Workspaces</span><span class="count num">2</span>');
    expect(two).not.toContain('other');
  });
});

describe('基準ブランチの ↑↓', () => {
  test('基準なしは理由を出して数を出さない', () => {
    const w = ws({ ahead: null, behind: null, baseReason: '基準ブランチ main が無い' });
    expect(baseLabel(w)).toBe('基準なし: 基準ブランチ main が無い');
    const html = renderToStaticMarkup(createElement(Dashboard, { workspaces: [w], agents: [agent()], kinds: [], now: 0 }));
    expect(html).toContain('基準なし');
    expect(html).not.toContain('↑');
  });
  test('detached は sha を表示する', () => {
    const w = ws({ detached: true, sha: 'abc1234', ahead: null, behind: null });
    const html = renderToStaticMarkup(createElement(Dashboard, { workspaces: [w], agents: [agent()], kinds: [], now: 0 }));
    expect(html).toContain('abc1234');
    expect(baseLabel(w)).toContain('abc1234');
  });
  test('通常は ↑↓ を出す', () => {
    expect(baseLabel(ws({ baseBranch: 'main' }))).toBe('↑1 ↓3 (main)');
  });
});

describe('空画面の案内', () => {
  test('空のダッシュボードに「＋作業場」の案内が出て、「並列で試す」は出ない', () => {
    const html = renderToStaticMarkup(createElement(Dashboard, { workspaces: [], agents: [], kinds: [], now: 0 }));
    expect(html).not.toContain('並列で試す');
    expect(html).not.toContain('試行');
    expect(html).toContain('New workspace');
  });
});

describe('要対応（needs-attention）の表示', () => {
  const na = (reason = 'このフォルダを claude が信頼していません。端末で Yes を選んでください') =>
    agent({ status: 'needs-attention', attentionReason: reason });
  const tabs = (a: AgentSession) =>
    renderToStaticMarkup(createElement(AgentTabs, { agents: [a], active: null, onSelect: () => {}, onStop: () => {}, onLaunch: () => {} }));
  const dash = (a: AgentSession) => renderToStaticMarkup(createElement(Dashboard, { workspaces: [ws()], agents: [a], kinds: [], now: 0 }));
  test('ダッシュボードに要対応の点と文字が出る', () => {
    const html = dash(na());
    expect(html).toMatch(/class="mark needs-attention"/);
    expect(html).toContain('要対応');
  });
  test('ダッシュボードに理由文が出る', () => {
    expect(dash(na())).toContain('端末で Yes を選んでください');
  });
  test('下のタブに要対応の点と文字が出る', () => {
    const html = tabs(na());
    expect(html).toMatch(/class="tab-dot needs-attention"/);
    expect(html).toContain('要対応');
    expect(html).toContain('端末で Yes を選んでください');
  });
  test('理由文は HTML として解釈されない', () => {
    const evil = '<img src=x onerror=alert(1)>';
    for (const html of [dash(na(evil)), tabs(na(evil))]) {
      expect(html).not.toContain('<img');
      expect(html).toContain('&lt;img');
    }
  });
  test('色だけに頼らず文字を併記する', () => {
    expect(dash(na())).toMatch(/●<\/span>[^<]*(<!-- -->)?[^<]*要対応/);
  });
});

describe('ホームのタスク一覧への置き換え', () => {
  test('/ はタスク一覧、旧ダッシュボードの端末一覧は /workspaces（作業場の既存画面）に残る', async () => {
    const { readFileSync } = await import('node:fs');
    const main = readFileSync('src/web/main.tsx', 'utf8');
    expect(main).toMatch(/route\.page === 'dashboard' && \(\s*<HomeScreen/);
    // /workspaces は共通の上の帯つきの WorkspacesView（旧 Dashboard の重ね置きはやめた）
    expect(main).toMatch(/route\.page === 'workspaces' && \(\s*<WorkspacesView [\s\S]*?agentGrid=\{<Dashboard /);
  });
});
