import type { createApi } from './api';
import type { AdoptResult, RunGroup } from './types';

type Api = ReturnType<typeof createApi>;

export const canStartRun = (instruction: string, kindIds: string[]) => instruction.trim() !== '' && kindIds.length > 0;

/** 開始: POST /api/runs → /runs/:id へ遷移。一部失敗は失敗理由を返す */
export async function startRun(
  api: Api,
  input: { instruction: string; baseBranch: string; shortName: string; kindIds: string[] },
  go: (href: string) => void,
): Promise<string[]> {
  const out = await api.createRun(input);
  go(`/runs/${encodeURIComponent(out.run.id)}`);
  return out.failures.map((f) => `${f.branch}: ${f.reason}`);
}

export const adoptRun = (api: Api, runId: string, workspaceId: string, cleanup: boolean): Promise<AdoptResult> =>
  api.adoptRun(runId, workspaceId, cleanup);

const LABEL: Record<string, string> = { running: '動作中', idle: '入力待ち', exited: '終了', none: '未起動', missing: '作業場なし' };
export const stateLabel = (s: string) => LABEL[s] ?? s;

/** 一覧用の状態の要約（例: 動作中 1 / 終了 1） */
export function summarize(run: Pick<RunGroup, 'items'>): string {
  const n = new Map<string, number>();
  for (const i of run.items) if (i.state) n.set(i.state, (n.get(i.state) ?? 0) + 1);
  return [...n].map(([s, c]) => `${stateLabel(s)} ${c}`).join(' / ') || '-';
}
