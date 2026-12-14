import type { Route } from './route';
import type { AgentDetection, TrustStatus } from './types';

/** Settings の左の区分の丸に出す数。「ログインが必要」と「不明」だけ（未導入は使わない選択もあるので数えない） */
export function agentsBadgeCount(agents: Array<Pick<AgentDetection, 'status'>>): number {
  return agents.filter((a) => a.status === 'login-required' || a.status === 'unknown').length;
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
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter((x): x is string => !!x) : []);

/** 承認ダイアログに出す「変更の一覧」。設定の鍵名と JSON は出さず、利用者の言葉の文だけにする */
export function trustChanges(status: Pick<TrustStatus, 'agents' | 'setupCommands' | 'content'>): ChangeGroup[] {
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
        const price = p ? [typeof p.input === 'number' ? `入力 ${p.input}` : '', typeof p.output === 'number' ? `出力 ${p.output}` : ''].filter(Boolean).join(' / ') : '';
        return price ? `${name} · 単価 ${price}` : name;
      }),
    });
  }
  if (typeof parsed.maxConcurrentTasks === 'number') groups.push({ title: '同時実行の上限', rows: [String(parsed.maxConcurrentTasks)] });
  const other = [parsed.taskKinds !== undefined && 'タスクの種類', parsed.allowCustomModel !== undefined && 'モデル名の自由入力', parsed.stats !== undefined && 'Stats の集計'].filter((x): x is string => !!x);
  if (other.length) groups.push({ title: 'そのほか', rows: other.map((o) => `${o}の設定`) });
  return groups;
}
