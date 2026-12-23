import { readFileSync } from 'node:fs';
import { isAbsolute, join, normalize } from 'node:path';
import { hasConflictMarkers } from '../shared/conflictMarkers';
import { conflictSides, findConflictBlocks } from '../shared/conflictBlocks';

/** Workspace（cwd）の中で、競合マーカーが残っているファイル（読めない・Workspace の外は無視） */
export function conflictMarkerFiles(cwd: string, files: readonly string[]): string[] {
  return files.filter((f) => {
    const rel = normalize(f);
    if (isAbsolute(rel) || rel.startsWith('..')) return false;
    try {
      return hasConflictMarkers(readFileSync(join(cwd, rel), 'utf8'));
    } catch {
      return false;
    }
  });
}

export interface ConflictBlockDetail {
  /** 塊の先頭（<<<<<<< の行）の 1 始まりの行番号 */
  line: number;
  task: string[];
  main: string[];
}
export interface ConflictFileDetail {
  path: string;
  /** 残っている塊の数。0 なら印が消えている（解決済み） */
  marks: number;
  blocks: ConflictBlockDetail[];
}

/** 競合ファイルごとの塊（HEAD＝タスク側、取り込む側＝main 側）。読めない・Workspace の外のファイルは marks 0 */
export function conflictFileDetails(cwd: string, files: readonly string[]): ConflictFileDetail[] {
  return files.map((path) => {
    const rel = normalize(path);
    let text = '';
    if (!isAbsolute(rel) && !rel.startsWith('..')) {
      try {
        text = readFileSync(join(cwd, rel), 'utf8');
      } catch {
        /* 読めないファイルは印 0 */
      }
    }
    const lines = text.replace(/\r\n/g, '\n').split('\n');
    const blocks = findConflictBlocks(lines).map((b) => ({ line: b.start, ...conflictSides(lines, b) }));
    return { path, marks: blocks.length, blocks };
  });
}
