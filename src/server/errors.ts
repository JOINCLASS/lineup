// サーバーの例外を HTTP ステータスと {error, detail?} に分類する。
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
}

export interface Classified {
  status: number;
  body: ErrorBody;
}

// git の stderr が「状態の衝突」を示すときは 409、それ以外の git 失敗は 400
const GIT_CONFLICT = /already exists|already checked out|already used by worktree|contains modified or untracked|is locked|would be overwritten|conflict/i;

/** 1 行目を要点（error）、複数行なら全文を detail に入れる */
function split(message: string, fallback: string): ErrorBody {
  const text = message.trim() || fallback;
  const first = text.split('\n')[0];
  return text === first ? { error: first } : { error: first, detail: text };
}

export function classifyError(e: unknown): Classified {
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
  if (typeof http === 'number' && http >= 400 && http < 500) return { status: http, body: { error: message } };
  return { status: 500, body: { error: '内部エラー', detail: message } };
}
