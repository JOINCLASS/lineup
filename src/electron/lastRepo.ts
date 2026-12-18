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

const RECENT_MAX = 8;

/** 最近開いたリポジトリ（新しい順・消えたフォルダは除く）。左上のリポジトリの切り替えに出す */
export function loadRecentRepos(file: string): string[] {
  try {
    const v = JSON.parse(readFileSync(file, 'utf8')) as { lastRepo?: unknown; recentRepos?: unknown };
    const list = [v.lastRepo, ...(Array.isArray(v.recentRepos) ? v.recentRepos : [])];
    const seen = new Set<string>();
    return list.filter((r): r is string => typeof r === 'string' && !!r && !seen.has(r) && !!seen.add(r) && existsSync(r) && statSync(r).isDirectory()).slice(0, RECENT_MAX);
  } catch {
    return [];
  }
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
  const before = Array.isArray(prev.recentRepos) ? prev.recentRepos.filter((r): r is string => typeof r === 'string') : [];
  const recentRepos = [repo, ...before.filter((r) => r !== repo)].slice(0, RECENT_MAX);
  writeFileSync(file, JSON.stringify({ ...prev, lastRepo: repo, recentRepos }, null, 2));
}
