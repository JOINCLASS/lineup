import type { Route } from './route';
import type { AgentDetection, TrustStatus } from './types';

/** Settings の左の区分の丸に出す数。「ログインが必要」と「不明」だけ（未導入は使わない選択もあるので数えない） */
export function agentsBadgeCount(agents: Array<Pick<AgentDetection, 'status'>>): number {
  return agents.filter((a) => a.status === 'login-required' || a.status === 'unknown').length;
}

export const MAX_CONCURRENT_RANGE = { min: 1, max: 16 } as const;

/** 同時実行上限の入力（確定時のみ検証）。1〜16 の整数だけ通す */
export function parseMaxConcurrent(text: string): { ok: true; value: number } | { ok: false; error: string } {
  const t = text.trim();
  if (!t) return { ok: false, error: '数を入力してください（1〜16）' };
  const n = Number(t);
  if (!/^\d+$/.test(t) || !Number.isInteger(n)) return { ok: false, error: '1〜16 の整数で入力してください' };
  if (n < MAX_CONCURRENT_RANGE.min || n > MAX_CONCURRENT_RANGE.max) return { ok: false, error: '1〜16 の範囲で入力してください' };
  return { ok: true, value: n };
}

/** 要求の番号を振り、最新の要求の応答だけを通す */
export function createLatestGate() {
  let seq = 0;
  return { next: () => ++seq, isLatest: (n: number) => n === seq };
}

/** 確定（Enter・blur）時だけ検証して保存する。古い応答は反映しない */
export function createLimitCommitter(h: { save: (n: number) => Promise<number>; onSaved: (n: number) => void; onError: (m: string) => void }) {
  const gate = createLatestGate();
  // 保存は1つずつ順に送る（−・＋ や ↑↓ で続けて変えると、サーバーで書き込みの順が入れ替わり古い値が残っていた。12/16）
  let queue: Promise<unknown> = Promise.resolve();
  return {
    commit(text: string) {
      const p = parseMaxConcurrent(text);
      const id = gate.next();
      if (!p.ok) { h.onError(p.error); return; }
      const run = queue.then(() => h.save(p.value));
      queue = run.catch(() => undefined);
      run.then(
        (saved) => { if (gate.isLatest(id)) h.onSaved(saved); },
        (e) => { if (gate.isLatest(id)) h.onError(e instanceof Error ? e.message : String(e)); },
      );
    },
  };
}

/**
 * 承認待ちの帯（.band.approval）を出す画面。
 * ホームは自前の帯、タスク画面はタスクの帯が先、Settings › 設定ファイルは本文に同じ内容があるので出さない
 */
export function showApprovalBand(route: Route, pending: boolean): boolean {
  if (!pending) return false;
  if (route.page === 'dashboard' || route.page === 'task') return false;
  return !(route.page === 'settings' && route.section === 'config-files');
}

export interface ChangeGroup {
  title: string;
  rows: string[];
  /** rows と同じ並び。前回承認した設定に無い行が true（初回は付けない） */
  changed?: boolean[];
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter((x): x is string => !!x) : []);

/** 承認ダイアログに出す「変更の一覧」。設定の鍵名と JSON は出さず、利用者の言葉の文だけにする */
export function trustChanges(status: Pick<TrustStatus, 'agents' | 'setupCommands' | 'content' | 'previousContent'>): ChangeGroup[] {
  const groups = currentChanges(status);
  if (!status.previousContent) return groups;
  const prev = new Set(currentChanges(statusFromContent(status.previousContent)).flatMap((g) => g.rows.map((r) => `${g.title}\n${r}`)));
  return groups.map((g) => ({ ...g, changed: g.rows.map((r) => !prev.has(`${g.title}\n${r}`)) }));
}

/** 設定の本文から、承認ダイアログが使う形（agents・setupCommands・content）を作る */
function statusFromContent(content: string): Pick<TrustStatus, 'agents' | 'setupCommands' | 'content'> {
  let agents: TrustStatus['agents'] = [];
  let setup: string | null = null;
  try {
    const p = JSON.parse(content) as Record<string, unknown>;
    if (Array.isArray(p.agents)) {
      agents = p.agents
        .filter((x): x is { id: string; command: string; args?: unknown[] } => !!x && typeof (x as { id?: unknown }).id === 'string' && typeof (x as { command?: unknown }).command === 'string')
        .map((x) => ({ id: x.id, command: x.command, args: Array.isArray(x.args) ? x.args.map(String) : [] }));
    }
    const sc = Array.isArray(p.setupCommands) ? p.setupCommands.map(String) : typeof p.setupCommands === 'string' ? p.setupCommands.split('\n') : [];
    setup = sc.map((l) => l.trim()).filter(Boolean).join('\n') || null;
  } catch { /* 読めなければ本文だけ */ }
  return { agents, setupCommands: setup, content };
}

function currentChanges(status: Pick<TrustStatus, 'agents' | 'setupCommands' | 'content'>): ChangeGroup[] {
  const groups: ChangeGroup[] = [];
  if (status.agents.length) groups.push({ title: 'Agent', rows: status.agents.map((a) => `${a.id}: ${[a.command, ...a.args].join(' ')}`) });
  const setup = (status.setupCommands ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (setup.length) groups.push({ title: 'Setup command', rows: setup });
  let parsed: Record<string, unknown> = {};
  try {
    const p = status.content ? (JSON.parse(status.content) as unknown) : null;
    if (p && typeof p === 'object') parsed = p as Record<string, unknown>;
  } catch { /* 読めなければ上の2つだけ */ }
  const verify = strs(parsed.verifyCommands);
  if (verify.length) groups.push({ title: '検証コマンド', rows: verify });
  if (Array.isArray(parsed.models) && parsed.models.length) {
    groups.push({
      title: 'モデル',
      rows: parsed.models.map((m) => {
        const o = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>;
        const name = [str(o.agentKind), str(o.model)].filter(Boolean).join(' · ') || 'モデル';
        const p = (o.price && typeof o.price === 'object' ? o.price : null) as Record<string, unknown> | null;
        const price = p ? [typeof p.input === 'number' ? `入力 ${p.input}` : '', typeof p.output === 'number' ? `出力 ${p.output}` : '', typeof p.cacheRead === 'number' ? `キャッシュ読み ${p.cacheRead}` : ''].filter(Boolean).join(' / ') : '';
        const bill = o.billing === 'subscription' ? '定額' : o.billing === 'api' ? 'API' : '';
        const plan = typeof o.plan === 'string' && o.plan ? `プラン ${o.plan}` : '';
        return [name, bill, plan, price ? `単価 ${price}` : ''].filter(Boolean).join(' · ');
      }),
    });
  }
  if (typeof parsed.maxConcurrentTasks === 'number') groups.push({ title: '同時実行の上限', rows: [String(parsed.maxConcurrentTasks)] });
  const other = [parsed.taskKinds !== undefined && 'タスクの種類', parsed.allowCustomModel !== undefined && 'モデル名の自由入力', parsed.stats !== undefined && 'Stats の集計'].filter((x): x is string => !!x);
  if (other.length) groups.push({ title: 'そのほか', rows: other.map((o) => `${o}の設定`) });
  return groups;
}
