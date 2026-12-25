// Claude Code のトークン集計（~/.claude/projects/<Workspace>/*.jsonl の message.usage）と費用計算。
// 読むのはWorkspaceに対応するディレクトリ直下の *.jsonl のみ。実パスがそのディレクトリ内でなければ読まない。
import { createReadStream } from 'node:fs';
import { readdir, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join, sep } from 'node:path';
import { createInterface } from 'node:readline';
import type { ModelPrice, Task, TokenCounts } from '../shared/task';
import { computeCodexUsage, computeGeminiUsage, findSessionFile, modelMatches } from './tokenUsageAdapters';

export interface TokenUsageResult {
  tokens: TokenCounts | null;
  cost: { amount: number; currency: string } | null;
}

export interface TokenUsageOptions {
  agentKind: string;
  /** タスクのモデル。指定時、記録に別モデルと書かれた行（同じ Workspace の別 Agent）は数えない */
  model?: string;
  workdir: string;
  /** タスク作成時刻（ms）。この時刻以降の行を数える */
  startMs: number;
  /** 完了・やめる時刻（ms）。この時刻より後の行は数えない */
  endMs: number;
  price?: ModelPrice;
  homeDir?: string;
  /** Claude: 起動時に --session-id で渡した ID。指定時はその jsonl だけを数える */
  sessionId?: string;
  /** Codex・Gemini: Agent の起動時刻（ms）と PID。これらで結び付けたセッションだけを数える */
  launchedAtMs?: number;
  pid?: number;
  /** Codex・Gemini: 同じ Workspace で起動した全 Agent の起動時刻（ms）。セッションを直前の起動に割り当てる */
  launchesMs?: number[];
  /** Codex・Gemini: タスクに保存したセッションファイルの実パス。指定時はそのファイルだけを数える */
  sessionFile?: string;
}

/** Workspaceパス → Claude Code のプロジェクトディレクトリ名（英数字以外を - に置換） */
export function claudeProjectDirName(workdir: string): string {
  return workdir.replace(/[^a-zA-Z0-9]/g, '-');
}

const NONE: TokenUsageResult = { tokens: null, cost: null };

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0;
}

export { modelMatches };

async function sumFile(file: string, startMs: number, endMs: number, acc: Required<TokenCounts>, model?: string): Promise<void> {
  const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const text of rl) {
    if (!text.trim()) continue;
    try {
      const row = JSON.parse(text);
      const t = typeof row?.timestamp === 'string' ? Date.parse(row.timestamp) : NaN;
      if (!Number.isFinite(t) || t < startMs || t > endMs) continue;
      const u = row?.message?.usage;
      if (!u || typeof u !== 'object') continue;
      if (!modelMatches(row?.message?.model, model)) continue;
      acc.input += num(u.input_tokens);
      acc.cacheRead += num(u.cache_read_input_tokens);
      acc.cacheWrite += num(u.cache_creation_input_tokens);
      acc.output += num(u.output_tokens);
    } catch {
      // 壊れた行は飛ばす
    }
  }
}

export interface LimitHitsResult {
  limitHits: number;
  limitWaitMs: number;
}

/** resetsAt は Unix 秒・Unix ミリ秒・ISO 文字列のいずれも受ける。読めなければ NaN */
function parseResetsAt(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v < 1e11 ? v * 1000 : v;
  if (typeof v === 'string' && v.trim()) return /^\d+(\.\d+)?$/.test(v.trim()) ? parseResetsAt(Number(v)) : Date.parse(v);
  return NaN;
}

/**
 * 会話記録 JSONL（1 ファイル）から、[startMs, endMs] 内の上限ヒット（rate_limit_info の rejected / rate_limit_error）を数える。
 * 待ち時間は「ヒット時刻 → resetsAt」。終了時刻で打ち切り、負値は 0。同じ resetsAt は 1 回。
 * 本文は保持せず、回数と時間のみ返す。読めない・壊れた場合は 0 / 0（例外にしない）。
 */
export async function computeLimitHits(opts: { file: string; startMs: number; endMs: number }): Promise<LimitHitsResult> {
  const seen = new Set<number>();
  let limitHits = 0;
  let limitWaitMs = 0;
  try {
    const rl = createInterface({ input: createReadStream(opts.file, { encoding: 'utf8' }), crlfDelay: Infinity });
    for await (const text of rl) {
      if (!text.includes('rate_limit')) continue;
      try {
        const row = JSON.parse(text);
        const t = typeof row?.timestamp === 'string' ? Date.parse(row.timestamp) : NaN;
        if (!Number.isFinite(t) || t < opts.startMs || t > opts.endMs) continue;
        const info = row?.rate_limit_info;
        const err = row?.rate_limit_error;
        const rejected = info && typeof info === 'object' && info.status === 'rejected';
        if (!rejected && !(err && typeof err === 'object')) continue;
        const reset = parseResetsAt((rejected ? info : err).resetsAt);
        if (Number.isFinite(reset)) {
          if (seen.has(reset)) continue;
          seen.add(reset);
          limitWaitMs += Math.max(0, Math.min(reset, opts.endMs) - t);
        }
        limitHits += 1;
      } catch {
        // 壊れた行は飛ばす
      }
    }
  } catch {
    return { limitHits: 0, limitWaitMs: 0 };
  }
  return { limitHits, limitWaitMs };
}

export interface RecentLimit {
  hitAt: string;
  resetsAt: string;
}

export const RECENT_LIMIT_WINDOW_MS = 5 * 3_600_000;

/** 1 ファイルから、[now-5h, now] 内にヒットした行のうち最新の resetsAt を返す。無い・読めない場合は null */
export async function latestFileLimit(file: string, nowMs: number): Promise<RecentLimit | null> {
  let best: { t: number; reset: number } | null = null;
  try {
    const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
    for await (const text of rl) {
      if (!text.includes('rate_limit')) continue;
      try {
        const row = JSON.parse(text);
        const t = typeof row?.timestamp === 'string' ? Date.parse(row.timestamp) : NaN;
        if (!Number.isFinite(t) || t > nowMs || nowMs - t > RECENT_LIMIT_WINDOW_MS) continue;
        const info = row?.rate_limit_info;
        const err = row?.rate_limit_error;
        const rejected = info && typeof info === 'object' && info.status === 'rejected';
        if (!rejected && !(err && typeof err === 'object')) continue;
        const reset = parseResetsAt((rejected ? info : err).resetsAt);
        if (!Number.isFinite(reset)) continue;
        if (!best || reset > best.reset) best = { t, reset };
      } catch {
        // 壊れた行は飛ばす
      }
    }
  } catch {
    return null;
  }
  return best ? { hitAt: new Date(best.t).toISOString(), resetsAt: new Date(best.reset).toISOString() } : null;
}

/**
 * Agent 種別ごとの直近 5 時間の最新上限ヒット。上限情報が取れる種別（Claude）のみ対象で、
 * 取れない種別（Codex 等）・ヒット無しはキーごと含めない。nowMs は注入できる。
 */
export async function computeRecentLimits(opts: { agentKinds: string[]; workdirs: string[]; nowMs: number; homeDir?: string }): Promise<Record<string, RecentLimit>> {
  const out: Record<string, RecentLimit> = {};
  if (!opts.agentKinds.includes('claude')) return out;
  let latest: RecentLimit | null = null;
  for (const wd of opts.workdirs) {
    try {
      for (const f of (await claudeJsonlFiles(wd, opts.homeDir)) ?? []) {
        const r = await latestFileLimit(f, opts.nowMs);
        if (r && (!latest || Date.parse(r.resetsAt) > Date.parse(latest.resetsAt))) latest = r;
      }
    } catch {
      continue;
    }
  }
  if (latest) out.claude = latest;
  return out;
}

/** 費用（価格と同じ通貨）。cacheRead・cacheWrite の単価が無ければ入力単価の 0.1 倍・1.25 倍 */
export function tokenCost(t: TokenCounts, p: ModelPrice): number {
  const read = p.cacheRead ?? p.input * 0.1;
  const write = p.cacheWrite ?? p.input * 1.25;
  return (t.input * p.input + t.output * p.output + (t.cacheRead ?? 0) * read + (t.cacheWrite ?? 0) * write) / 1_000_000;
}

/** Workspace に対応する Claude Code のプロジェクトディレクトリ直下の *.jsonl の実パス一覧。範囲外のディレクトリなら null、読めないファイルは除く */
async function claudeJsonlFiles(workdir: string, homeDir?: string): Promise<string[] | null> {
  const root = join(homeDir ?? homedir(), '.claude', 'projects');
  // Claude Code は実パス（/var → /private/var 等）からディレクトリ名を作る
  const real = await realpath(workdir).catch(() => workdir);
  const dir = await realpath(join(root, claudeProjectDirName(real)));
  if (!dir.startsWith((await realpath(root)) + sep)) return null;
  const out: string[] = [];
  for (const name of await readdir(dir)) {
    if (!name.endsWith('.jsonl')) continue;
    try {
      const f = await realpath(join(dir, name));
      if (f.startsWith(dir + sep) && (await stat(f)).isFile()) out.push(f);
    } catch {
      continue;
    }
  }
  return out;
}

/** タスク実行期間の上限ヒットを Claude の会話記録から数える。読めない・Claude 以外は 0 / 0（例外にしない） */
export async function computeTaskLimitHits(opts: { agentKind: string; workdir: string; startMs: number; endMs: number; homeDir?: string }): Promise<LimitHitsResult> {
  const total = { limitHits: 0, limitWaitMs: 0 };
  if (opts.agentKind !== 'claude') return total;
  try {
    for (const f of (await claudeJsonlFiles(opts.workdir, opts.homeDir)) ?? []) {
      const r = await computeLimitHits({ file: f, startMs: opts.startMs, endMs: opts.endMs });
      total.limitHits += r.limitHits;
      total.limitWaitMs += r.limitWaitMs;
    }
  } catch {
    return { limitHits: 0, limitWaitMs: 0 };
  }
  return total;
}

export async function computeTokenUsage(opts: TokenUsageOptions): Promise<TokenUsageResult> {
  if (opts.agentKind === 'codex' || opts.agentKind === 'gemini') {
    const a = { workdir: opts.workdir, ...(opts.model ? { model: opts.model } : {}), startMs: opts.startMs, endMs: opts.endMs, ...(opts.homeDir ? { homeDir: opts.homeDir } : {}), ...(opts.launchedAtMs !== undefined ? { launchedAtMs: opts.launchedAtMs } : {}), ...(opts.pid !== undefined ? { pid: opts.pid } : {}), ...(opts.launchesMs ? { launchesMs: opts.launchesMs } : {}), ...(opts.sessionFile ? { sessionFile: opts.sessionFile } : {}) };
    try {
      const u = await (opts.agentKind === 'codex' ? computeCodexUsage(a) : computeGeminiUsage(a));
      if (u.kind !== 'usage') return NONE;
      return { tokens: u.tokens, cost: opts.price ? { amount: tokenCost(u.tokens, opts.price), currency: opts.price.currency } : null };
    } catch {
      return NONE;
    }
  }
  if (opts.agentKind !== 'claude') return NONE;
  try {
    const files = await claudeJsonlFiles(opts.workdir, opts.homeDir);
    if (!files) return NONE;
    const acc = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    const mine = opts.sessionId ? files.filter((f) => basename(f) === `${opts.sessionId}.jsonl`) : files;
    for (const f of mine) await sumFile(f, opts.startMs, opts.endMs, acc, opts.model);
    const p = opts.price;
    const cost = p ? { amount: tokenCost(acc, p), currency: p.currency } : null;
    return { tokens: acc, cost };
  } catch {
    return NONE;
  }
}

/** Codex・Gemini のタスクのセッションファイルを、起動記録から一度だけ特定する。取れない・対象外なら undefined（推測しない） */
export async function bindUsageSession(
  task: Pick<Task, 'agentKind' | 'launchRecord' | 'usageSession'>,
  o: { workdir: string; homeDir?: string },
): Promise<string | undefined> {
  if (task.usageSession) return task.usageSession;
  if (task.agentKind !== 'codex' && task.agentKind !== 'gemini') return undefined;
  const r = task.launchRecord;
  if (!r || r.agentKind !== task.agentKind || r.workdir !== o.workdir) return undefined;
  try {
    return await findSessionFile(task.agentKind, { workdir: o.workdir, launchedAtMs: r.launchedAtMs, ...(o.homeDir ? { homeDir: o.homeDir } : {}) });
  } catch {
    return undefined;
  }
}

/**
 * タスクの使用量の唯一の入口。一覧・詳細・作業中・確定の 4 経路がすべてこれを呼び、
 * sessionId・launchedAtMs・pid を同じタスクの記録から渡す。launchesMs は Workspace の全 Agent の起動時刻。
 */
type UsageTask = Pick<Task, 'agentKind' | 'model' | 'sessionId' | 'launchedAtMs' | 'agentPid' | 'launchRecord' | 'usageSession' | 'sessionIds' | 'usageSessions'>;
type UsageOpts = { workdir: string; startMs: number; endMs: number; price?: ModelPrice; homeDir?: string; launchesMs?: number[] };

function addUsage(a: TokenUsageResult, b: TokenUsageResult, price?: ModelPrice): TokenUsageResult {
  if (!a.tokens) return b;
  if (!b.tokens) return a;
  const tokens = { input: a.tokens.input + b.tokens.input, output: a.tokens.output + b.tokens.output, cacheRead: (a.tokens.cacheRead ?? 0) + (b.tokens.cacheRead ?? 0), cacheWrite: (a.tokens.cacheWrite ?? 0) + (b.tokens.cacheWrite ?? 0) };
  return { tokens, cost: price ? { amount: tokenCost(tokens, price), currency: price.currency } : null };
}

/** 起動し直す前のセッション（Claude の sessionIds・Codex/Gemini の usageSessions）の分も合計する */
export async function computeTaskUsage(task: UsageTask, o: UsageOpts): Promise<TokenUsageResult> {
  let total = await computeCurrentUsage(task, o);
  const isClaude = task.agentKind === 'claude';
  const earlier = (isClaude ? task.sessionIds : task.usageSessions) ?? [];
  for (const prev of new Set(earlier)) {
    const same = isClaude ? prev === task.sessionId : prev === task.usageSession;
    if (same) continue;
    const part = await computeTokenUsage({
      agentKind: task.agentKind, model: task.model, workdir: o.workdir, startMs: o.startMs, endMs: o.endMs,
      ...(isClaude ? { sessionId: prev } : { sessionFile: prev }),
      ...(o.price ? { price: o.price } : {}), ...(o.homeDir ? { homeDir: o.homeDir } : {}),
    });
    total = addUsage(total, part, o.price);
  }
  return total;
}

function computeCurrentUsage(task: UsageTask, o: UsageOpts): Promise<TokenUsageResult> {
  if (task.agentKind === 'codex' || task.agentKind === 'gemini') {
    // 起動し直した直後でまだファイルを結び付けていない間は、前のセッションの分だけを数える
    if (!task.usageSession && task.usageSessions?.length) return Promise.resolve(NONE);
    // 保存したセッションがあればそれだけを数える（起動一覧・時間の窓には頼らない）
    if (task.usageSession) {
      return computeTokenUsage({
        agentKind: task.agentKind,
        model: task.model,
        workdir: o.workdir,
        startMs: o.startMs,
        endMs: o.endMs,
        sessionFile: task.usageSession,
        ...(o.price ? { price: o.price } : {}),
        ...(o.homeDir ? { homeDir: o.homeDir } : {}),
      });
    }
    // 起動記録の無いタスク（旧データ）・記録と合わない作業ディレクトリは数えない
    const r = task.launchRecord;
    if (!r || r.agentKind !== task.agentKind || r.workdir !== o.workdir) return Promise.resolve(NONE);
    task = { ...task, launchedAtMs: r.launchedAtMs };
  }
  return computeTokenUsage({
    agentKind: task.agentKind,
    model: task.model,
    workdir: o.workdir,
    startMs: o.startMs,
    endMs: o.endMs,
    ...(task.sessionId ? { sessionId: task.sessionId } : {}),
    ...(task.launchedAtMs !== undefined ? { launchedAtMs: task.launchedAtMs } : {}),
    ...(task.agentPid ? { pid: task.agentPid } : {}),
    ...(o.launchesMs ? { launchesMs: o.launchesMs } : {}),
    ...(o.price ? { price: o.price } : {}),
    ...(o.homeDir ? { homeDir: o.homeDir } : {}),
  });
}
