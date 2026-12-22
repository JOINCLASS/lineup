// FR-7a: workbench.config.json の承認記録。リポジトリの実パスと設定の SHA-256 をユーザー設定フォルダに保存する（リポジトリ内には置かない）。
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { CONFIG_UNREADABLE_BLOCKED } from '../shared/configUnreadable';
import { TASK_CONFIG_KEYS } from './taskConfig';

const RECORD_FILE = 'config-trust.json';

/** ユーザー設定フォルダ。環境変数 WORKBENCH_CONFIG_DIR で上書きできる */
export function defaultUserConfigDir(): string {
  return process.env.WORKBENCH_CONFIG_DIR || join(homedir(), '.config', 'ai-workbench');
}

/** JSON.parse の失敗から、読めない位置（1 始まりの行・文字）を取る。位置が無いエラーは undefined */
export function jsonErrorAt(text: string, e: unknown): { line: number; column: number } | undefined {
  const msg = e instanceof Error ? e.message : '';
  const lc = /line (\d+) column (\d+)/.exec(msg);
  if (lc) return { line: Number(lc[1]), column: Number(lc[2]) };
  const p = /position (\d+)/.exec(msg);
  if (!p) return undefined;
  const before = text.slice(0, Number(p[1]));
  const line = before.split('\n').length;
  return { line, column: Number(p[1]) - (before.lastIndexOf('\n') + 1) + 1 };
}

export interface TrustStatus {
  /** 設定が既定外のエージェントを定義していて承認が要るか */
  required: boolean;
  approved: boolean;
  /** 設定ファイルの SHA-256（無ければ null） */
  hash: string | null;
  content: string | null;
  /** 設定が定義するエージェントのコマンド一覧 */
  agents: Array<{ id: string; command: string; args: string[] }>;
  /** 設定が定義する準備コマンド（複数行の文字列。無ければ null） */
  setupCommands: string | null;
  /** 前回承認した設定の本文（未承認で、承認の履歴があるときだけ。無ければ null） */
  previousContent: string | null;
  /** 設定ファイルはあるが JSON として読めない（途中で切れた等）。承認は求めず、前回承認の設定を使う */
  unreadable?: boolean;
  /** 読めない位置（1 始まりの行・文字）。JSON のエラーが位置を持つときだけ */
  unreadableAt?: { line: number; column: number };
  /** 承認待ちで、前回承認から変わった（または新しい）Agent の id。開始を断られる */
  unapprovedAgents?: string[];
  /** 承認待ちで、検証コマンドの一覧が前回承認から変わった（変わっていなければ検証は承認済みのものが動く） */
  verifyCommandsChanged?: boolean;
}

/** 承認待ちの設定を前回承認と比べ、断られる Agent と検証コマンドの変更の有無を返す（effective() と同じ基準） */
function pendingDiff(content: string | null, previousContent: string | null): { unapprovedAgents: string[]; verifyCommandsChanged: boolean } {
  const parse = (c: string | null): unknown => {
    try {
      return c === null ? null : JSON.parse(c);
    } catch {
      return null;
    }
  };
  const cur = parse(content);
  const prev = parse(previousContent);
  const agentsOf = (j: unknown): Array<Record<string, unknown>> => (isObj(j) && Array.isArray(j.agents) ? j.agents.filter(isObj) : []);
  const prevAgents = agentsOf(prev);
  const unapprovedAgents = agentsOf(cur)
    .filter((a) => typeof a.id === 'string' && JSON.stringify(prevAgents.find((x) => x.id === a.id)) !== JSON.stringify(a))
    .map((a) => a.id as string);
  // 前回承認が無い（または読めない）ときは、検証も承認されていない
  const verifyCommandsChanged = !isObj(prev) || !isObj(cur) ? true : JSON.stringify(prev.verifyCommands ?? null) !== JSON.stringify(cur.verifyCommands ?? null);
  return { unapprovedAgents, verifyCommandsChanged };
}


/** 準備コマンドの正規化（空行と前後の空白を除く）。設定値は文字列または文字列配列 */
export function normalizeSetupCommands(v: unknown): string {
  const lines = Array.isArray(v) ? v.map(String) : typeof v === 'string' ? v.split('\n') : [];
  return lines
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export const setupHash = (commands: string) => createHash('sha256').update(`setup\n${commands}`).digest('hex');

export class ConfigTrust {
  private realRepo: string;

  constructor(
    repo: string,
    private dir: string,
  ) {
    try {
      this.realRepo = realpathSync(repo);
    } catch {
      this.realRepo = repo;
    }
  }

  private key(hash: string): string {
    return `${this.realRepo}\n${hash}`;
  }

  private records(): Record<string, { path: string; hash: string; approvedAt: string; content?: string }> {
    try {
      const j = JSON.parse(readFileSync(join(this.dir, RECORD_FILE), 'utf8'));
      return j && typeof j === 'object' && !Array.isArray(j) ? j : {};
    } catch {
      return {};
    }
  }

  status(): TrustStatus {
    let content: string | null = null;
    try {
      content = readFileSync(join(this.realRepo, 'workbench.config.json'), 'utf8');
    } catch {
      /* 設定なし */
    }
    if (content === null) return { required: false, approved: true, hash: null, content: null, agents: [], setupCommands: null, previousContent: null };
    const hash = createHash('sha256').update(content).digest('hex');
    let agents: TrustStatus['agents'] = [];
    let setupCommands: string | null = null;
    let otherSettings = false;
    let unreadable = false;
    let unreadableAt: { line: number; column: number } | undefined;
    try {
      const parsed = JSON.parse(content);
      if (!isObj(parsed)) throw new Error('not an object');
      otherSettings = typeof parsed.baseBranch === 'string' || TASK_CONFIG_KEYS.some((k) => parsed[k] !== undefined);
      setupCommands = normalizeSetupCommands(parsed.setupCommands) || null;
      const a = parsed.agents;
      if (Array.isArray(a)) {
        agents = a
          .filter((x) => x && typeof x.id === 'string' && typeof x.command === 'string')
          .map((x) => ({ id: x.id, command: x.command, args: Array.isArray(x.args) ? x.args.map(String) : [] }));
      }
    } catch (e) {
      /* 不正な JSON はコマンドを定義しない。読めないことは unreadable で示す */
      unreadable = true;
      unreadableAt = jsonErrorAt(content, e);
    }
    if (unreadable) {
      return { required: false, approved: false, hash, content, agents, setupCommands, previousContent: this.previous(hash), unreadable: true, ...(unreadableAt ? { unreadableAt } : {}) };
    }
    const required = agents.length > 0 || setupCommands !== null || otherSettings;
    const approved = !required || this.records()[this.key(hash)]?.hash === hash;
    const previousContent = approved ? null : this.previous(hash);
    if (approved) return { required, approved, hash, content, agents, setupCommands, previousContent };
    return { required, approved, hash, content, agents, setupCommands, previousContent, ...pendingDiff(content, previousContent) };
  }

  /**
   * 実際に使う設定。承認済みなら今の設定、承認待ちで前回承認があれば「前回承認の設定＋変更のない項目のみ」、それ以外は組み込みのみ。
   * agents は前回承認の定義をそのまま使う（組み込みと同じ id でも承認済みの内容を優先）。models・verifyCommands は前回と同じ要素だけ残す。その他の項目は前回承認の値のまま。
   * unapproved: 承認待ちの設定にある Agent のうち前回承認と同じ定義でないもの（id → 拒否の理由）。組み込みの既定へ落とさず、開始を拒否する。
   */
  effective(): { trusted: boolean; raw?: string; unapproved: Record<string, string>; unreadable?: boolean; blocked?: string } {
    const s = this.status();
    if (s.unreadable) {
      // 今の設定が読めない: 前回承認した設定を使う。無ければタスクを始めない
      let prev: unknown = null;
      try {
        prev = s.previousContent === null ? null : JSON.parse(s.previousContent);
      } catch {
        /* 前回の記録も読めない */
      }
      if (isObj(prev)) return { trusted: true, raw: s.previousContent!, unapproved: {}, unreadable: true };
      return { trusted: false, unapproved: {}, unreadable: true, blocked: CONFIG_UNREADABLE_BLOCKED };
    }
    if (s.approved) return { trusted: true, unapproved: {} };
    const parse = (c: string | null): unknown => {
      try {
        return c === null ? null : JSON.parse(c);
      } catch {
        return null;
      }
    };
    const cur = parse(s.content);
    const prev = parse(s.previousContent);
    const agentsOf = (j: unknown): Array<Record<string, unknown>> => (isObj(j) && Array.isArray(j.agents) ? j.agents.filter(isObj) : []);
    const prevAgents = agentsOf(prev);
    const unapproved: Record<string, string> = {};
    for (const a of agentsOf(cur)) {
      if (typeof a.id !== 'string') continue;
      const p = prevAgents.find((x) => x.id === a.id);
      if (p && JSON.stringify(p) === JSON.stringify(a)) continue;
      unapproved[a.id] = p
        ? `Agent「${a.id}」の定義が承認済みの内容から変わっていて未承認のため開始できない。設定を承認してから使う`
        : `Agent「${a.id}」は未承認の設定で定義されているため開始できない。設定を承認してから使う`;
    }
    if (!isObj(prev) || !isObj(cur)) return { trusted: false, unapproved };
    const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    const out: Record<string, unknown> = { ...prev };
    for (const k of ['models', 'verifyCommands'] as const) {
      if (!Array.isArray(prev[k])) continue;
      const now: unknown[] = Array.isArray(cur[k]) ? cur[k] : [];
      out[k] = (prev[k] as unknown[]).filter((p) => now.some((c) => same(p, c)));
    }
    return { trusted: true, raw: JSON.stringify(out), unapproved };
  }

  /** 現在の設定のハッシュが expected と一致するときだけ承認を記録する。不一致なら false */
  approve(expected: string): boolean {
    const s = this.status();
    if (!s.required || s.hash !== expected) return false;
    this.record(s.hash, s.content);
    return true;
  }

  /** 準備コマンドが実行してよいか。リポジトリ設定の値なら設定の承認、それ以外は同じハッシュの個別承認が要る */
  setupApproved(commands: string): boolean {
    const s = this.status();
    if (s.setupCommands !== null && s.setupCommands === commands && s.approved) return true;
    const h = setupHash(commands);
    return this.records()[this.key(h)]?.hash === h;
  }

  /** 準備コマンドのハッシュが expected と一致するときだけ個別承認を記録する */
  approveSetup(commands: string, expected: string): boolean {
    const h = setupHash(commands);
    if (!commands || h !== expected) return false;
    this.record(h);
    return true;
  }

  /** 同じリポジトリで直近に承認した設定の本文（今の設定と違うものだけ）。2回目以降の承認で変更箇所を示すのに使う */
  private previous(currentHash: string): string | null {
    let best: { approvedAt: string; content: string } | null = null;
    for (const r of Object.values(this.records())) {
      if (r.path !== this.realRepo || r.hash === currentHash || typeof r.content !== 'string') continue;
      if (!best || r.approvedAt > best.approvedAt) best = { approvedAt: r.approvedAt, content: r.content };
    }
    return best?.content ?? null;
  }

  private record(hash: string, content?: string | null): void {
    const all = this.records();
    all[this.key(hash)] = { path: this.realRepo, hash, approvedAt: new Date().toISOString(), ...(content != null ? { content } : {}) };
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const tmp = join(this.dir, `${RECORD_FILE}.tmp`);
    writeFileSync(tmp, JSON.stringify(all, null, 2), { mode: 0o600 });
    renameSync(tmp, join(this.dir, RECORD_FILE));
  }
}
