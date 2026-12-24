// T8: HTTP ルート一覧と MCP ツール一覧の対応表。未対応は理由つき除外リストにあるものだけ許す
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { buildApp } from '../src/server/app';
import { createMcp, mcpToolRequests } from '../src/mcp/server';
import { defineRoutes } from '../src/server/routes';

/** 'GET /api/workspaces/:id/file' 形式。:param は ':' に正規化する */
const norm = (method: string, path: string) => `${method} ${path.replace(/:[A-Za-z]+|~/g, ':')}`;

/** MCP ツールに対応しない HTTP ルートと、その理由（理由は必須） */
const EXCLUDED: Record<string, string> = {
  'GET /api': 'ルート一覧の自己記述。MCP は tools/list が同じ役割を持つ',
  'GET /api/events': 'SSE の常時接続。JSON-RPC の 1 往復に載らない（変化の監視は wait ツールで行う）',
  'GET /ws/terminal/:': 'WebSocket の人間向け端末。MCP は send_input / get_agent_output で代替する',
  'GET /ws/agent/:': 'WebSocket のストリーム。MCP は get_agent_output / wait_agent で代替する',
  'POST /api/tasks/:/restart': '止まった Agent の起動し直しは画面の「起動し直す」から行う（今回の MCP 範囲外）',
  'GET /api/repo':'リポジトリ情報は list_workspaces の結果で足りる。画面の初期表示用（今回の MCP 範囲外）',
  'GET /api/repo/branches': 'ブランチ一覧は画面の作成ダイアログ用。create_workspace の branch で指定できる（今回の MCP 範囲外）',
  'GET /api/workspaces/:/setup': '準備コマンドは人間が内容を確認して承認する操作（今回の MCP 範囲外）',
  'POST /api/workspaces/:/setup/approve': '準備コマンドの承認は人間の画面でのみ行う（安全の決まり）',
  'DELETE /api/workspaces/:': '作業場の削除は破壊的操作のため人間の画面に限る（今回の MCP 範囲外）',
  'GET /api/workspaces/:/terminals': '人間向け端末（WebSocket）の管理。エージェント操作は send_input で代替する',
  'POST /api/workspaces/:/terminals': '人間向け端末の追加。MCP には不要（今回の MCP 範囲外）',
  'DELETE /api/workspaces/:/terminals/:': '人間向け端末を閉じる操作。MCP には不要（今回の MCP 範囲外）',
  'GET /api/workspaces/:/tree': 'ファイルツリー表示用。MCP は read_file / search で足りる（今回の MCP 範囲外）',
  'GET /api/workspaces/:/files': 'ファイル一覧は画面の検索・補完用。search で代替できる（今回の MCP 範囲外）',
  'GET /api/workspaces/:/changes': '変更一覧は画面の表示用。get_diff で代替できる（今回の MCP 範囲外）',
  'POST /api/workspaces/:/unstage': 'stage の取り消しは画面の操作。stage_commit が stage と commit をまとめて行う（今回の MCP 範囲外）',
  'POST /api/workspaces/:/hunk': 'hunk 単位の stage/unstage は画面の差分操作用。エージェントは stage_commit でファイル単位にまとめて行う（今回の MCP 範囲外）',
  'GET /api/workspaces/:/capabilities': 'push・PR の可否表示用。push・PR 自体を MCP に出さないため不要',
  'POST /api/workspaces/:/push': '外部への送信は人間の確認（confirm）を要するため MCP に出さない（安全の決まり）',
  'POST /api/workspaces/:/pr': '外部への PR 作成は人間の確認（confirm）を要するため MCP に出さない（安全の決まり）',
  'GET /api/agent-kinds': 'エージェント種別の一覧。画面の選択肢用で、start_agent は kindId を直接受ける（今回の MCP 範囲外）',
  'POST /api/models': '画面の設定からユーザー設定へモデルを足す操作。Agent からは使わない',
  'POST /api/config-trust': '設定の承認は人間の画面でのみ行う（安全の決まり）。状態の取得は get_config_trust',
  'GET /api/settings': '画面の設定値の取得。MCP から扱う必要が無い（今回の MCP 範囲外）',
  'PUT /api/settings': '画面の設定値の更新。MCP から変更させない（今回の MCP 範囲外）',
  'POST /api/tasks/:/conflict/prepare': '競合修復の準備は画面の「Workspace で直す」用。MCP は task_send で指示を送れる（今回の MCP 範囲外）',
  'POST /api/tasks/:/conflict/fix': '競合修復の画面操作（「Agent に直させる」）。MCP は task_send で代替する（今回の MCP 範囲外）',
  'GET /api/task-options': 'タスク作成画面の選択肢。MCP の task_create は値を直接受ける（今回の MCP 範囲外）',
  'GET /api/concurrency': '左下・入力欄に出す同時実行の現在数。画面の表示用（今回の MCP 範囲外）',
  'PUT /api/task-options': '同時実行上限は画面の設定。MCP から変更させない（今回の MCP 範囲外）',
  'GET /api/workspaces/:/agents': '作業場ごとのエージェント一覧。画面の表示用（今回の MCP 範囲外）',
  'PATCH /api/tasks/:': 'タスク題名の更新は画面のパンくず編集用。MCP の task_create は題名を直接受ける（今回の MCP 範囲外）',
  'GET /api/stats/export': '本文なし実績の NDJSON 書き出し。JSON-RPC の 1 往復に載せず、人間が取り出す用途（今回の MCP 範囲外）',
  'GET /api/agents': 'エージェント全体の一覧。画面の表示用で、MCP は start_agent が返す ID を使う（今回の MCP 範囲外）',
};

/** HTTP 側の全ルート（app.ts が個別に足す SSE の /api/events を含む） */
const httpKeys = () => defineRoutes().map((r) => norm(r.method === 'WS' ? 'GET' : r.method, r.path)).concat('GET /api/events');
const mcpKeys = () => mcpToolRequests().map((r) => norm(r.method, r.path));

describe('HTTP ルートと MCP ツールの対応表', () => {
  test('全 HTTP ルートが MCP ツールに対応するか除外リストに載っている', () => {
    const covered = new Set(mcpKeys());
    const missing = [...new Set(httpKeys())].filter((k) => !covered.has(k) && !(k in EXCLUDED));
    expect(missing, `MCP 未対応で除外リストにも無いルート: ${missing.join(', ')}`).toEqual([]);
  });

  test('削除した runs・compare のルートが HTTP にも MCP にも除外リストにも無い', () => {
    const all = [...httpKeys(), ...mcpKeys(), ...Object.keys(EXCLUDED)];
    expect(all.filter((k) => /\/api\/(runs|compare)/.test(k))).toEqual([]);
  });

  test('除外リストの各項目に理由がある', () => {
    for (const [k, why] of Object.entries(EXCLUDED)) expect(why.trim().length, k).toBeGreaterThan(5);
  });

  test('除外リストに無い未対応ルートがあると検出される', () => {
    const covered = new Set(mcpKeys());
    const fake = [...httpKeys(), 'POST /api/new-route'];
    expect(fake.filter((k) => !covered.has(k) && !(k in EXCLUDED))).toEqual(['POST /api/new-route']);
  });

  test('除外リストに実在しないルートが残っていない', () => {
    const real = new Set(httpKeys());
    expect(Object.keys(EXCLUDED).filter((k) => !real.has(k))).toEqual([]);
  });

  test('除外リストのルートが MCP に対応済みなら外す', () => {
    const covered = new Set(mcpKeys());
    expect(Object.keys(EXCLUDED).filter((k) => covered.has(k))).toEqual([]);
  });

  test('MCP ツールの呼び先が実在する HTTP ルートである', () => {
    const real = new Set(httpKeys());
    expect(mcpKeys().filter((k) => !real.has(k))).toEqual([]);
  });
});

describe('MCP の merge は HTTP と同じ理由を返す', () => {
  test('メイン作業場が元ブランチと違うと isError で現在ブランチ名と元ブランチ名を含む', async () => {
    const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-par-'))), 'repo');
    mkdirSync(repo);
    const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' }).trim();
    g('init', '-q', '-b', 'main');
    g('config', 'user.email', 't@example.com');
    g('config', 'user.name', 't');
    g('config', 'commit.gpgsign', 'false');
    writeFileSync(join(repo, 'a.txt'), 'a\n');
    g('add', '.');
    g('commit', '-qm', 'init');
    const token = 'tok-par';
    const app = await buildApp({ repo, token });
    await app.listen({ port: 0, host: '127.0.0.1' });
    try {
      const port = (app.server.address() as { port: number }).port;
      const mcp = createMcp({ baseUrl: `http://127.0.0.1:${port}`, token });
      let n = 0;
      const tool = async (name: string, args: Record<string, unknown>) => {
        const res = (await mcp.handle({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } })) as {
          result: { isError?: boolean; content: Array<{ text: string }> };
        };
        return { isError: !!res.result.isError, text: res.result.content[0].text };
      };
      const ws = JSON.parse((await tool('create_workspace', { branch: 'feat/p' })).text);
      g('checkout', '-q', '-b', 'other');
      const r = await tool('merge', { workspaceId: ws.id, mode: 'ff' });
      expect(r.isError).toBe(true);
      expect(r.text).toContain('other');
      expect(r.text).toContain('main');
    } finally {
      await app.close();
    }
  }, 30_000);

  test('タスクの 7 ツールが HTTP と同じ 7 ルートを呼ぶ', () => {
    const got = mcpToolRequests()
      .filter((r) => r.tool.startsWith('task_'))
      .map((r) => `${r.tool} ${r.method} ${r.path.replace(/~/g, ':id')}`)
      .sort();
    expect(got).toEqual(
      [
        'task_create POST /api/tasks',
        'task_list GET /api/tasks',
        'task_get GET /api/tasks/:id',
        'task_send POST /api/tasks/:id/message',
        'task_verify POST /api/tasks/:id/verify',
        'task_complete POST /api/tasks/:id/complete',
        'task_abort POST /api/tasks/:id/abort',
      ].sort(),
    );
    const http = new Set(httpKeys());
    for (const r of mcpToolRequests().filter((x) => x.tool.startsWith('task_'))) expect(http.has(norm(r.method, r.path)), r.tool).toBe(true);
  });

  test('task_create は verifyCommand の省略・"" 明示を POST /api/tasks にそのまま渡す（既定値の解決は API 側 1 か所）', async () => {
    const { createServer } = await import('node:http');
    const bodies: Array<Record<string, unknown>> = [];
    const srv = createServer((req, res) => {
      let b = '';
      req.on('data', (c) => (b += c));
      req.on('end', () => {
        bodies.push(JSON.parse(b));
        res.setHeader('content-type', 'application/json');
        res.end('{}');
      });
    });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
    try {
      const port = (srv.address() as { port: number }).port;
      const mcp = createMcp({ baseUrl: `http://127.0.0.1:${port}`, token: 't' });
      const base = { title: 'T', prompt: 'p', kind: '調査', agentKind: 'claude', baseBranch: 'main' };
      for (const args of [base, { ...base, verifyCommand: '' }]) {
        await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'task_create', arguments: args } });
      }
      expect('verifyCommand' in bodies[0]).toBe(false);
      expect(bodies[1].verifyCommand).toBe('');
    } finally {
      srv.close();
    }
  });

  test('task_list は HTTP の GET /api/tasks と同じ結果を返す', async () => {
    const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wb-tpar-')));
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo });
    const store = realpathSync(mkdtempSync(join(tmpdir(), 'wb-tpar-s-')));
    const token = 'tok-tp';
    const app = await buildApp({ repo, token, taskStoreDir: store });
    await app.listen({ port: 0, host: '127.0.0.1' });
    try {
      const port = (app.server.address() as { port: number }).port;
      const mcp = createMcp({ baseUrl: `http://127.0.0.1:${port}`, token });
      const res = (await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'task_list', arguments: {} } })) as {
        result: { content: Array<{ text: string }> };
      };
      const http = await fetch(`http://127.0.0.1:${port}/api/tasks`, { headers: { authorization: `Bearer ${token}` } });
      expect(JSON.parse(res.result.content[0].text)).toEqual(await http.json());
    } finally {
      await app.close();
    }
  });
});
