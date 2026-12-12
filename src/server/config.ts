// workbench.config.json からエージェント種別を読む。不正なら既定値と警告。
import { accessSync, constants, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { AGENT_KIND_DEFAULTS, defaultPromptMode, type AttentionPattern, isPromptMode, validateKindSettings, type PromptMode } from './agentKinds';
import { normalizeSetupCommands } from './configTrust';

export interface AgentKindDef {
  id: string;
  label: string;
  command: string;
  args: string[];
  /** 入力待ちを示す出力の正規表現（出力末尾に対して判定）。無い・不正なら無出力秒数で判定 */
  idlePattern?: string;
  /** 指示の渡し方。省略時は種別の既定（未知の種別は immediate） */
  promptMode?: PromptMode;
  /** 準備完了を示す出力の正規表現（ready モード用） */
  readyPattern?: string;
  /** 処理中を示す出力の正規表現（承認済み設定で上書き可） */
  busyPattern?: string;
  /** 要対応（確認画面）の正規表現と理由文（承認済み設定で上書き可） */
  attentionPatterns?: AttentionPattern[];
  /** 出力が無い状態がこの秒数続いたら入力待ち */
  quietSeconds?: number;
}
/** 設定ファイル上の書式: attentionPattern（文字列）と attentionReason（任意） */
interface AgentKindEntry extends AgentKindDef {
  attentionPattern?: unknown;
  attentionReason?: unknown;
}
export interface AgentKind extends AgentKindDef {
  promptMode: PromptMode;
  installed: boolean;
}

const DEFAULTS: AgentKindDef[] = AGENT_KIND_DEFAULTS; // 既定値表は agentKinds.ts に集約

export function onPath(command: string): boolean {
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    try {
      accessSync(join(dir, command), constants.X_OK);
      return true;
    } catch {
      /* 次へ */
    }
  }
  return false;
}

/** 基準ブランチ（workbench.config.json の baseBranch、既定 main）。↑↓ の計算のたびに読むので、変更はすぐ反映される */
export function readBaseBranch(repo: string, trusted = true): string {
  if (!trusted) return 'main';
  try {
    const v = JSON.parse(readFileSync(join(repo, 'workbench.config.json'), 'utf8')).baseBranch;
    if (typeof v === 'string' && v.trim() && !v.startsWith('-')) return v.trim();
  } catch {
    /* 無い・不正なら既定値 */
  }
  return 'main';
}

/** リポジトリ設定の準備コマンド（既定値）。文字列または文字列配列。無ければ空文字 */
export function readSetupCommands(repo: string, trusted = true): string {
  if (!trusted) return '';
  try {
    return normalizeSetupCommands(JSON.parse(readFileSync(join(repo, 'workbench.config.json'), 'utf8')).setupCommands);
  } catch {
    return '';
  }
}

/** 検証コマンドの既定値（未設定・未承認のときは空＝未実行） */
export const DEFAULT_VERIFY = '';

/** リポジトリ設定の検証コマンド（verify）。未承認なら既定値 */
export function readVerifyCommand(repo: string, trusted = true): string {
  if (!trusted) return DEFAULT_VERIFY;
  try {
    const v = JSON.parse(readFileSync(join(repo, 'workbench.config.json'), 'utf8')).verify;
    if (typeof v === 'string' && v.trim()) return v.trim();
  } catch {
    /* 無い・不正なら既定値 */
  }
  return DEFAULT_VERIFY;
}

/** trusted=false のときはリポジトリ設定のエージェント定義を無視し、組み込み種別だけにする */
export function loadConfig(repo: string, trusted = true): { kinds: AgentKind[]; idleSeconds: number; warnings: string[] } {
  const warnings: string[] = [];
  let defs = DEFAULTS;
  let idleSeconds = 5;
  let raw: string | undefined;
  try {
    raw = readFileSync(join(repo, 'workbench.config.json'), 'utf8');
  } catch {
    /* 無ければ既定値 */
  }
  if (raw !== undefined) {
    try {
      const j = JSON.parse(raw);
      const extra = (trusted ? (j.agents ?? []) : []) as AgentKindEntry[];
      if (!Array.isArray(extra) || extra.some((a) => !a || typeof a.id !== 'string' || typeof a.command !== 'string')) {
        throw new Error('agents の形式が不正');
      }
      const map = new Map(DEFAULTS.map((d) => [d.id, d]));
      for (const a of extra) {
        const base = map.get(a.id);
        const check = validateKindSettings(a);
        if (!check.ok) warnings.push(`${a.id}: ${check.errors.join(' / ')}。該当項目は既定値を使う`);
        const okField = (k: 'readyPattern' | 'idlePattern' | 'busyPattern') => (typeof a[k] === 'string' && validateKindSettings({ [k]: a[k] }).ok ? a[k] : base?.[k]);
        const ap = a.attentionPattern;
        const apOk = typeof ap === 'string' && validateKindSettings({ attentionPattern: ap }).ok;
        const q = a.quietSeconds;
        const qOk = typeof q === 'number' && Number.isFinite(q) && q >= 0;
        if (q !== undefined && !qOk) warnings.push(`${a.id}: quietSeconds は 0 以上の数値で指定する。該当項目は既定値を使う`);
        map.set(a.id, {
          ...base,
          id: a.id,
          label: a.label ?? a.id,
          command: a.command,
          args: a.args ?? [],
          idlePattern: okField('idlePattern'),
          readyPattern: okField('readyPattern'),
          busyPattern: okField('busyPattern'),
          attentionPatterns: apOk
            ? [{ pattern: ap, reason: typeof a.attentionReason === 'string' && a.attentionReason.trim() ? a.attentionReason : '確認画面が出ています。端末で判断してください' }]
            : base?.attentionPatterns,
          quietSeconds: qOk ? q : base?.quietSeconds,
          promptMode: isPromptMode(a.promptMode) ? a.promptMode : base?.promptMode ?? defaultPromptMode(a.id),
        });
      }
      defs = [...map.values()];
      if (typeof j.idleSeconds === 'number') idleSeconds = j.idleSeconds;
    } catch (e) {
      warnings.push(`workbench.config.json が不正のため既定値を使う: ${(e as Error).message}`);
    }
  }
  return { kinds: defs.map((d) => ({ ...d, promptMode: d.promptMode ?? defaultPromptMode(d.id), installed: onPath(d.command) })), idleSeconds, warnings };
}
