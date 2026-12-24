// Gemini / Codex のトークン集計アダプタ。戻り値は「集計値」か「不明＋理由」。推測値は作らない。
// 読むのは次の2か所のみ（外へ出るシンボリックリンクは辿らない）:
//   Gemini: ~/.gemini/tmp/<作業ディレクトリの sha256>/chats/*.json
//   Codex : ~/.codex/sessions/**/*.jsonl
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, sep } from 'node:path';
import { createInterface } from 'node:readline';
import type { TokenCounts } from '../shared/task';

export type AdapterUsage = { kind: 'usage'; tokens: Required<TokenCounts> } | { kind: 'unknown'; reason: string };

export interface AdapterOptions {
  workdir: string;
  startMs: number;
  endMs: number;
  homeDir?: string;
  /** タスクのモデル。記録に別モデルと書かれた行は数えない（無ければ数える） */
  model?: string;
  /** Agent の起動時刻（ms）。これより前に始まったセッションは数えない */
  launchedAtMs?: number;
  /** Agent の PID。セッション記録が別の PID と書いていれば数えない */
  pid?: number;
  /** 同じ Workspace で起動した全 Agent の起動時刻（ms）。後から起動した Agent のセッションは数えない */
  launchesMs?: number[];
  /** 保存したセッションファイルの実パス。指定時はそのファイルだけを数え、起動時刻・PID・作業ディレクトリでの絞り込みはしない */
  sessionFile?: string;
}

/** 起動時刻の許容のずれ（ファイル時刻の丸め・時計の差） */
const LAUNCH_SLACK_MS = 2000;
/** 起動記録の時刻からセッション開始までの許容。これより後に始まったセッション（手起動）は数えない */
const LAUNCH_WINDOW_MS = 30_000;
/**
 * セッションがこの Agent に割り当たらないか。セッションは開始時刻の直前に起動した Agent のものとするので、
 * この Agent の起動より前、または次に起動した別の Agent の起動以後に始まったセッションは数えない。
 */
const startedBefore = (startMs: number | undefined, o: AdapterOptions): boolean => {
  if (o.launchedAtMs === undefined) return false;
  if (startMs === undefined || !Number.isFinite(startMs) || startMs < o.launchedAtMs - LAUNCH_SLACK_MS) return true;
  const next = Math.min(...(o.launchesMs ?? []).filter((l) => l > o.launchedAtMs! + LAUNCH_SLACK_MS));
  return startMs >= next - LAUNCH_SLACK_MS || startMs > o.launchedAtMs + LAUNCH_WINDOW_MS;
};

/** セッションの開始時刻。記録内の時刻を優先し、無ければファイルの作成時刻 */
async function sessionStartMs(file: string, recorded: unknown): Promise<number | undefined> {
  const t = typeof recorded === 'string' ? Date.parse(recorded) : NaN;
  if (Number.isFinite(t)) return t;
  try {
    return (await stat(file)).birthtimeMs;
  } catch {
    return undefined;
  }
}

/** 別名の対応表。Claude の完全なモデル名（claude-haiku-4-5 等）を別名（opus・sonnet・haiku）へ寄せる。ここに無い名前は完全一致だけ */
const MODEL_ALIASES: Array<[RegExp, string]> = [[/^claude-(opus|sonnet|haiku)(-.*)?$/, '$1']];
export function canonicalModel(name: string): string {
  const n = name.toLowerCase();
  for (const [re, to] of MODEL_ALIASES) if (re.test(n)) return n.replace(re, to);
  return n;
}

/** 行のモデル名がタスクのモデルと合うか（完全一致か対応表）。どちらかが無ければ合うとみなす */
export function modelMatches(rowModel: unknown, taskModel?: string): boolean {
  if (!taskModel || typeof rowModel !== 'string' || !rowModel) return true;
  return canonicalModel(rowModel) === canonicalModel(taskModel);
}

const unknown = (reason: string): AdapterUsage => ({ kind: 'unknown', reason });
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const inRange = (ts: unknown, o: AdapterOptions): boolean => {
  const t = typeof ts === 'string' ? Date.parse(ts) : NaN;
  return Number.isFinite(t) && t >= o.startMs && t <= o.endMs;
};

/** 実パスが root 内に収まるときだけ実パスを返す */
async function safeFile(root: string, path: string): Promise<string | null> {
  try {
    const real = await realpath(path);
    return real.startsWith(root + sep) ? real : null;
  } catch {
    return null;
  }
}

export async function computeGeminiUsage(o: AdapterOptions): Promise<AdapterUsage> {
  const home = o.homeDir ?? homedir();
  const real = await realpath(o.workdir).catch(() => o.workdir);
  const acc = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  let sawTokensField = false;
  let sawDir = false;
  for (const w of new Set([o.workdir, real])) {
    const hash = createHash('sha256').update(w).digest('hex');
    let dir: string;
    let names: string[];
    try {
      dir = await realpath(join(home, '.gemini', 'tmp', hash, 'chats'));
      if (!dir.startsWith((await realpath(join(home, '.gemini', 'tmp'))) + sep)) continue;
      names = await readdir(dir);
    } catch {
      continue;
    }
    sawDir = true;
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      const file = await safeFile(dir, join(dir, name));
      if (!file) continue;
      if (o.sessionFile !== undefined && file !== o.sessionFile) continue;
      try {
        const doc = JSON.parse(await readFile(file, 'utf8'));
        if (o.sessionFile === undefined && o.launchedAtMs !== undefined && startedBefore(await sessionStartMs(file, isObj(doc) ? doc.startTime : undefined), o)) continue;
        for (const m of isObj(doc) && Array.isArray(doc.messages) ? doc.messages : []) {
          if (!isObj(m) || !isObj(m.tokens)) continue;
          sawTokensField = true;
          if (!inRange(m.timestamp, o) || !modelMatches(m.model, o.model)) continue;
          const cached = num(m.tokens.cached);
          acc.input += Math.max(0, num(m.tokens.input) - cached); // Gemini の input はキャッシュ分を含む
          acc.cacheRead += cached;
          acc.output += num(m.tokens.output);
        }
      } catch {
        // 壊れたファイルは飛ばす
      }
    }
  }
  if (!sawDir) return unknown('Gemini のチャット記録ディレクトリが見つかりません');
  if (!sawTokensField) return unknown('この版の Gemini 記録には tokens 欄がありません');
  return { kind: 'usage', tokens: acc };
}

async function* walkJsonl(dir: string): AsyncGenerator<string> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walkJsonl(p);
    else if (e.isFile() && e.name.endsWith('.jsonl')) yield p; // シンボリックリンクは isFile が偽になり除外される
  }
}

export async function computeCodexUsage(o: AdapterOptions): Promise<AdapterUsage> {
  const home = o.homeDir ?? homedir();
  let root: string;
  try {
    root = await realpath(join(home, '.codex', 'sessions'));
  } catch {
    return unknown('Codex のセッション記録ディレクトリが見つかりません');
  }
  const real = await realpath(o.workdir).catch(() => o.workdir);
  const dirs = new Set([o.workdir, real]);
  const acc = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  let sawUsage = false;
  for await (const path of walkJsonl(root)) {
    const file = await safeFile(root, path);
    if (!file) continue;
    if (o.sessionFile !== undefined && file !== o.sessionFile) continue;
    let cwd: string | null = null;
    let metaStart: unknown;
    let metaPid: unknown;
    let rowModel: unknown;
    const local = { input: 0, output: 0, cacheRead: 0 };
    let localSaw = false;
    const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
    for await (const text of rl) {
      if (!text.trim()) continue;
      try {
        const row = JSON.parse(text);
        const p = row?.payload;
        if (!isObj(p)) continue;
        if (row.type === 'session_meta') {
          metaStart ??= row.timestamp ?? p.timestamp;
          metaPid ??= p.pid;
        }
        if ((row.type === 'session_meta' || row.type === 'turn_context') && typeof p.cwd === 'string') cwd ??= p.cwd;
        if (row.type === 'turn_context' && typeof p.model === 'string') rowModel = p.model;
        if (row.type !== 'event_msg' || p.type !== 'token_count') continue;
        const u = isObj(p.info) ? p.info.last_token_usage : undefined;
        if (!isObj(u)) continue;
        localSaw = true;
        if (!inRange(row.timestamp, o) || !modelMatches(rowModel, o.model)) continue;
        const cached = num(u.cached_input_tokens);
        local.input += Math.max(0, num(u.input_tokens) - cached); // Codex の input はキャッシュ分を含む
        local.cacheRead += cached;
        local.output += num(u.output_tokens);
      } catch {
        // 壊れた行は飛ばす
      }
    }
    if (o.sessionFile === undefined) {
      if (cwd === null || !dirs.has(cwd)) continue;
      if (o.pid !== undefined && typeof metaPid === 'number' && metaPid !== o.pid) continue;
    }
    if (o.sessionFile === undefined && o.launchedAtMs !== undefined && startedBefore(await sessionStartMs(file, metaStart), o)) continue;
    if (localSaw) sawUsage = true;
    acc.input += local.input;
    acc.output += local.output;
    acc.cacheRead += local.cacheRead;
  }
  if (!sawUsage) return unknown('作業ディレクトリに対応する Codex の token_count（使用量欄）が見つかりません');
  return { kind: 'usage', tokens: acc };
}

/**
 * 起動後に作られたセッションファイルを、作業ディレクトリと起動時刻で一度だけ特定する。
 * 起動の直前〜30 秒以内に始まったセッションのうち、最も早いものを返す（無ければ undefined）。呼び出し側が保存する。
 */
export async function findSessionFile(kind: 'codex' | 'gemini', o: { workdir: string; launchedAtMs: number; homeDir?: string }): Promise<string | undefined> {
  const home = o.homeDir ?? homedir();
  const real = await realpath(o.workdir).catch(() => o.workdir);
  const dirs = new Set([o.workdir, real]);
  const cands: Array<{ file: string; start: number }> = [];
  const take = (file: string, start: number | undefined) => {
    if (start === undefined || !Number.isFinite(start)) return;
    if (start < o.launchedAtMs - LAUNCH_SLACK_MS || start > o.launchedAtMs + LAUNCH_WINDOW_MS) return;
    cands.push({ file, start });
  };
  if (kind === 'gemini') {
    for (const w of dirs) {
      try {
        const dir = await realpath(join(home, '.gemini', 'tmp', createHash('sha256').update(w).digest('hex'), 'chats'));
        if (!dir.startsWith((await realpath(join(home, '.gemini', 'tmp'))) + sep)) continue;
        for (const name of await readdir(dir)) {
          if (!name.endsWith('.json')) continue;
          const file = await safeFile(dir, join(dir, name));
          if (!file) continue;
          try {
            const doc = JSON.parse(await readFile(file, 'utf8'));
            take(file, await sessionStartMs(file, isObj(doc) ? doc.startTime : undefined));
          } catch {
            continue;
          }
        }
      } catch {
        continue;
      }
    }
  } else {
    let root: string;
    try {
      root = await realpath(join(home, '.codex', 'sessions'));
    } catch {
      return undefined;
    }
    for await (const path of walkJsonl(root)) {
      const file = await safeFile(root, path);
      if (!file) continue;
      let cwd: string | null = null;
      let metaStart: unknown;
      const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
      for await (const text of rl) {
        try {
          const row = JSON.parse(text);
          if (row?.type === 'session_meta' && isObj(row.payload)) {
            metaStart ??= row.timestamp ?? row.payload.timestamp;
            if (typeof row.payload.cwd === 'string') cwd ??= row.payload.cwd;
          }
        } catch {
          // 壊れた行は飛ばす
        }
        if (cwd !== null) break; // 先頭の session_meta だけで足りる
      }
      rl.close();
      if (cwd !== null && dirs.has(cwd)) take(file, await sessionStartMs(file, metaStart));
    }
  }
  cands.sort((a, b) => a.start - b.start);
  return cands[0]?.file;
}
