/** 競合中のタスクを Merge できるか（タスク画面の「もう一度 Merge」と Workspace の「main へ Merge」で共有する 1 つの判定） */
export interface ConflictMergeInput {
  status?: string;
  conflictResolved?: boolean;
  conflictMarkers?: boolean;
}

export const CONFLICT_MARKER_REASON = '競合マーカー（<<<<<<< ======= >>>>>>>）がファイルに残っています。消して Commit してください';
export const CONFLICT_UNRESOLVED_REASON = '競合を直すと押せます';

/** 押せない理由（1 行）。押せるとき・競合中でないときは undefined */
export function conflictMergeReason(t: ConflictMergeInput | null | undefined, opts: { markersOnly?: boolean } = {}): string | undefined {
  if (!t || t.status !== 'conflict') return undefined;
  if (t.conflictMarkers) return CONFLICT_MARKER_REASON;
  // Workspace は Stage 後に Merge の確認へ進める（未解決の判定はサーバーの mergeTask が最終）。マーカーだけを理由にする
  if (!opts.markersOnly && !t.conflictResolved) return CONFLICT_UNRESOLVED_REASON;
  return undefined;
}

export const canMergeConflict = (t: ConflictMergeInput | null | undefined): boolean => conflictMergeReason(t) === undefined;
