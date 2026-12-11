import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { createApi } from '../src/web/api';
import { bindTerminal, wsUrl } from '../src/web/terminalBinding';
import { LaunchDialog } from '../src/web/components/LaunchDialog';
import { AgentTabs } from '../src/web/components/AgentTabs';
import { ComparePage } from '../src/web/components/ComparePage';

const ws = (id: string, branch: string) => ({ id, path: '/r/' + id, branch, changedCount: 0, ahead: 0, behind: 0, isMain: false });

class FakeSocket {
  sent: string[] = [];
  readyState = 1;
  onmessage: ((e: { data: string }) => void) | null = null;
  onopen: (() => void) | null = null;
  send(d: string) {
    this.sent.push(d);
  }
  close() {}
}
class FakeTerm {
  written: string[] = [];
  dataCb: (d: string) => void = () => {};
  resizeCb: (s: { cols: number; rows: number }) => void = () => {};
  cols = 80;
  rows = 24;
  write(d: string) {
    this.written.push(d);
  }
  onData(cb: (d: string) => void) {
    this.dataCb = cb;
  }
  onResize(cb: (s: { cols: number; rows: number }) => void) {
    this.resizeCb = cb;
  }
}

describe('xterm 端末の WebSocket 接続', () => {
  test('出力を端末へ書き、入力とリサイズを送る', () => {
    const s = new FakeSocket();
    const t = new FakeTerm();
    bindTerminal(s as never, t);
    s.onopen?.();
    expect(JSON.parse(s.sent[0])).toEqual({ type: 'resize', cols: 80, rows: 24 });
    s.onmessage?.({ data: 'hello' });
    expect(t.written).toEqual(['hello']);
    t.dataCb('ls\r');
    expect(JSON.parse(s.sent[1])).toEqual({ type: 'input', data: 'ls\r' });
    t.resizeCb({ cols: 100, rows: 30 });
    expect(JSON.parse(s.sent[2])).toEqual({ type: 'resize', cols: 100, rows: 30 });
  });
  test('URL とトークン', () => {
    expect(wsUrl({ protocol: 'http:', host: 'h:1' }, '/ws/terminal/w1')).toBe('ws://h:1/ws/terminal/w1');
    expect(wsUrl({ protocol: 'https:', host: 'h' }, '/ws/agent/a', 't k')).toBe('wss://h/ws/agent/a?token=t%20k');
  });
});

describe('起動ダイアログ', () => {
  const kinds = [
    { id: 'claude', label: 'Claude Code', command: 'claude', args: [], installed: true },
    { id: 'aider', label: 'Aider', command: 'aider', args: [], installed: false },
  ];
  test('未導入の種別は選べず「未導入」と出る', () => {
    const html = renderToStaticMarkup(createElement(LaunchDialog, { kinds, onLaunch() {}, onCancel() {} }));
    expect(html).toMatch(/<option[^>]*disabled[^>]*>[^<]*Aider[^<]*未導入/);
    expect(html).not.toMatch(/<option[^>]*disabled[^>]*>[^<]*Claude/);
    expect(html).toContain('最初の指示');
  });
});

describe('エージェントの操作', () => {
  test('起動・入力・停止の API を呼ぶ', async () => {
    const calls: [string, string | undefined, unknown][] = [];
    const api = createApi((async (u: string, init?: RequestInit) => {
      calls.push([u, init?.method, init?.body && JSON.parse(String(init.body))]);
      return new Response('{"ok":true}');
    }) as unknown as typeof fetch);
    await api.startAgent('w1', 'cat', 'hi');
    await api.agentInput('a1', 'x\r');
    await api.stopAgent('a1');
    expect(calls).toEqual([
      ['/api/workspaces/w1/agents', 'POST', { kindId: 'cat', prompt: 'hi' }],
      ['/api/agents/a1/input', 'POST', { data: 'x\r' }],
      ['/api/agents/a1/stop', 'POST', {}],
    ]);
  });
  test('タブに種別・状態があり、停止ボタンがある', () => {
    const a = (id: string, status: 'running' | 'exited') => ({
      id,
      workspaceId: 'w1',
      kindId: 'claude',
      status,
      exitCode: status === 'exited' ? 0 : null,
      startedAt: 0,
      lastOutput: '',
    });
    const html = renderToStaticMarkup(
      createElement(AgentTabs, { agents: [a('a1', 'running'), a('a2', 'exited')], active: 'a1', onSelect() {}, onStop() {}, onLaunch() {} }),
    );
    expect(html).toContain('claude');
    expect(html).toContain('停止');
    expect(html).toContain('終了');
  });
});

describe('比較画面', () => {
  test('2作業場を選ぶと変更ファイル一覧と左右比較が出る', () => {
    const html = renderToStaticMarkup(
      createElement(ComparePage, {
        workspaces: [ws('l', 'feat/a'), ws('r', 'feat/b')],
        left: 'l',
        right: 'r',
        result: { base: 'abc', left: [{ status: 'M', path: 'a.ts' }], right: [{ status: 'A', path: 'b.ts' }] },
        file: { path: 'a.ts', base: 'x', left: 'y', right: 'z' },
        selected: 'a.ts',
        onSelectWorkspaces() {},
        onSelectFile() {},
        Editor: ({ original, modified }: { original: string; modified: string }) =>
          createElement('div', { className: 'fake' }, original + '|' + modified),
      }),
    );
    expect(html).toContain('比較');
    expect(html).toContain('a.ts');
    expect(html).toContain('b.ts');
    expect(html).toContain('y|z');
  });
  test('未選択でも選択欄が出る（未ログイン表示）', () => {
    const html = renderToStaticMarkup(
      createElement(ComparePage, { workspaces: [], onSelectWorkspaces() {}, onSelectFile() {}, Editor: () => null }),
    );
    expect(html).toContain('<select');
    expect(html).toContain('変更ファイル');
  });
});
