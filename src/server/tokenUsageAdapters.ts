// Gemini / Codex のトークン集計アダプタ。戻り値は「集計値」か「不明＋理由」。推測値は作らない。
// 読むのは次の2か所のみ（外へ出るシンボリックリンクは辿らない）:
//   Gemini: ~/.gemini/tmp/<作業ディレクトリの sha256>/chats/*.json
//   Codex : ~/.codex/sessions/**/*.jsonl
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readdir, readFile, realpath } from 'node:fs/promises';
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
}

/** 行のモデル名がタスクのモデルと合うか。どちらかが無ければ合うとみなす */
export function modelMatches(rowModel: unknown, taskModel?: string): boolean {
  if (!taskModel || typeof rowModel !== 'string' || !rowModel) return true;
  const a = rowModel.toLowerCase();
  const b = taskModel.toLowerCase();
  return a.includes(b) || b.includes(a);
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
      try {
        const doc = JSON.parse(await readFile(file, 'utf8'));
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
    let cwd: string | null = null;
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
    if (cwd === null || !dirs.has(cwd)) continue;
    if (localSaw) sawUsage = true;
    acc.input += local.input;
    acc.output += local.output;
    acc.cacheRead += local.cacheRead;
  }
  if (!sawUsage) return unknown('作業ディレクトリに対応する Codex の token_count（使用量欄）が見つかりません');
  return { kind: 'usage', tokens: acc };
}
