/** 競合中のタスクを Merge できるか（タスク画面の「もう一度 Merge」と Workspace の「main へ Merge」で共有する 1 つの判定） */
export interface ConflictMergeInput {
  status?: string;
  conflictResolved?: boolean;
  conflictMarkers?: boolean;
  /** merge の途中（MERGE_HEAD あり）。印が消えて保存しただけなら、要るのは Commit */
  merging?: boolean;
  /** 未解決の競合ファイル（理由の文に件数と名前を出す） */
  conflictFiles?: string[];
}

export const CONFLICT_UNRESOLVED_REASON = '競合を直すと押せます';
export const CONFLICT_COMMIT_REASON = 'Merge を確定する（Commit）と押せます';

const fileName = (p: string) => p.slice(p.lastIndexOf('/') + 1);

/** 印が残るときの理由。記号を並べず、件数・ファイル名・次の操作を言う */
export function conflictMarkerReason(files: readonly string[] | undefined): string {
  const n = files?.length ?? 0;
  if (n === 0) return '競合がファイルに残っています。塊の上のボタンで選んで保存してください';
  return `競合が ${n} ファイルに残っています（${files!.map(fileName).join('・')}）。塊の上のボタンで選んで保存してください`;
}

/** 押せない理由（1 行）。押せるとき・競合中でないときは undefined */
export function conflictMergeReason(t: ConflictMergeInput | null | undefined, opts: { markersOnly?: boolean } = {}): string | undefined {
  if (!t || t.status !== 'conflict') return undefined;
  if (t.conflictMarkers) return conflictMarkerReason(t.conflictFiles);
  // 直して保存しただけ（merge の途中）は、要る操作が Commit
  if (t.merging && !t.conflictResolved) return CONFLICT_COMMIT_REASON;
  // Workspace は Stage 後に Merge の確認へ進める（未解決の判定はサーバーの mergeTask が最終）。マーカーだけを理由にする
  if (!opts.markersOnly && !t.conflictResolved) return CONFLICT_UNRESOLVED_REASON;
  return undefined;
}

export const canMergeConflict = (t: ConflictMergeInput | null | undefined): boolean => conflictMergeReason(t) === undefined;
