// 競合マーカーの塊（<<<<<<< ======= >>>>>>>）を探し、「main 側」「タスク側」「両方」で置き換える。
// Workspace は Base（main）をタスクのブランチへ取り込むので、<<<<<<< 側（HEAD）がタスク側、>>>>>>> 側が main 側。

export interface ConflictBlock {
  /** 1 始まりの行番号 */
  start: number;
  mid: number;
  end: number;
}

export type ConflictChoice = 'main' | 'task' | 'both';

/** 3 つの印がそろった塊だけを返す（単独の `=======` は塊にしない） */
export function findConflictBlocks(lines: readonly string[]): ConflictBlock[] {
  const blocks: ConflictBlock[] = [];
  let start = 0;
  let mid = 0;
  lines.forEach((line, i) => {
    const n = i + 1;
    if (/^<{7}( |$)/.test(line)) {
      start = n;
      mid = 0;
    } else if (start && !mid && /^={7}$/.test(line)) mid = n;
    else if (start && mid && /^>{7}( |$)/.test(line)) {
      blocks.push({ start, mid, end: n });
      start = 0;
      mid = 0;
    }
  });
  return blocks;
}

/** 塊の本文（印の行を除く）。タスク側 = start と mid の間、main 側 = mid と end の間 */
export function conflictSides(lines: readonly string[], b: ConflictBlock): { task: string[]; main: string[] } {
  return { task: lines.slice(b.start, b.mid - 1), main: lines.slice(b.mid, b.end - 1) };
}

/** 選んだ側の行（両方は タスク側 → main 側 の順） */
export function resolveConflict(lines: readonly string[], b: ConflictBlock, choice: ConflictChoice): string[] {
  const s = conflictSides(lines, b);
  return choice === 'main' ? s.main : choice === 'task' ? s.task : [...s.task, ...s.main];
}
