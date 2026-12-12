import type { createApi } from './api';
import type { AdoptResult, RunGroup } from './types';

type Api = ReturnType<typeof createApi>;

/** 合計本数の上限（サーバーの MAX_CANDIDATES と同じ） */
export const MAX_TOTAL = 6;

export type Counts = Record<string, number>;

const total = (counts: Counts) => Object.values(counts).reduce((a, n) => a + (Number.isInteger(n) && n > 0 ? n : 0), 0);

/** 入力エラー文（問題なければ空文字） */
export function validateCounts(counts: Counts): string {
  if (Object.values(counts).some((n) => !Number.isInteger(n) || n < 0)) return '本数は 0 以上の整数にしてください';
  const t = total(counts);
  return t > MAX_TOTAL ? `合計本数は ${MAX_TOTAL} 以下にしてください（指定: ${t}）` : '';
}

export const countsToAgents = (counts: Counts) =>
  Object.entries(counts).filter(([, n]) => n > 0).map(([kind, count]) => ({ kind, count }));

export const canStartRun = (instruction: string, counts: Counts) =>
  instruction.trim() !== '' && total(counts) > 0 && validateCounts(counts) === '';

/** 開始: POST /api/runs（agents）→ 比較画面へ遷移。一部失敗は失敗理由を返す。全失敗は ApiError（理由付き）を投げる */
export async function startRun(
  api: Api,
  input: { instruction: string; baseBranch: string; shortName: string; counts: Counts; verifyCommand?: string },
  go: (href: string) => void,
): Promise<string[]> {
  const { counts, verifyCommand, ...rest } = input;
  const out = await api.createRun({ ...rest, agents: countsToAgents(counts), ...(verifyCommand?.trim() ? { verifyCommand: verifyCommand.trim() } : {}) });
  const id = encodeURIComponent(out.run.id);
  const ws = (out.run.items ?? []).map((i) => i.workspaceId);
  go(ws.length >= 2 ? `/runs/${id}/compare?left=${encodeURIComponent(ws[0])}&right=${encodeURIComponent(ws[1])}` : `/runs/${id}`);
  return out.failures.map((f) => `${f.branch}: ${f.reason}`);
}

export const adoptRun = (api: Api, runId: string, workspaceId: string, cleanup: boolean): Promise<AdoptResult> =>
  api.adoptRun(runId, workspaceId, cleanup);

const KEPT_REASON: [RegExp, string][] = [[/uncommitted|dirty|changes/i, '未コミットの変更があるため残しました']];
const MODE_LABEL: Record<AdoptResult['mode'], string> = { ff: '早送り', merge: '統合コミット' };

/** 採用結果の文。ID でなくブランチ名で、理由は日本語で出す（生の英語メッセージは出さない） */
export function adoptSummary(r: AdoptResult, nameOf: (workspaceId: string) => string): string {
  const kept = r.kept.map((k) => `${nameOf(k.workspaceId)}（${KEPT_REASON.find(([re]) => re.test(k.reason))?.[1] ?? '削除できなかったため残しました'}）`);
  return `採用しました（${MODE_LABEL[r.mode] ?? r.mode}）。削除 ${r.removed.length} 件${kept.length ? `、残し ${kept.join('、')}` : ''}`;
}

const LABEL: Record<string, string> = { running: '動作中', idle: '入力待ち', exited: '終了', none: '未起動', missing: '作業場なし' };
export const stateLabel = (s: string) => LABEL[s] ?? s;

/** 一覧用の状態の要約（例: 動作中 1 / 終了 1） */
export function summarize(run: Pick<RunGroup, 'items'>): string {
  const n = new Map<string, number>();
  for (const i of run.items) if (i.state) n.set(i.state, (n.get(i.state) ?? 0) + 1);
  return [...n].map(([s, c]) => `${stateLabel(s)} ${c}`).join(' / ') || '-';
}
