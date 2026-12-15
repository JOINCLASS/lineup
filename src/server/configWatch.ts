// FR-7: workbench.config.json の変更を検知して events に配る（内容のハッシュを周期的に比べる。読むだけでリポジトリには書かない）。
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { WorkbenchEvent } from './events';

const hashOf = (repo: string): string | null => {
  try {
    return createHash('sha256').update(readFileSync(join(repo, 'workbench.config.json'))).digest('hex');
  } catch {
    return null;
  }
};

/** 設定ファイルの内容が変わるたびに config-changed を emit する。戻り値で停止 */
export function watchConfig(repo: string, emit: (e: WorkbenchEvent) => void, intervalMs = 1000): () => void {
  let last = hashOf(repo);
  const timer = setInterval(() => {
    const cur = hashOf(repo);
    if (cur === last) return;
    last = cur;
    emit({ type: 'config-changed', data: { hash: cur } });
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
