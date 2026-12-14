// Claude Code のトークン集計（~/.claude/projects/<Workspace>/*.jsonl の message.usage）と費用計算。
// 読むのはWorkspaceに対応するディレクトリ直下の *.jsonl のみ。実パスがそのディレクトリ内でなければ読まない。
import { createReadStream } from 'node:fs';
import { readdir, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, sep } from 'node:path';
import { createInterface } from 'node:readline';
import type { ModelPrice, TokenCounts } from '../shared/task';
import { computeCodexUsage, computeGeminiUsage } from './tokenUsageAdapters';

export interface TokenUsageResult {
  tokens: TokenCounts | null;
  cost: { amount: number; currency: string } | null;
}

export interface TokenUsageOptions {
  agentKind: string;
  workdir: string;
  /** タスク作成時刻（ms）。この時刻以降の行を数える */
  startMs: number;
  /** 完了・やめる時刻（ms）。この時刻より後の行は数えない */
  endMs: number;
  price?: ModelPrice;
  homeDir?: string;
}

/** Workspaceパス → Claude Code のプロジェクトディレクトリ名（英数字以外を - に置換） */
export function claudeProjectDirName(workdir: string): string {
  return workdir.replace(/[^a-zA-Z0-9]/g, '-');
}

const NONE: TokenUsageResult = { tokens: null, cost: null };

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0;
}

async function sumFile(file: string, startMs: number, endMs: number, acc: Required<TokenCounts>): Promise<void> {
  const rl = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const text of rl) {
    if (!text.trim()) continue;
    try {
      const row = JSON.parse(text);
      const t = typeof row?.timestamp === 'string' ? Date.parse(row.timestamp) : NaN;
      if (!Number.isFinite(t) || t < startMs || t > endMs) continue;
      const u = row?.message?.usage;
      if (!u || typeof u !== 'object') continue;
      acc.input += num(u.input_tokens);
      acc.cacheRead += num(u.cache_read_input_tokens);
      acc.cacheWrite += num(u.cache_creation_input_tokens);
      acc.output += num(u.output_tokens);
    } catch {
      // 壊れた行は飛ばす
    }
  }
}

/** 費用（価格と同じ通貨）。cacheRead・cacheWrite の単価が無ければ入力単価の 0.1 倍・1.25 倍 */
export function tokenCost(t: TokenCounts, p: ModelPrice): number {
  const read = p.cacheRead ?? p.input * 0.1;
  const write = p.cacheWrite ?? p.input * 1.25;
  return (t.input * p.input + t.output * p.output + (t.cacheRead ?? 0) * read + (t.cacheWrite ?? 0) * write) / 1_000_000;
}

export async function computeTokenUsage(opts: TokenUsageOptions): Promise<TokenUsageResult> {
  if (opts.agentKind === 'codex' || opts.agentKind === 'gemini') {
    const a = { workdir: opts.workdir, startMs: opts.startMs, endMs: opts.endMs, ...(opts.homeDir ? { homeDir: opts.homeDir } : {}) };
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
    const root = join(opts.homeDir ?? homedir(), '.claude', 'projects');
    // Claude Code は実パス（/var → /private/var 等）からディレクトリ名を作る
    const workdir = await realpath(opts.workdir).catch(() => opts.workdir);
    const dir = await realpath(join(root, claudeProjectDirName(workdir)));
    if (!dir.startsWith((await realpath(root)) + sep)) return NONE;
    const acc = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    for (const name of await readdir(dir)) {
      if (!name.endsWith('.jsonl')) continue;
      let real: string;
      try {
        real = await realpath(join(dir, name));
        if (!real.startsWith(dir + sep) || !(await stat(real)).isFile()) continue;
      } catch {
        continue;
      }
      await sumFile(real, opts.startMs, opts.endMs, acc);
    }
    const p = opts.price;
    const cost = p ? { amount: tokenCost(acc, p), currency: p.currency } : null;
    return { tokens: acc, cost };
  } catch {
    return NONE;
  }
}
