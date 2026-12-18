// 最後に開いたリポジトリの保存と読み込み（userData 配下の JSON）。
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export function settingsFile(userDataDir: string): string {
  return join(userDataDir, 'settings.json');
}

/** 保存済みのリポジトリを返す。ファイルが無い・壊れている・フォルダが消えているときは undefined。 */
export function loadLastRepo(file: string): string | undefined {
  try {
    const v = (JSON.parse(readFileSync(file, 'utf8')) as { lastRepo?: unknown }).lastRepo;
    if (typeof v === 'string' && v && existsSync(v) && statSync(v).isDirectory()) return v;
  } catch {
    // 無し・壊れている
  }
  return undefined;
}

export function saveLastRepo(file: string, repo: string): void {
  mkdirSync(dirname(file), { recursive: true });
  let prev: Record<string, unknown> = {};
  try {
    const v = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    if (v && typeof v === 'object') prev = v as Record<string, unknown>;
  } catch {
    // 無し・壊れている
  }
  writeFileSync(file, JSON.stringify({ ...prev, lastRepo: repo }, null, 2));
}
