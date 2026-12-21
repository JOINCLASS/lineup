import { readFileSync } from 'node:fs';
import { isAbsolute, join, normalize } from 'node:path';
import { hasConflictMarkers } from '../shared/conflictMarkers';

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
