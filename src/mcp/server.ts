// MCP サーバー本体（stdio / JSON-RPC）。稼働中の AI Workbench の HTTP API を呼ぶだけで、認証等の決まりはサーバー側に一箇所で保つ。

export class McpConfigError extends Error {}

export interface McpConfig {
  baseUrl: string;
  token: string;
}

export function resolveMcpConfig(env: Record<string, string | undefined>): McpConfig {
  const token = env.WORKBENCH_TOKEN;
  if (!token) {
    throw new McpConfigError('環境変数 WORKBENCH_TOKEN が未設定です。稼働中の AI Workbench のトークンを設定してください（接続先は WORKBENCH_URL、既定 http://127.0.0.1:4330）');
  }
  return { baseUrl: (env.WORKBENCH_URL || 'http://127.0.0.1:4330').replace(/\/+$/, ''), token };
}

type Args = Record<string, unknown>;
interface Tool {
  name: string;
  description: string;
  properties: Record<string, { type: string; description: string; items?: { type: string } }>;
  required: string[];
  /** HTTP 呼び出しへの変換 */
  request(a: Args): { method: 'GET' | 'POST'; path: string; query?: Record<string, unknown>; body?: unknown };
}

const s = (description: string) => ({ type: 'string', description });
const seg = (v: unknown, name: string): string => {
  if (typeof v !== 'string' || !v) throw new Error(`${name} は必須です`);
  return encodeURIComponent(v);
};

const TOOLS: Tool[] = [
  { name: 'list_workspaces', description: '作業場（worktree）の一覧', properties: {}, required: [], request: () => ({ method: 'GET', path: '/api/workspaces' }) },
  {
    name: 'create_workspace',
    description: '作業場を作成する（新規または既存ブランチ）',
    properties: { branch: s('ブランチ名') },
    required: ['branch'],
    request: (a) => ({ method: 'POST', path: '/api/workspaces', body: { branch: a.branch } }),
  },
  {
    name: 'start_agent',
    description: '作業場でエージェントを起動する',
    properties: { workspaceId: s('作業場 ID'), kindId: s('エージェント種別 ID'), prompt: s('最初の指示（任意）') },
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
    name: 'create_run',
    description: '並列で試す: 同じ指示を複数の種別に配り、種別ごとに作業場 try/<短い名前>-<種別> を作る',
    properties: {
      instruction: s('指示文'),
      baseBranch: s('元ブランチ（任意）'),
      shortName: s('短い名前（任意）'),
      kindIds: { type: 'array', items: { type: 'string' }, description: 'エージェント種別 ID の配列' },
    },
    required: ['instruction', 'kindIds'],
    request: (a) => ({ method: 'POST', path: '/api/runs', body: { instruction: a.instruction, baseBranch: a.baseBranch, shortName: a.shortName, kindIds: a.kindIds } }),
  },
  {
    name: 'get_diff',
    description: '作業場の差分（未コミットを含む）を取得する',
    properties: { workspaceId: s('作業場 ID'), base: s('比較元ブランチ（任意）') },
    required: ['workspaceId'],
    request: (a) => ({ method: 'GET', path: `/api/workspaces/${seg(a.workspaceId, 'workspaceId')}/diff`, query: { base: a.base } }),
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
    let req;
    try {
      req = t.request(args);
    } catch (e) {
      return { ok: false, text: (e as Error).message };
    }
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
        return reply({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'ai-workbench', version: '0.0.1' } });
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
