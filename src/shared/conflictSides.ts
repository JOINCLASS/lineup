/**
 * 競合した Diff の左右の決め方（サーバーの内容取得と画面の帯の文言が、ここだけを見る）。
 * 左 = Base branch の最新、右 = タスクのブランチ（マージ途中でも HEAD はタスク側のまま）
 */
export interface ConflictSide { ref: string; label: string }

export function conflictSides(baseBranch: string, taskBranch?: string): { left: ConflictSide; right: ConflictSide } {
  return { left: { ref: baseBranch, label: baseBranch }, right: { ref: 'HEAD', label: taskBranch || 'タスク' } };
}

/** 競合の帯の文言。左右のときだけ「左・右」、1列のときは「上・下」（Monaco の1列は変更前が上） */
export function conflictNote(baseBranch: string, sideBySide: boolean): string {
  const s = conflictSides(baseBranch);
  return sideBySide ? `競合 · 左 ${s.left.label} 側 · 右 タスク側` : `競合 · 上 ${s.left.label} 側 · 下 タスク側`;
}
