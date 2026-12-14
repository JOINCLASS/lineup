// Agents の検出（FR-13）: PATH 上の場所・--version（3秒で打ち切り）・状態・導入コマンド例。
// 導入コマンドは表示用の文字列のみ。自動インストールはしない。
import { spawn, execFile } from 'node:child_process';
import { accessSync, constants, existsSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

export const VERSION_TIMEOUT_MS = 3000;

export type AgentDetectStatus = 'available' | 'not-installed' | 'login-required' | 'unknown';

const STATUS_LABEL: Record<AgentDetectStatus, string> = {
  available: '使える',
  'not-installed': '未導入',
  'login-required': 'ログインが必要',
  unknown: '不明',
};

const INSTALL_COMMANDS: Record<string, string> = {
  claude: 'npm install -g @anthropic-ai/claude-code',
  codex: 'npm install -g @openai/codex',
  gemini: 'npm install -g @google/gemini-cli',
  aider: 'pipx install aider-chat',
  ollama: 'brew install ollama',
};

export interface AgentDetection {
  id: string;
  label: string;
  command: string;
  path: string | null;
  version: string | null;
  status: AgentDetectStatus;
  statusLabel: string;
  installCommand: string | null;
}

export interface DetectKind {
  id: string;
  label: string;
  command: string;
}

/** PATH 上の実行ファイルの場所。無ければ null */
export function findOnPath(command: string, pathEnv = process.env.PATH ?? ''): string | null {
  if (!command || command.includes('/')) return null;
  for (const dir of pathEnv.split(delimiter)) {
    if (!dir) continue;
    const p = join(dir, command);
    try {
      accessSync(p, constants.X_OK);
      if (statSync(p).isFile()) return p;
    } catch {
      /* 次へ */
    }
  }
  return null;
}

/**
 * --version の出力から版の行を取り出す。ollama は未起動だと先頭に警告行（Warning: could not connect to a running Ollama instance）が出て、
 * 版は 'ollama version is 0.x' / 'client version is 0.x'（Warning: が前に付くこともある）で出る。
 * 版の行があればそれ、無ければ警告行を除いた最初の行、それも無ければ null（画面では「不明」）。
 */
export function extractVersion(out: string): string | null {
  const lines = out.split('\n').map((l) => l.trim()).filter(Boolean);
  for (const l of lines) {
    const m = l.match(/\b(?:ollama|client) version is\s+\S+/i);
    if (m) return m[0].slice(0, 200);
  }
  const line = lines.find((l) => !/^warning\b/i.test(l));
  return line ? line.slice(0, 200) : null;
}

/** --version を実行する。timeoutMs で打ち切り（子プロセスごと kill）、失敗・打ち切りは null */
export function readVersion(file: string, timeoutMs = VERSION_TIMEOUT_MS): Promise<string | null> {
  return new Promise((resolve) => {
    let out = '';
    let done = false;
    let child;
    try {
      child = spawn(file, ['--version'], { stdio: ['ignore', 'pipe', 'ignore'], detached: true });
    } catch {
      resolve(null);
      return;
    }
    const finish = (v: string | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(v);
    };
    const timer = setTimeout(() => {
      try {
        if (child.pid) process.kill(-child.pid, 'SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
      finish(null);
    }, timeoutMs);
    child.stdout!.on('data', (d: Buffer) => {
      if (out.length < 4096) out += d.toString('utf8');
    });
    child.on('error', () => finish(null));
    child.on('close', (code) => {
      finish(code === 0 ? extractVersion(out) : null);
    });
  });
}

/**
 * Gemini の認証方式を複数確認する（環境変数・oauth_creds.json・設定ファイル）。
 * どれも見つからなければ「不明」（oauth_creds.json が無いだけでは未ログインと断定できない）。
 */
export function geminiAuthStatus(home: string, env: Record<string, string | undefined> = process.env): 'available' | 'unknown' {
  if (env.GEMINI_API_KEY || env.GOOGLE_API_KEY) return 'available';
  if (/^(1|true)$/i.test(env.GOOGLE_GENAI_USE_VERTEXAI ?? '') || env.GOOGLE_APPLICATION_CREDENTIALS || env.GOOGLE_CLOUD_PROJECT) return 'available';
  if (existsSync(join(home, '.gemini', 'oauth_creds.json'))) return 'available';
  try {
    const j = JSON.parse(readFileSync(join(home, '.gemini', 'settings.json'), 'utf8'));
    const t = j?.security?.auth?.selectedType ?? j?.selectedAuthType;
    if (typeof t === 'string' && t) return 'available';
  } catch {
    /* 読めなければ手がかり無し */
  }
  return 'unknown';
}

/** 実際の PATH から「探した場所」の表示用一覧を作る（空要素・重複を除き、ホームは ~ にする） */
export function searchedPlaces(pathEnv: string, home: string): string[] {
  const out: string[] = [];
  for (const d of pathEnv.split(delimiter)) {
    if (!d) continue;
    const v = home && (d === home || d.startsWith(home + '/')) ? '~' + d.slice(home.length) : d;
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

let ollamaCache: string[] | null = null;
/** 直近に検出した Ollama のローカルモデル。未検出（未導入・未起動）は null */
export const ollamaModelsCached = () => ollamaCache;

/** `ollama list` でローカルモデルを調べる（3秒で打ち切り）。失敗は null */
export function refreshOllamaModels(file: string | null, timeoutMs = VERSION_TIMEOUT_MS): Promise<string[] | null> {
  if (!file) { ollamaCache = null; return Promise.resolve(null); }
  return new Promise((resolve) => {
    execFile(file, ['list'], { timeout: timeoutMs, encoding: 'utf8' }, (err, stdout) => {
      ollamaCache = err ? null : stdout.split('\n').slice(1).map((l) => l.trim().split(/\s+/)[0]).filter((n) => /^[A-Za-z0-9][A-Za-z0-9._:/@+-]*$/.test(n));
      resolve(ollamaCache);
    });
  });
}

export async function detectAgents(kinds: DetectKind[], timeoutMs = VERSION_TIMEOUT_MS): Promise<AgentDetection[]> {
  const home = process.env.HOME || homedir();
  const pathEnv = process.env.PATH ?? '';
  if (!kinds.some((k) => k.id === 'ollama' && findOnPath(k.command, pathEnv))) await refreshOllamaModels(null);
  return Promise.all(
    kinds.map(async (k): Promise<AgentDetection> => {
      const base = { id: k.id, label: k.label, command: k.command, installCommand: INSTALL_COMMANDS[k.id] ?? null };
      const path = findOnPath(k.command, pathEnv);
      const make = (status: AgentDetectStatus, version: string | null): AgentDetection => ({ ...base, path, version, status, statusLabel: STATUS_LABEL[status] });
      if (!path) return make('not-installed', null);
      const version = await readVersion(path, timeoutMs);
      if (version === null) return make('unknown', null);
      if (k.id === 'ollama') await refreshOllamaModels(path, timeoutMs);
      return make(k.id === 'gemini' ? geminiAuthStatus(home) : 'available', version);
    }),
  );
}

/** ログインシェルから PATH を取り直し、現在の PATH の後ろへ足す（既存の順序は保つ）。失敗しても無害 */
export function refreshPathFromLoginShell(timeoutMs = 5000): Promise<void> {
  return new Promise((resolve) => {
    const shell = process.env.SHELL || '/bin/sh';
    execFile(shell, ['-l', '-c', 'printf %s "$PATH"'], { timeout: timeoutMs, encoding: 'utf8' }, (err, stdout) => {
      if (!err && stdout) {
        const cur = (process.env.PATH ?? '').split(delimiter).filter(Boolean);
        const seen = new Set(cur);
        for (const p of stdout.trim().split('\n').pop()!.split(delimiter)) {
          if (p && !seen.has(p)) {
            seen.add(p);
            cur.push(p);
          }
        }
        process.env.PATH = cur.join(delimiter);
      }
      resolve();
    });
  });
}
