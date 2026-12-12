// run group（並列で試す）: 永続化・種別ごとの作業場作成とエージェント起動・状態の算出。
// 永続化するのは作成時の事実だけ。状態・経過時間・変更数・差分行数は作業場とエージェントから都度算出する。
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Agents, AgentSession } from './agents';
import type { AgentKind } from './config';
import { git } from './git';
import { diff } from './gitOps';
import { type RunScore, scoreCandidate } from './runScore';
import type { RunCompletedData } from '../shared/runCompletion';
import { parseUsage } from './usageParsers';
import type { VerifyResult } from './verify';
import { changes, WorkspaceError, type Workspaces } from './workspaces';

export interface RunItem {
  workspaceId: string;
  kind: string;
  branch: string;
  startedAt: number;
  /** エージェント終了時に記録する（終了前は無い）。tokens/costUsd は取れなければ null */
  endedAt?: number;
  durationMs?: number | null;
  tokens?: number | null;
  costUsd?: number | null;
}
export interface RunGroup {
  id: string;
  instruction: string;
  baseBranch: string;
  shortName: string;
  createdAt: number;
  items: RunItem[];
  /** 採用済みなら採用した作業場とその時刻。採用後は読み取り専用 */
  adopted?: { workspaceId: string; at: number };
  /** 採用の予約中（merge の前後）。成功で adopted に確定し、失敗で取り消す。永続化する */
  adopting?: { workspaceId: string; at: number };
  /** 検証コマンドと作業場ごとの結果（無ければ未実行） */
  verify?: { command: string; results: Record<string, VerifyResult> };
}
export interface RunFailure {
  kind: string;
  branch: string;
  reason: string;
}
export type RunItemState = AgentSession['status'] | 'none' | 'missing';
export interface RunItemStatus extends RunItem {
  state: RunItemState;
  elapsedMs: number;
  changedFiles: number;
  diffLines: number;
  additions: number;
  deletions: number;
  /** llm は既定オフのため通常 null（LLM 審査は別項目） */
  score: RunScore & { llm: { kind: string; score: number } | null };
  /** 開始〜終了。終了前・不明は null */
  durationMs: number | null;
  tokens: number | null;
  costUsd: number | null;
}
export interface RunStatus extends RunGroup {
  items: RunItemStatus[];
}

const usageOf = (it: RunItem) => ({ durationMs: it.durationMs ?? null, tokens: it.tokens ?? null, costUsd: it.costUsd ?? null });

const slug = (s: string) => s.replace(/[^A-Za-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');

/** 指示文から英数字とハイフンのみ・最大 20 文字の短い名前を作る */
export function shortNameFrom(instruction: string): string {
  return slug(instruction).slice(0, 20).replace(/-$/, '') || 'run';
}

export interface AgentSpec {
  kind: string;
  count: number;
}
/** 合計本数の上限 */
export const MAX_CANDIDATES = 6;

/** agents（種別×本数）または旧形式 kindIds を検証して種別×本数の並びにする。不正は 400 */
function normalizeAgents(input: { kindIds?: string[]; agents?: AgentSpec[] }): AgentSpec[] {
  if (input.agents !== undefined) {
    if (!Array.isArray(input.agents) || input.agents.length === 0) throw new WorkspaceError('agents は 1 件以上の配列が必要');
    let total = 0;
    for (const a of input.agents) {
      if (!a || typeof a.kind !== 'string' || a.kind === '') throw new WorkspaceError('agents[].kind が必要');
      if (!Number.isInteger(a.count) || a.count < 1) throw new WorkspaceError(`本数は 1 以上の整数が必要: ${a.kind}`);
      total += a.count;
    }
    if (total > MAX_CANDIDATES) throw new WorkspaceError(`合計本数は ${MAX_CANDIDATES} 以下にしてください（指定: ${total}）`);
    return input.agents.map((a) => ({ kind: a.kind, count: a.count }));
  }
  if (!Array.isArray(input.kindIds) || input.kindIds.length === 0) throw new WorkspaceError('エージェント種別を選んでください');
  return [...new Set(input.kindIds)].map((kind) => ({ kind, count: 1 }));
}

export class Runs {
  private lock: Promise<unknown> = Promise.resolve();

  constructor(
    private repo: string,
    private workspaces: Workspaces,
    private agents: Agents,
    private kinds: AgentKind[],
  ) {}

  private async file(): Promise<string> {
    const common = (await git(this.repo, ['rev-parse', '--git-common-dir'])).trim();
    return join(resolve(this.repo, common), 'workbench', 'runs.json');
  }

  private async load(): Promise<RunGroup[]> {
    try {
      const j = JSON.parse(await fs.readFile(await this.file(), 'utf8'));
      return Array.isArray(j) ? j : [];
    } catch {
      return [];
    }
  }

  /** 読み書きを直列化して、同時に作った run が上書きし合わないようにする */
  private update(fn: (all: RunGroup[]) => RunGroup[]): Promise<void> {
    const next = this.lock.then(async () => {
      const f = await this.file();
      await fs.mkdir(dirname(f), { recursive: true });
      const out = fn(await this.load());
      const tmp = `${f}.${process.pid}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(out, null, 2));
      await fs.rename(tmp, f);
    });
    this.lock = next.catch(() => undefined);
    return next;
  }

  async list(): Promise<RunGroup[]> {
    return this.load();
  }

  async get(id: string): Promise<RunGroup> {
    const r = (await this.load()).find((x) => x.id === id);
    if (!r) throw new WorkspaceError('run group が見つからない', 404);
    return r;
  }

  /** 採用を予約する。既に予約中・採用済みなら 409（理由つき） */
  async reserve(id: string, workspaceId: string): Promise<void> {
    await this.update((all) => {
      const r = all.find((x) => x.id === id);
      if (!r) throw new WorkspaceError('run group が見つからない', 404);
      if (r.adopted) throw new WorkspaceError('採用済みの run group は再採用できない', 409, `採用済み: ${r.adopted.workspaceId}`);
      if (r.adopting) throw new WorkspaceError('別の採用が進行中', 409, `採用の予約中: ${r.adopting.workspaceId}`);
      if (!r.items.some((i) => i.workspaceId === workspaceId)) throw new WorkspaceError('この run group の作業場ではない', 400);
      r.adopting = { workspaceId, at: Date.now() };
      return all;
    });
  }

  /** 予約を取り消す（失敗時の原状回復） */
  async release(id: string): Promise<void> {
    await this.update((all) => {
      const r = all.find((x) => x.id === id);
      if (r) delete r.adopting;
      return all;
    });
  }

  /** 採用済みを記録する（予約を確定）。既に採用済みなら 409 */
  async markAdopted(id: string, workspaceId: string): Promise<void> {
    await this.update((all) => {
      const r = all.find((x) => x.id === id);
      if (!r) throw new WorkspaceError('run group が見つからない', 404);
      if (r.adopted) throw new WorkspaceError('採用済みの run group は再採用できない', 409);
      delete r.adopting;
      r.adopted = { workspaceId, at: Date.now() };
      return all;
    });
  }

  /** 採用印を付ける。既にあれば置き換える（1 実行 1 候補）。候補でなければ 400 */
  async setAdopted(id: string, workspaceId: string): Promise<void> {
    await this.update((all) => {
      const r = all.find((x) => x.id === id);
      if (!r) throw new WorkspaceError('run group が見つからない', 404);
      if (!r.items.some((i) => i.workspaceId === workspaceId)) throw new WorkspaceError('この run group の作業場ではない', 400);
      r.adopted = { workspaceId, at: Date.now() };
      return all;
    });
  }

  /** 検証コマンドと結果を保存する（作業場ごとに上書き。他の作業場の結果は残す） */
  async saveVerify(id: string, command: string, results: Record<string, VerifyResult>): Promise<void> {
    await this.update((all) => {
      const r = all.find((x) => x.id === id);
      if (!r) throw new WorkspaceError('run group が見つからない', 404);
      r.verify = { command, results: r.verify?.command === command ? { ...r.verify.results, ...results } : results };
      return all;
    });
  }

  /** 既存ブランチ・同一リクエスト内の重複を避けて -2, -3 … の連番を付ける（既存ブランチには触れない） */
  private async uniqueBranch(base: string, used: Set<string>): Promise<string> {
    for (let n = 1; ; n++) {
      const name = n === 1 ? base : `${base}-${n}`;
      if (used.has(name)) continue;
      const exists = await git(this.repo, ['rev-parse', '--verify', '--quiet', `refs/heads/${name}`]).then(() => true, () => false);
      if (exists) continue;
      used.add(name);
      return name;
    }
  }

  async create(input: {
    instruction: string;
    baseBranch: string;
    shortName?: string;
    /** 旧形式（種別のみ。各 1 本） */
    kindIds?: string[];
    /** 種別ごとの本数。指定があれば kindIds より優先する */
    agents?: AgentSpec[];
  }): Promise<{ run: RunGroup; failures: RunFailure[] }> {
    const instruction = (input.instruction ?? '').trim();
    if (!instruction) throw new WorkspaceError('指示文が空です');
    const specs = normalizeAgents(input);
    const shortName = slug(input.shortName?.trim() ?? '').slice(0, 20) || shortNameFrom(instruction);
    const run: RunGroup = { id: randomUUID().slice(0, 8), instruction, baseBranch: input.baseBranch, shortName, createdAt: Date.now(), items: [] };
    const failures: RunFailure[] = [];

    const usedBranches = new Set<string>();
    const candidates = specs.flatMap((sp) => Array.from({ length: sp.count }, () => sp.kind));
    for (const kindId of candidates) {
      const branch = await this.uniqueBranch(`try/${shortName}-${slug(kindId) || 'agent'}`, usedBranches);
      try {
        const kind = this.kinds.find((k) => k.id === kindId);
        if (!kind) throw new WorkspaceError(`不明なエージェント種別: ${kindId}`);
        if (!kind.installed) throw new WorkspaceError(`未導入: ${kind.command}`);
        const ws = await this.workspaces.create(branch, input.baseBranch);
        try {
          const session = this.agents.start(kind, ws.id, ws.path, instruction, branch);
          run.items.push({ workspaceId: ws.id, kind: kindId, branch, startedAt: session.startedAt });
        } catch (e) {
          // 起動に失敗した作業場は残さない（失敗として返すので、孤児を作らない）
          await this.workspaces.remove(ws.id).catch(() => undefined);
          throw e;
        }
      } catch (e) {
        failures.push({ kind: kindId, branch, reason: e instanceof Error ? e.message : String(e) });
      }
    }
    if (run.items.length > 0) {
      await this.update((all) => [...all, run]);
      await this.drainEarly();
    }
    return { run, failures };
  }

  /** 完了を記録できたときの通知先（SSE への送出）。採点はこの後に非同期で行う */
  onCompleted?: (done: RunCompletedData) => void;
  /** run の保存前に終了したエージェント（保存後に記録し直す） */
  private early: Array<{ session: AgentSession; output: string }> = [];

  /** エージェント終了を受ける。run が未保存なら保存後に処理する */
  async handleExit(session: AgentSession, output: string): Promise<void> {
    const done = await this.recordCompletion(session, output);
    if (!done) {
      this.early.push({ session, output });
      return;
    }
    this.onCompleted?.(done);
  }

  private async drainEarly(): Promise<void> {
    const pending = this.early;
    this.early = [];
    for (const e of pending) {
      const done = await this.recordCompletion(e.session, e.output);
      if (done) this.onCompleted?.(done);
    }
  }

  /** エージェント終了: 所要時間・トークン・費用を記録し、完了イベントのデータを返す。候補でなければ null */
  async recordCompletion(session: AgentSession, output: string): Promise<RunCompletedData | null> {
    const endedAt = session.endedAt ?? Date.now();
    let result: RunCompletedData | null = null;
    await this.update((all) => {
      for (const r of all) {
        const it = r.items.find((i) => i.workspaceId === session.workspaceId);
        if (!it || it.endedAt !== undefined) continue;
        const usage = parseUsage(it.kind, output);
        it.endedAt = endedAt;
        it.durationMs = Math.max(0, endedAt - it.startedAt);
        it.tokens = usage.tokens;
        it.costUsd = usage.costUsd;
        result = { runId: r.id, workspaceId: it.workspaceId, kind: it.kind, branch: it.branch, state: 'exited', exitCode: session.exitCode, durationMs: it.durationMs };
        break;
      }
      return all;
    });
    return result;
  }

  /** 作業場の現状から状態・経過時間・変更ファイル数・差分行数を算出する（保存しない） */
  async status(id: string): Promise<RunStatus> {
    const run = await this.get(id);
    const wss = await this.workspaces.list();
    const items = await Promise.all(
      run.items.map(async (it): Promise<RunItemStatus> => {
        const ws = wss.find((w) => w.id === it.workspaceId);
        if (!ws) return { ...it, state: 'missing', elapsedMs: 0, changedFiles: 0, diffLines: 0, additions: 0, deletions: 0, score: { ...scoreCandidate({ verify: run.verify?.results[it.workspaceId], diffLines: 0 }), llm: null }, ...usageOf(it) };
        const sessions = this.agents.list(ws.id).sort((a, b) => b.startedAt - a.startedAt);
        const state: RunItemState = sessions[0]?.status ?? 'none';
        // 元ブランチ（記録 → 承認済み設定 → main の解決済み）との差分。未コミットを含む
        const text = await diff(ws.path, { base: ws.baseBranch || run.baseBranch, maxLines: Number.MAX_SAFE_INTEGER, maxBytes: Number.MAX_SAFE_INTEGER }).then((d) => d.text, () => '');
        const changedFiles = (text.match(/^diff --git /gm) ?? []).length;
        const lines = text.split('\n').filter((l) => /^[+-]/.test(l) && !/^(\+\+\+|---) /.test(l));
        const additions = lines.filter((l) => l[0] === '+').length;
        return { ...it, state, elapsedMs: Math.max(0, Date.now() - it.startedAt), changedFiles, diffLines: lines.length, additions, deletions: lines.length - additions, score: { ...scoreCandidate({ verify: run.verify?.results[it.workspaceId], diffLines: lines.length }), llm: null }, ...usageOf(it) };
      }),
    );
    return { ...run, items };
  }
}
