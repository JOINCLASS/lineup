// MCP サーバー本体（stdio / JSON-RPC）。稼働中の Lineup の HTTP API を呼ぶだけで、認証等の決まりはサーバー側に一箇所で保つ。

import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export class McpConfigError extends Error {}

/**
 * MCP protocolVersion。仕様: https://modelcontextprotocol.io/specification/ （versioning ページ）。
 * 確認結果: 現行版は 2025-11-25（2025-06-18 → 2025-11-25）。ただし実装時（2026-12-12）は
 * 実行環境から Web 検索の権限が得られず、公式サイトを再確認できていない。知識に基づく値なので、
 * 新しい版が出ていれば先頭に追加すること。
 * 旧版 2024-11-05 は既存コードが返していた版。2025-03-26 / 2025-06-18 も、本サーバーが使う
 * initialize / ping / tools/list / tools/call の範囲では互換のため対応済みとして扱う。
 * ネゴシエーション: クライアントの版が対応済みならそれを、無い・未対応なら最新を返す。
 */
export const SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'] as const;
export const LATEST_PROTOCOL_VERSION = SUPPORTED_PROTOCOL_VERSIONS[0];

function negotiateProtocolVersion(requested: unknown): string {
  return typeof requested === 'string' && (SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested) ? requested : LATEST_PROTOCOL_VERSION;
}

export interface McpConfig {
  baseUrl: string;
  token: string;
}

/** トークンファイル <dir>/token を読む。無い・読めない・権限過大・空なら原因を示して McpConfigError */
function readTokenFile(dir: string): string {
  const file = join(dir, 'token');
  let text: string;
  try {
    const st = statSync(file);
    if (!st.isFile()) throw new McpConfigError(`トークンファイル ${file} が通常のファイルではありません`);
    if ((st.mode & 0o077) !== 0) throw new McpConfigError(`トークンファイル ${file} の権限が過大です（600 にしてください）`);
    text = readFileSync(file, 'utf8').trim();
  } catch (e) {
    if (e instanceof McpConfigError) throw e;
    throw new McpConfigError(
      (e as NodeJS.ErrnoException).code === 'ENOENT'
        ? `トークンファイル ${file} がありません。Lineup を一度起動するか、環境変数 WORKBENCH_TOKEN を設定してください（「トークンを保存しない」設定ではファイルは作られません）`
        : `トークンファイル ${file} を読めません: ${(e as Error).message}`,
    );
  }
  if (!text) throw new McpConfigError(`トークンファイル ${file} が空です`);
  return text;
}

/** トークンは環境変数 WORKBENCH_TOKEN を優先し、無ければトークンファイル（WORKBENCH_CONFIG_DIR か ~/.config/ai-workbench の token）から読む */
export function resolveMcpConfig(env: Record<string, string | undefined>): McpConfig {
  const token = env.WORKBENCH_TOKEN || readTokenFile(env.WORKBENCH_CONFIG_DIR || join(homedir(), '.config', 'ai-workbench'));
  return { baseUrl: (env.WORKBENCH_URL || 'http://127.0.0.1:4330').replace(/\/+$/, ''), token };
}

interface Req {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  query?: Record<string, unknown>;
  body?: unknown;
}
const WAIT_MAX = 600;
type Args = Record<string, unknown>;
interface Tool {
  name: string;
  description: string;
  properties: Record<string, { type: string | string[]; description: string; items?: { type: string } }>;
  required: string[];
  /** HTTP 呼び出しへの変換 */
  request(a: Args): Req | Req[];
}

const s = (description: string) => ({ type: 'string', description });
const seg = (v: unknown, name: string): string => {
  if (typeof v !== 'string' || !v) throw new Error(`${name} は必須です`);
  return encodeURIComponent(v);
};

const ws = (a: Args) => `/api/workspaces/${seg(a.workspaceId, 'workspaceId')}`;

const taskId = { taskId: s('タスク ID') };
const tk = (a: Args) => `/api/tasks/${seg(a.taskId, 'taskId')}`;

const TOOLS: Tool[] = [
  {
    name: 'task_create',
    description: 'タスクを作成する（Workspaceを作りエージェントを起動して指示を渡す）',
    properties: { title: s('題名'), prompt: s('指示文'), kind: s('種類'), agentKind: s('エージェント種別 ID'), model: s('モデル名'), baseBranch: s('元ブランチ'), effort: s('effort（任意）'), verifyCommand: s('検証コマンド（承認済み設定の中から。任意）') },
    required: ['title', 'prompt', 'kind', 'agentKind', 'model', 'baseBranch'],
    request: (a) => ({ method: 'POST', path: '/api/tasks', body: { title: a.title, prompt: a.prompt, kind: a.kind, agentKind: a.agentKind, model: a.model, baseBranch: a.baseBranch, effort: a.effort, verifyCommand: a.verifyCommand } }),
  },
  { name: 'task_list', description: 'タスクの一覧（状態つき。要対応が先頭）', properties: {}, required: [], request: () => ({ method: 'GET', path: '/api/tasks' }) },
  {
    name: 'stats_models',
    description: '種類×（種別・モデル）ごとの成績の集計。kind で種類を絞り込める',
    properties: { kind: s('種類（任意）') },
    required: [],
    request: (a) => ({ method: 'GET', path: '/api/stats/models', query: { kind: a.kind as string | undefined } }),
  },
  {
    name: 'stats_recommend',
    description: '種類ごとの推奨の種別・モデルと根拠（無ければ理由）',
    properties: { kind: s('種類') },
    required: ['kind'],
    request: (a) => ({ method: 'GET', path: '/api/stats/recommend', query: { kind: a.kind as string | undefined } }),
  },
  { name: 'task_get', description: 'タスクの詳細', properties: taskId, required: ['taskId'], request: (a) => ({ method: 'GET', path: tk(a) }) },
  {
    name: 'task_send',
    description: 'タスクのエージェントへ追加の指示を送る',
    properties: { ...taskId, message: s('指示') },
    required: ['taskId', 'message'],
    request: (a) => ({ method: 'POST', path: `${tk(a)}/message`, body: { message: a.message } }),
  },
  { name: 'task_verify', description: 'タスクの検証コマンドを実行する。結果の stale が true なら検証中にコードが変わった古い結果で、合格として扱わない', properties: taskId, required: ['taskId'], request: (a) => ({ method: 'POST', path: `${tk(a)}/verify` }) },
  { name: 'task_complete', description: 'タスクを完了にする（commit して元ブランチへ取り込む）', properties: { ...taskId, acknowledgeUnverified: { type: 'boolean', description: '検証が不合格・未実行でも Merge する了承（任意）' } }, required: ['taskId'], request: (a) => ({ method: 'POST', path: `${tk(a)}/complete`, ...(a.acknowledgeUnverified === true ? { body: { acknowledgeUnverified: true } } : {}) }) },
  { name: 'task_abort', description: 'タスクをやめる（エージェントを止め、Workspaceとブランチを破棄する）', properties: { ...taskId, confirmDiscardDirty: { type: 'boolean', description: '未コミットの変更を失ってもやめる了承（任意）' } }, required: ['taskId'], request: (a) => ({ method: 'POST', path: `${tk(a)}/abort`, ...(a.confirmDiscardDirty === true ? { body: { confirmDiscardDirty: true } } : {}) }) },
  { name: 'agents_status', description: '各 Agent の場所・版・状態（使える／未導入／ログインが必要／不明）・導入コマンド例', properties: {}, required: [], request: () => ({ method: 'GET', path: '/api/agents/status' }) },
  { name: 'agents_rescan', description: 'ログインシェルから PATH を取り直して Agent を再検出する', properties: {}, required: [], request: () => ({ method: 'POST', path: '/api/agents/rescan' }) },
  { name: 'list_workspaces', description: 'Workspace（worktree）の一覧', properties: {}, required: [], request: () => ({ method: 'GET', path: '/api/workspaces' }) },
  {
    name: 'create_workspace',
    description: 'Workspaceを作成する（新規または既存ブランチ）',
    properties: { branch: s('ブランチ名') },
    required: ['branch'],
    request: (a) => ({ method: 'POST', path: '/api/workspaces', body: { branch: a.branch } }),
  },
  {
    name: 'start_agent',
    description: 'Workspaceでエージェントを起動する',
    properties: { workspaceId: s('Workspace ID'), kindId: s('エージェント種別 ID'), prompt: s('最初の指示（任意）') },
    required: ['workspaceId', 'kindId'],
    request: (a) => ({ method: 'POST', path: `/api/workspaces/${seg(a.workspaceId, 'workspaceId')}/agents`, body: { kindId: a.kindId, prompt: a.prompt } }),
  },
  {
    name: 'wait_agent',
    description: 'エージェントが idle / exited になるまで待つ',
    properties: { agentId: s('エージェント ID'), until: s('idle | exited'), timeout: { type: 'number', description: '秒（既定 30、最大 600）' } },
    required: ['agentId', 'until'],
    request: (a) => ({ method: 'GET', path: `/api/agents/${seg(a.agentId, 'agentId')}/wait`, query: { until: a.until, timeout: a.timeout } }),
  },
  {
    name: 'get_agent_output',
    description: 'エージェントの出力の末尾を取得する',
    properties: { agentId: s('エージェント ID'), tail: { type: 'number', description: '文字数（既定 4000）' } },
    required: ['agentId'],
    request: (a) => ({ method: 'GET', path: `/api/agents/${seg(a.agentId, 'agentId')}/output`, query: { tail: a.tail, plain: '1' } }),
  },
  {
    name: 'get_diff',
    description: 'Workspaceの差分（未コミットを含む）を取得する',
    properties: { workspaceId: s('Workspace ID'), base: s('比較元ブランチ（任意）') },
    required: ['workspaceId'],
    request: (a) => ({ method: 'GET', path: `/api/workspaces/${seg(a.workspaceId, 'workspaceId')}/diff`, query: { base: a.base } }),
  },
  {
    name: 'send_input',
    description: 'エージェントへ入力を送る',
    properties: { agentId: s('エージェント ID'), data: s('送る文字列') },
    required: ['agentId', 'data'],
    request: (a) => ({ method: 'POST', path: `/api/agents/${seg(a.agentId, 'agentId')}/input`, body: { data: a.data } }),
  },
  {
    name: 'stop_agent',
    description: 'エージェントを停止する',
    properties: { agentId: s('エージェント ID') },
    required: ['agentId'],
    request: (a) => ({ method: 'POST', path: `/api/agents/${seg(a.agentId, 'agentId')}/stop` }),
  },
  {
    name: 'read_file',
    description: 'Workspaceのファイルを読む',
    properties: { workspaceId: s('Workspace ID'), path: s('相対パス') },
    required: ['workspaceId', 'path'],
    request: (a) => ({ method: 'GET', path: `/api/workspaces/${seg(a.workspaceId, 'workspaceId')}/file`, query: { path: a.path } }),
  },
  {
    name: 'write_file',
    description: 'Workspaceのファイルを書く（リポジトリ外・.git はサーバーが拒否する）',
    properties: { workspaceId: s('Workspace ID'), path: s('相対パス'), content: s('内容'), baseVersion: s('読んだときの版（任意）') },
    required: ['workspaceId', 'path', 'content'],
    request: (a) => ({ method: 'PUT', path: `/api/workspaces/${seg(a.workspaceId, 'workspaceId')}/file`, body: { path: a.path, content: a.content, baseVersion: a.baseVersion } }),
  },
  {
    name: 'stage_commit',
    description: '指定ファイルを stage して commit する',
    properties: { workspaceId: s('Workspace ID'), files: { type: 'array', items: { type: 'string' }, description: '相対パスの配列' }, message: s('commit メッセージ') },
    required: ['workspaceId', 'files', 'message'],
    request: (a) => {
      const base = `/api/workspaces/${seg(a.workspaceId, 'workspaceId')}`;
      return [
        { method: 'POST', path: `${base}/stage`, body: { files: a.files } },
        { method: 'POST', path: `${base}/commit`, body: { message: a.message } },
      ];
    },
  },
  {
    name: 'merge',
    description: 'Workspaceのブランチを元ブランチへ merge する（衝突時は 409）',
    properties: { workspaceId: s('Workspace ID'), mode: s('ff | merge（既定 ff）') },
    required: ['workspaceId'],
    request: (a) => ({ method: 'POST', path: `/api/workspaces/${seg(a.workspaceId, 'workspaceId')}/merge`, body: { mode: a.mode } }),
  },
  {
    name: 'wait',
    description: `エージェントが完了（exited）または入力待ち（idle）になるまで待つ。タイムアウトは timedOut: true。上限 ${WAIT_MAX} 秒`,
    properties: {
      agentId: s('エージェント ID'),
      until: s('idle | exited（既定 idle）'),
      timeout: { type: 'number', description: `秒（既定 30、最大 ${WAIT_MAX}）` },
      since: { type: ['string', 'number'], description: 'now（呼出し以降の出力のみ）または出力の位置（send_input の position）。指定すると output・position・truncated を返す' },
    },
    required: ['agentId'],
    request: (a) => {
      const t = a.timeout === undefined ? 30 : Number(a.timeout);
      if (!Number.isFinite(t) || t < 0) throw new Error('timeout が不正です');
      return { method: 'GET', path: `/api/agents/${seg(a.agentId, 'agentId')}/wait`, query: { until: a.until ?? 'idle', timeout: Math.min(t, WAIT_MAX), since: a.since } };
    },
  },
  {
    name: 'search',
    description: 'Workspaceの全体検索（固定文字列。最大 500 件）',
    properties: { workspaceId: s('Workspace ID'), q: s('検索語'), case: { type: 'boolean', description: '大文字小文字を区別する（既定 false）' } },
    required: ['workspaceId', 'q'],
    request: (a) => ({ method: 'GET', path: `${ws(a)}/search`, query: { q: a.q, case: a.case } }),
  },
  {
    name: 'replace_preview',
    description: '一括置換のプレビュー（ファイルは変えない）。置換前後の行と各ファイルの版を返す。検索と同じ上限で、超過時は truncated: true',
    properties: { workspaceId: s('Workspace ID'), q: s('検索語（固定文字列）'), replace: s('置換語'), case: { type: 'boolean', description: '大文字小文字を区別する（既定 false）' } },
    required: ['workspaceId', 'q', 'replace'],
    request: (a) => ({ method: 'POST', path: `${ws(a)}/replace/preview`, body: { q: a.q, replace: a.replace, case: a.case } }),
  },
  {
    name: 'replace_apply',
    description: '一括置換の適用。files は [{path, version, lines?}]（version はプレビューで得た版。違うファイルは書かず status 409 で個別に返す）',
    properties: {
      workspaceId: s('Workspace ID'),
      q: s('検索語'),
      replace: s('置換語'),
      case: { type: 'boolean', description: '大文字小文字を区別する（既定 false）' },
      files: { type: 'array', description: '[{path, version, lines?: 行番号の配列}]', items: { type: 'object' } },
    },
    required: ['workspaceId', 'q', 'replace', 'files'],
    request: (a) => ({ method: 'POST', path: `${ws(a)}/replace/apply`, body: { q: a.q, replace: a.replace, case: a.case, files: a.files } }),
  },
  {
    name: 'create_file',
    description: 'ファイルを新規作成する（既存パスは 409。親フォルダも作られるので、フォルダは dir/.gitkeep のように作る）',
    properties: { workspaceId: s('Workspace ID'), path: s('相対パス'), content: s('内容（任意）') },
    required: ['workspaceId', 'path'],
    request: (a) => ({ method: 'POST', path: `${ws(a)}/file/create`, body: { path: a.path, content: a.content } }),
  },
  {
    name: 'delete_file',
    description: 'ファイルを削除する',
    properties: { workspaceId: s('Workspace ID'), path: s('相対パス') },
    required: ['workspaceId', 'path'],
    request: (a) => ({ method: 'DELETE', path: `${ws(a)}/file`, query: { path: a.path } }),
  },
  {
    name: 'rename_file',
    description: 'ファイルまたはフォルダの名前を変える（同名が在れば 409）',
    properties: { workspaceId: s('Workspace ID'), from: s('元の相対パス'), to: s('新しい相対パス') },
    required: ['workspaceId', 'from', 'to'],
    request: (a) => ({ method: 'POST', path: `${ws(a)}/file/rename`, body: { from: a.from, to: a.to } }),
  },
  {
    name: 'folder_info',
    description: 'フォルダの中身の数（再帰的なファイル数・フォルダ数）',
    properties: { workspaceId: s('Workspace ID'), path: s('相対パス') },
    required: ['workspaceId', 'path'],
    request: (a) => ({ method: 'GET', path: `${ws(a)}/folder`, query: { path: a.path } }),
  },
  {
    name: 'delete_folder',
    description: 'フォルダを中身ごと削除する（元に戻せない）',
    properties: { workspaceId: s('Workspace ID'), path: s('相対パス') },
    required: ['workspaceId', 'path'],
    request: (a) => ({ method: 'DELETE', path: `${ws(a)}/folder`, query: { path: a.path } }),
  },
  {
    name: 'get_config_trust',
    description: 'workbench.config.json の承認状態・内容・SHA-256（GET /api/config-trust。承認操作は人間の画面で行う）',
    properties: {},
    required: [],
    request: () => ({ method: 'GET', path: '/api/config-trust' }),
  },
];

interface Rpc {
  jsonrpc: '2.0';
  id?: number | string | null;
  method: string;
  params?: unknown;
}

export function createMcp(cfg: McpConfig, fetchImpl: typeof fetch = fetch) {
  async function callApi(t: Tool, args: Args): Promise<{ ok: boolean; text: string }> {
    let reqs: Req[];
    try {
      const r = t.request(args);
      reqs = Array.isArray(r) ? r : [r];
    } catch (e) {
      return { ok: false, text: (e as Error).message };
    }
    let last = { ok: true, text: '' };
    for (const req of reqs) {
      last = await callOne(req); // 複数段のツールは最初の失敗で止める
      if (!last.ok) break;
    }
    return last;
  }

  async function callOne(req: Req): Promise<{ ok: boolean; text: string }> {
    const url = new URL(cfg.baseUrl + req.path);
    for (const [k, v] of Object.entries(req.query ?? {})) if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    const timeoutMs = req.path.endsWith('/wait') ? 620_000 : 60_000;
    try {
      const res = await fetchImpl(url, {
        method: req.method,
        headers: {
          authorization: `Bearer ${cfg.token}`,
          'x-workbench': '1',
          ...(req.body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
      return { ok: res.ok, text: await res.text() };
    } catch (e) {
      return { ok: false, text: `API に接続できません (${cfg.baseUrl}): ${(e as Error).message}` };
    }
  }

  async function handle(msg: Rpc): Promise<object | null> {
    const reply = (result: unknown) => ({ jsonrpc: '2.0', id: msg.id ?? null, result });
    const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id: msg.id ?? null, error: { code, message } });
    if (msg.id === undefined) return null; // 通知には返さない
    switch (msg.method) {
      case 'initialize':
        return reply({ protocolVersion: negotiateProtocolVersion((msg.params as { protocolVersion?: unknown } | undefined)?.protocolVersion), capabilities: { tools: {} }, serverInfo: { name: 'Lineup', version: '0.0.1' } });
      case 'ping':
        return reply({});
      case 'tools/list':
        return reply({
          tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: { type: 'object', properties: t.properties, required: t.required } })),
        });
      case 'tools/call': {
        const p = (msg.params ?? {}) as { name?: string; arguments?: Args };
        const tool = TOOLS.find((t) => t.name === p.name);
        if (!tool) return fail(-32602, `未知のツール: ${p.name}`);
        const r = await callApi(tool, p.arguments ?? {});
        return reply({ content: [{ type: 'text', text: r.text }], ...(r.ok ? {} : { isError: true }) });
      }
      default:
        return fail(-32601, `未対応のメソッド: ${msg.method}`);
    }
  }

  return { handle };
}

/** 対応表テスト用: 各ツールが呼ぶ HTTP のメソッドとパス（引数はダミー値） */
export function mcpToolRequests(): Array<{ tool: string; method: string; path: string }> {
  const dummy = new Proxy({}, { get: (_t, k) => (k === 'timeout' || k === 'since' ? undefined : '~') }) as Args;
  return TOOLS.flatMap((t) => [t.request(dummy)].flat().map((r) => ({ tool: t.name, method: r.method, path: r.path.split('?')[0] })));
}
