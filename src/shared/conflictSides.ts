/**
 * 競合した Diff の左右の決め方（サーバーの内容取得と画面の帯の文言が、ここだけを見る）。
 * 左 = Base branch の最新、右 = タスクのブランチ（マージ途中でも HEAD はタスク側のまま）
 */
export interface ConflictSide { ref: string; label: string }

export function conflictSides(baseBranch: string, taskBranch?: string): { left: ConflictSide; right: ConflictSide } {
  return { left: { ref: baseBranch, label: baseBranch }, right: { ref: 'HEAD', label: taskBranch || 'タスク' } };
}
