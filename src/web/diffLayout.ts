
// Diff の並び（左右 / 上下）と競合の表示。設計 3.1: 左右は各列が読める幅（440px × 2）のとき
export const SIDE_BY_SIDE_MIN_WIDTH = 880;

export const sideBySideFor = (width: number) => width >= SIDE_BY_SIDE_MIN_WIDTH;

/** 競合の帯の文言。左右のときだけ「左・右」、1列のときは「上・下」（Monaco の1列は変更前が上） */
export const conflictNote = (base: string, sideBySide: boolean) =>
  sideBySide ? `競合 · 左 ${base} 側 · 右 タスク側` : `競合 · 上 ${base} 側 · 下 タスク側`;

/**
 * 競合の印（<<<<<<< ======= >>>>>>>）を含む本文を、Base 側（original）とタスク側（modified）に分ける。
 * 印の行そのものは出さない（追加の行として見せない）。印が無ければそのまま返す
 */
export function splitConflict(original: string, modified: string): { original: string; modified: string } {
  if (!/^<<<<<<< /m.test(modified)) return { original, modified };
  const ours: string[] = [];
  const theirs: string[] = [];
  let part: 'both' | 'ours' | 'base' | 'theirs' = 'both';
  const lines = modified.split('\n');
  const tail = lines[lines.length - 1] === '' ? lines.pop() : undefined;
  for (const l of lines) {
    if (part === 'both' && l.startsWith('<<<<<<<')) part = 'ours';
    else if (part === 'ours' && l.startsWith('|||||||')) part = 'base';
    else if ((part === 'ours' || part === 'base') && l === '=======') part = 'theirs';
    else if (part === 'theirs' && l.startsWith('>>>>>>>')) part = 'both';
    else {
      if (part === 'both' || part === 'ours') ours.push(l);
      if (part === 'both' || part === 'theirs') theirs.push(l);
    }
  }
  if (tail !== undefined) {
    ours.push(tail);
    theirs.push(tail);
  }
  return { original: ours.join('\n'), modified: theirs.join('\n') };
}
