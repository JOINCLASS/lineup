// サーバーの例外を HTTP ステータスと {error, detail?} に分類する。
import { realpathSync } from 'node:fs';
import { isAbsolute, relative } from 'node:path';
import { AgentError } from './agents';
import { FileExistsError, PathError, VersionConflictError } from './files';
import { GitError } from './git';
import { HttpError } from './routes';

export interface ErrorBody {
  error: string;
  detail?: string;
  /** 409（版の衝突）のときの現在のディスクの内容と版 */
  content?: string;
  version?: string;
  /** 409（稼働中あり）のときの稼働一覧 */
  running?: unknown;
  /** 409（採用の拒否など）の理由 */
  reason?: string;
}

export interface Classified {
  status: number;
  body: ErrorBody;
}

// git の stderr が「状態の衝突」を示すときは 409、それ以外の git 失敗は 400
const GIT_CONFLICT = /already exists|already checked out|already used by worktree|contains modified or untracked|is locked|would be overwritten|conflict|競合マーカーが残|未解決の競合/i;

/** 1 行目を要点（error）、複数行なら全文を detail に入れる */
function split(message: string, fallback: string): ErrorBody {
  const text = message.trim() || fallback;
  const first = text.split('\n')[0];
  return text === first ? { error: first } : { error: first, detail: text };
}

/** リポジトリ外の絶対パスの置換先（固定） */
export const REDACTED_PATH = '<path>';

// 区切り文字を含まない 2 区間以上の絶対パス（直前が単語・'.'・'/' なら相対パスの一部なので対象外）
const ABS_PATH = /(?<![\w./~-])\/[^\s'"`:;,()<>[\]{}|\\/]+(?:\/[^\s'"`:;,()<>[\]{}|\\/]*)+/g;

/** 文中の絶対パスを、リポジトリ内ならリポジトリ相対に、外なら固定の伏せ字にする */
export function sanitizePaths(text: string, repo?: string): string {
  const roots: string[] = [];
  if (repo) {
    roots.push(repo);
    try {
      const real = realpathSync(repo);
      if (real !== repo) roots.push(real);
    } catch {
      /* 実在しなければそのまま */
    }
  }
  return text.replace(ABS_PATH, (p) => {
    for (const root of roots) {
      const rel = relative(root, p);
      if (rel === '') return '.';
      if (rel !== '..' && !rel.startsWith('../') && !isAbsolute(rel)) return rel;
    }
    return REDACTED_PATH;
  });
}

function sanitizeBody(body: ErrorBody, repo?: string): ErrorBody {
  const out = { ...body, error: sanitizePaths(body.error, repo) };
  if (body.detail !== undefined) out.detail = sanitizePaths(body.detail, repo);
  if (body.reason !== undefined) out.reason = sanitizePaths(body.reason, repo);
  return out;
}

export function classifyError(e: unknown, repo?: string): Classified {
  const c = classifyRaw(e);
  return { status: c.status, body: sanitizeBody(c.body, repo) };
}

function classifyRaw(e: unknown): Classified {
  const err = e as { message?: unknown; code?: unknown; status?: unknown; statusCode?: unknown };
  const message = typeof err?.message === 'string' ? err.message : String(e);
  if (e instanceof VersionConflictError) return { status: 409, body: { error: e.message, content: e.content, version: e.version } };
  if (e instanceof GitError) {
    return { status: GIT_CONFLICT.test(message) ? 409 : 400, body: split(message, 'git が失敗した') };
  }
  if (err?.code === 'ENOENT') return { status: 404, body: { error: '見つからない', detail: message } };
  if (e instanceof HttpError && e.extra) return { status: e.status, body: { error: e.message, ...e.extra } };
  if (e instanceof HttpError || e instanceof AgentError) return { status: e.status, body: { error: e.message } };
  if (e instanceof FileExistsError) return { status: 409, body: { error: e.message } };
  if (e instanceof PathError) return { status: 400, body: { error: e.message } };
  const http = typeof err?.status === 'number' ? err.status : err?.statusCode;
  if (typeof http === 'number' && http >= 400 && http < 500 && typeof (e as { reason?: unknown }).reason === 'string') {
    return { status: http, body: { error: message, reason: (e as { reason: string }).reason } };
  }
  if (typeof http === 'number' && http >= 400 && http < 500) return { status: http, body: { error: message } };
  return { status: 500, body: { error: '内部エラー', detail: message } };
}
