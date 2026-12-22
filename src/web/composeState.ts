// 入力欄1つ（設計書 8 章）の純関数。題名の自動生成・種類の推定・Agent · モデルの一覧・開始。
import type { createApi } from './api';
import { resolveBilling } from '../shared/task';
import { errorMessage } from './errors';
import { taskHref } from './taskListState';
import { modelsFor, type TaskOptions } from './taskNewState';
import type { StatsRow } from './statsViewState';
import type { AgentDetection } from './types';

type Api = ReturnType<typeof createApi>;

const TITLE_MAX = 40;

/** 指示の最初の文（最初の「。」「.」「改行」まで）を題名にする。40 文字を超えたら切って「…」 */
export function titleFromPrompt(prompt: string): string {
  const first = prompt.trim().split(/[。\n]|\.(?:\s|$)/)[0].trim();
  const chars = [...first];
  return chars.length > TITLE_MAX ? `${chars.slice(0, TITLE_MAX).join('')}…` : first;
}

/** 種類の推定（設計書 8.3）。上から順に当てる。「テストも足す」だけのときは不具合修正を優先する */
const KIND_RULES: Array<[string, RegExp]> = [
  // 「失敗する原因を調べて」は直す依頼ではなく調査。調べる言葉が明示されたときだけ最優先。
  // 「確かめて」は直した後の確認にも使うので最優先にしない（下の弱い調査語）
  ['調査', /調べ|調査|なぜ|investigat|\bwhy\b/i],
  // 文書の更新は「エラー表」のような語を含んでも不具合修正にしない
  ['ドキュメント', /README|ドキュメント|\bdocs?\b/i],
  ['不具合修正', /直して|直す|修正|バグ|不具合|落ちる|エラー|失敗する|\bfix|\bbugs?\b/i],
  // 「テストも足す」は付け足しなので、テスト追加にはしない
  ['テスト追加', /テスト(?!も)|^\W*(?:add|write)\s+(?:\w+\s+)?tests?\b|再現する/i],
  ['リファクタ', /まとめる|整理|リファクタ|分ける|重複|refactor/i],
  ['ドキュメント', /README|ドキュメント|手順|説明を書く|\bdocs?\b/i],
  ['機能追加', /追加|足して|足す|付けて|付ける|つけて|作って|できるように|対応する|\bfeature|\badd\b/i],
  ['調査', /原因|確かめ|\bresearch|\bexplore/i],
];
export function inferKind(prompt: string): string | null {
  return KIND_RULES.find(([, re]) => re.test(prompt))?.[0] ?? null;
}

interface KeyLike { key: string; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }
/** 入力欄のキー: ⌘↵ は開始、⌘⇧↵ は開始してタスク画面へ */
export function composeKey(e: KeyLike): 'start' | 'startOpen' | null {
  if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return null;
  return e.shiftKey ? 'startOpen' : 'start';
}

/** 浮く入力欄を開くときの初期値 */
export interface ComposeInitial { prompt: string; kind?: string; baseBranch?: string }

/** 「指示を複製して書き直す」: 指示・種類・Base branch を引き継ぐ */
export function duplicateDraft(t: { prompt: string; kind: string; baseBranch: string }): ComposeInitial {
  return { prompt: t.prompt, kind: t.kind, baseBranch: t.baseBranch };
}

export interface Draft {
  prompt: string;
  kind: string;
  agentKind: string;
  model: string;
  baseBranch: string;
  verifyCommand: string;
}

export type StartResult = { ok: true; id: string; href: string; navigate: boolean } | { ok: false; error: string };

/** 開始する。題名は指示の最初の文から作る。navigate が false なら画面は移さない */
export async function startTask(api: Api, d: Draft, navigate: boolean): Promise<StartResult> {
  const prompt = d.prompt.trim();
  if (!prompt) return { ok: false, error: '指示を書いてください' };
  try {
    const t = await api.createTask({
      title: titleFromPrompt(prompt), prompt, kind: d.kind, agentKind: d.agentKind, model: d.model, baseBranch: d.baseBranch,
      ...(d.verifyCommand ? { verifyCommand: d.verifyCommand } : {}),
    });
    return { ok: true, id: t.id, href: taskHref(t.id), navigate };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export interface AgentChoice {
  agentKind: string;
  /** Agent の表示名 */
  label: string;
  model: string;
  /** 一覧に出す名前（model が空なら CLI の既定） */
  modelLabel: string;
  count: number | null;
  passRate: number | null;
  avgCost: { amount: number; currency: string } | null;
  insufficient: boolean;
  recommended: boolean;
  /** 料金表の入力単価（100万トークンあたり）。無ければ null */
  inputPrice?: number | null;
  /** 課金形態（price が無ければ定額） */
  billing?: 'subscription' | 'api' | 'unknown';
  /** 定額のモデルの 1 件あたり API 換算（参考）。実績が無ければ null */
  apiEqAvg?: number | null;
}

/** 実績の行（種類ごと）から、そのモデルの 1 件あたり API 換算を出す。換算できる実績が無ければ null */
export function apiEquivalentAvg(rows: StatsRow[], agentKind: string, model: string): number | null {
  const hit = rows.filter((r) => r.agentKind === agentKind && r.model === model && r.apiEquivalentCost);
  const n = hit.reduce((a, r) => a + r.count, 0);
  return n > 0 ? hit.reduce((a, r) => a + r.apiEquivalentCost!.amount, 0) / n : null;
}

/** GET /api/agents/status の recentLimits（種別ごとの直近 5 時間の最新上限ヒット） */
export type RecentLimits = Record<string, { hitAt: string; resetsAt: string }>;

/** 選んだ定額の Agent が直近 5 時間に上限へ当たり、resetsAt がまだ先なら resetsAt を返す。それ以外は null（送信は止めない） */
export function limitNoticeFor(c: Pick<AgentChoice, 'agentKind' | 'billing'> | null | undefined, limits: RecentLimits | undefined, nowMs: number): { resetsAt: string } | null {
  if (!c || c.billing !== 'subscription') return null;
  const hit = limits?.[c.agentKind];
  const reset = hit ? Date.parse(hit.resetsAt) : NaN;
  return hit && Number.isFinite(reset) && reset > nowMs ? { resetsAt: hit.resetsAt } : null;
}

export interface UnusableAgent { id: string; label: string; reason: string; href: string }

/** 使える Agent のモデル（実績つき）と、「設定が要る」群（Agents へ行ける） */
export function agentChoices(i: {
  options: TaskOptions;
  detections: AgentDetection[];
  stats: StatsRow[];
  recommended: { agentKind: string; model: string } | null;
}): { usable: AgentChoice[]; unusable: UnusableAgent[] } {
  const usable: AgentChoice[] = [];
  const unusable: UnusableAgent[] = [];
  for (const k of i.options.kinds) {
    const det = i.detections.find((d) => d.id === k.id);
    const label = det?.label ?? k.label;
    // ログイン判定が「不明」でも、PATH にあれば選べる（Gemini は oauth_creds.json が無いだけで未ログインと断定できない）
    const ok = det ? det.status === 'available' || (det.status === 'unknown' && !!det.path) : k.installed;
    if (!ok) {
      unusable.push({ id: k.id, label, reason: det?.statusLabel ?? k.reason ?? '未導入', href: `/settings/agents#${k.id}` });
      continue;
    }
    for (const m of modelsFor(i.options, k.id)) {
      const s = i.stats.find((r) => r.agentKind === k.id && r.model === m.model);
      usable.push({
        agentKind: k.id, label, model: m.model, modelLabel: m.model || 'CLI の既定',
        count: s?.count ?? null, passRate: s?.passRate ?? null, avgCost: s?.avgCost ?? null, insufficient: !!s?.insufficient,
        recommended: i.recommended?.agentKind === k.id && i.recommended.model === m.model,
        inputPrice: m.price?.input ?? null,
        billing: resolveBilling(m),
        apiEqAvg: resolveBilling(m) === 'subscription' ? apiEquivalentAvg(i.stats, k.id, m.model) : null,
      });
    }
  }
  return { usable, unusable };
}

/** 初期の Agent · モデル。選んだものを優先し、無ければ種類の推奨、さらに無ければ先頭（ホームと浮く入力欄で共有） */
export function pickAgent(choices: { usable: AgentChoice[] }, pinned: { agentKind: string; model: string } | null): AgentChoice | null {
  const hit = pinned && choices.usable.find((c) => c.agentKind === pinned.agentKind && c.model === pinned.model);
  if (hit) return hit;
  const rec = choices.usable.find((c) => c.recommended);
  if (rec) return rec;
  // 推奨の無い種類は、入力単価が低いモデル（単価が無ければ先頭）
  const priced = choices.usable.filter((c) => typeof c.inputPrice === 'number');
  return priced.reduce<AgentChoice | null>((best, c) => (!best || c.inputPrice! < best.inputPrice! ? c : best), null) ?? choices.usable[0] ?? null;
}

/** 選択肢の並び。推奨の行を先頭にする（他の順序は保つ） */
export function orderedChoices(usable: AgentChoice[]): AgentChoice[] {
  return [...usable.filter((c) => c.recommended), ...usable.filter((c) => !c.recommended)];
}
