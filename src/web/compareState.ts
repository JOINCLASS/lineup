import type { createApi } from './api';
import type { RunGroup } from './types';

type Api = ReturnType<typeof createApi>;
export interface SideDiff {
  text: string;
  truncated: boolean;
}

/** 比較対象で「元ブランチ」を表す値 */
export const BASE = 'base';

export const compareHref = (runId: string, left: string, right: string) => {
  const q = new URLSearchParams();
  if (left) q.set('left', left);
  if (right) q.set('right', right);
  return `/runs/${encodeURIComponent(runId)}/compare${q.size ? `?${q}` : ''}`;
};

/** 片側の対象を切り替えてクエリ（URL）を更新する */
export function switchTarget(
  go: (href: string) => void,
  runId: string,
  cur: { left?: string; right?: string },
  side: 'left' | 'right',
  value: string,
) {
  const next = { left: cur.left ?? '', right: cur.right ?? '', [side]: value };
  go(compareHref(runId, next.left, next.right));
}

/** 対象の差分（元ブランチからの差分。未コミット含む）。元ブランチ自身は差分なし */
export async function loadSide(api: Api, run: Pick<RunGroup, 'baseBranch'>, target: string): Promise<SideDiff> {
  if (target === BASE) return { text: '', truncated: false };
  return api.workspaceDiff(target, run.baseBranch);
}
