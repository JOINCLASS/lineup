/** 実績の本文なし書き出し行の組み立て（許可リスト方式。タスクのスプレッドは使わない） */
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import type { Billing, Task, TokenCounts } from '../shared/task';

type Money = { amount: number; currency: string };

export interface ExportRow {
  schemaVersion: 1;
  installId: string | null;
  repoId: string | null;
  author: { name: string; emailHash: string } | null;
  kind: string;
  agentKind: string;
  model: string;
  effort: string | null;
  outcome: 'done' | 'abandoned' | null;
  verifyResult: 'passed' | 'failed' | 'notRun' | null;
  verifyRuns: number | null;
  extraPrompts: number | null;
  durationMs: number | null;
  workMs: number | null;
  leadTimeMs: number | null;
  filesChanged: number | null;
  linesAdded: number | null;
  linesDeleted: number | null;
  tokens: TokenCounts | null;
  cost: Money | null;
  billing: Billing;
  plan: string | null;
  apiEquivalentCost: Money | null;
  createdAt: string;
  finishedAt: string;
}

export const EXPORT_FIELDS: readonly (keyof ExportRow)[] = [
  'schemaVersion', 'installId', 'repoId', 'author', 'kind', 'agentKind', 'model', 'effort', 'outcome', 'verifyResult',
  'verifyRuns', 'extraPrompts', 'durationMs', 'workMs', 'leadTimeMs', 'filesChanged', 'linesAdded', 'linesDeleted',
  'tokens', 'cost', 'billing', 'plan', 'apiEquivalentCost', 'createdAt', 'finishedAt',
];

export interface ExportContext {
  /** 行に installId が無い旧データへの補完 */
  installId?: string | null;
  repoId?: string | null;
  from?: string;
  to?: string;
  billingOf: (t: Task) => { billing: Billing; plan?: string | null };
}

/** 終わったタスク（finishedAt と metrics を持つ）か */
const isFinished = (t: Task): boolean => t.status !== 'active' && !!t.finishedAt && !!t.metrics;

function bound(s: string | undefined): number | null {
  if (!s) return null;
  const n = Date.parse(s);
  return Number.isFinite(n) ? n : null;
}

export function buildExportRows(tasks: readonly Task[], ctx: ExportContext): ExportRow[] {
  const from = bound(ctx.from);
  const to = bound(ctx.to);
  const rows: ExportRow[] = [];
  for (const t of tasks) {
    if (!isFinished(t)) continue;
    const fin = Date.parse(t.finishedAt!);
    if (from !== null && !(fin >= from)) continue;
    if (to !== null && !(fin <= to)) continue;
    const m = t.metrics!;
    const b = ctx.billingOf(t);
    rows.push({
      schemaVersion: 1,
      installId: t.installId ?? ctx.installId ?? null,
      repoId: ctx.repoId ?? null,
      author: t.author ? { name: t.author.name, emailHash: t.author.emailHash } : null,
      kind: t.kind,
      agentKind: t.agentKind,
      model: t.model,
      effort: t.effort ?? null,
      outcome: m.outcome ?? null,
      verifyResult: m.verifyResult ?? null,
      verifyRuns: m.verifyRuns ?? null,
      extraPrompts: m.extraPrompts ?? null,
      durationMs: m.durationMs ?? null,
      workMs: t.workMs ?? null,
      leadTimeMs: t.leadTimeMs ?? null,
      filesChanged: m.filesChanged ?? null,
      linesAdded: m.linesAdded ?? null,
      linesDeleted: m.linesDeleted ?? null,
      tokens: m.tokens ?? null,
      cost: m.cost ?? null,
      billing: b.billing,
      plan: b.plan ?? null,
      apiEquivalentCost: m.apiEquivalentCost ?? null,
      createdAt: t.createdAt,
      finishedAt: t.finishedAt!,
    });
  }
  return rows;
}

/** root commit のハッシュの SHA-256 先頭 16 桁。コミット無し・git 失敗は null */
export function computeRepoId(repo: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('git', ['rev-list', '--max-parents=0', 'HEAD'], { cwd: repo }, (err, stdout) => {
      const root = err ? '' : String(stdout).split('\n').map((l) => l.trim()).filter(Boolean).sort()[0];
      resolve(root ? createHash('sha256').update(root).digest('hex').slice(0, 16) : null);
    });
  });
}
