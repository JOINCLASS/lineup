// FR-7a: workbench.config.json の承認記録。リポジトリの実パスと設定の SHA-256 をユーザー設定フォルダに保存する（リポジトリ内には置かない）。
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const RECORD_FILE = 'config-trust.json';

/** ユーザー設定フォルダ。環境変数 WORKBENCH_CONFIG_DIR で上書きできる */
export function defaultUserConfigDir(): string {
  return process.env.WORKBENCH_CONFIG_DIR || join(homedir(), '.config', 'ai-workbench');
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
}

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

  private records(): Record<string, { path: string; hash: string; approvedAt: string }> {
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
    if (content === null) return { required: false, approved: true, hash: null, content: null, agents: [] };
    const hash = createHash('sha256').update(content).digest('hex');
    let agents: TrustStatus['agents'] = [];
    try {
      const a = JSON.parse(content).agents;
      if (Array.isArray(a)) {
        agents = a
          .filter((x) => x && typeof x.id === 'string' && typeof x.command === 'string')
          .map((x) => ({ id: x.id, command: x.command, args: Array.isArray(x.args) ? x.args.map(String) : [] }));
      }
    } catch {
      /* 不正な JSON はコマンドを定義しない */
    }
    const required = agents.length > 0;
    const approved = !required || this.records()[this.key(hash)]?.hash === hash;
    return { required, approved, hash, content, agents };
  }

  /** 現在の設定のハッシュが expected と一致するときだけ承認を記録する。不一致なら false */
  approve(expected: string): boolean {
    const s = this.status();
    if (!s.required || s.hash !== expected) return false;
    const all = this.records();
    all[this.key(s.hash)] = { path: this.realRepo, hash: s.hash, approvedAt: new Date().toISOString() };
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const tmp = join(this.dir, `${RECORD_FILE}.tmp`);
    writeFileSync(tmp, JSON.stringify(all, null, 2), { mode: 0o600 });
    renameSync(tmp, join(this.dir, RECORD_FILE));
    return true;
  }
}
