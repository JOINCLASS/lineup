// Workspace 内の競合解決の案内（一覧・塊・次の一歩）。画面から切り離した純粋な関数

export interface ConflictGuideBlock {
  /** 塊の先頭（<<<<<<< の行）の 1 始まりの行番号 */
  line: number;
  task: string[];
  main: string[];
}
export interface ConflictGuideFile {
  path: string;
  /** 残っている塊の数。0 なら印が消えている */
  marks: number;
  blocks: ConflictGuideBlock[];
}

/** Merge を断られた応答（競合ファイルの一覧）から案内の元を作る。まだ印は付いていないので塊は無い */
export const guideFromRefusal = (files: readonly string[]): ConflictGuideFile[] => files.map((path) => ({ path, marks: 0, blocks: [] }));

export interface ConflictGuideSummary {
  /** merge の途中で、全ファイルの印が 0 */
  allResolved: boolean;
  resolved: number;
  remaining: number;
  /** 次の一歩（1 文） */
  step: string;
}

export function summarizeGuide(files: readonly ConflictGuideFile[], merging: boolean): ConflictGuideSummary {
  const n = files.length;
  if (!merging) {
    return { allResolved: false, resolved: 0, remaining: n, step: 'Base を取り込むと、競合のファイルに印が付きます。「Base を取り込んで直す」を押してください' };
  }
  const resolved = files.filter((f) => f.marks === 0).length;
  const remaining = n - resolved;
  if (n === 0) return { allResolved: false, resolved, remaining, step: '競合のファイルはありません' };
  if (remaining === 0) {
    const done = n === 1 ? '1 ファイルを直しました' : `${n} ファイルとも直しました`;
    return { allResolved: true, resolved, remaining, step: `${done}。Stage して Commit すると Merge できます` };
  }
  return { allResolved: false, resolved, remaining, step: `残り ${remaining} ファイル。塊の上のボタンで選んで保存してください` };
}
