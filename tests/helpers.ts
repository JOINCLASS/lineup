// テスト用: app.inject に Host（待ち受け中ならそのポート）と X-Workbench を既定で付ける。個別に指定した値が優先。
import type { FastifyInstance } from 'fastify';
import type { AddressInfo } from 'node:net';

export function withDefaults(app: FastifyInstance): FastifyInstance {
  const orig = app.inject.bind(app) as (o: unknown) => unknown;
  (app as unknown as { inject: unknown }).inject = (arg?: unknown) => {
    if (arg === undefined) return orig(undefined);
    const o = typeof arg === 'string' ? { url: arg, headers: undefined } : (arg as { headers?: Record<string, string> });
    const addr = app.server.address() as AddressInfo | null;
    const headers: Record<string, string> = { 'x-workbench': '1', ...(addr ? { host: `127.0.0.1:${addr.port}` } : {}), ...o.headers };
    return orig({ ...o, headers });
  };
  return app;
}

/** タスクの Agent を止め、running でなくなるまで待つ（作業中のタスクは Merge が拒否されるため） */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function stopTaskAgents(call: (m: any, u: string, b?: unknown) => Promise<{ json: any }>, workspaceId: string): Promise<void> {
  type A = { id: string; workspaceId: string; status: string };
  const mine = async () => {
    const r = await call('GET', '/api/agents');
    return ((typeof r.json === 'function' ? r.json() : r.json) as A[]).filter((x) => x.workspaceId === workspaceId);
  };
  for (const a of (await mine()).filter((x) => x.status !== 'exited')) await call('POST', `/api/agents/${a.id}/stop`);
  for (let i = 0; i < 100 && (await mine()).some((x) => x.status === 'running'); i++) await new Promise((r) => setTimeout(r, 50));
}
