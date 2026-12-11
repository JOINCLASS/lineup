// 全体検索（ripgrep / git grep）とファイル一覧。コマンドは必ず引数配列で起動し、シェルを通さない。
import { execFile, spawn } from 'node:child_process';

export const MAX_RESULTS = 500;
export const SEARCH_TIMEOUT_MS = 10_000;
const MAX_TEXT = 500;

export interface SearchHit {
  file: string;
  line: number;
  text: string;
}
export interface SearchResult {
  results: SearchHit[];
  truncated: boolean;
  engine: 'ripgrep' | 'git-grep';
}

// ripgrep の有無は起動時に一度だけ検出してキャッシュする
let detected: Promise<boolean> | undefined;
let override: boolean | undefined;

export function ripgrepAvailable(): Promise<boolean> {
  if (override !== undefined) return Promise.resolve(override);
  detected ??= new Promise<boolean>((resolve) => {
    execFile('rg', ['--version'], { timeout: 5000 }, (err) => resolve(!err));
  });
  return detected;
}

/** テスト用: ripgrep の有無を固定する（undefined で解除） */
export function setRipgrepForTest(v: boolean | undefined): void {
  override = v;
}

function run(cwd: string, cmd: string, args: string[], parse: (line: string) => SearchHit | undefined): Promise<{ results: SearchHit[]; truncated: boolean }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'ignore'] });
    const results: SearchHit[] = [];
    let truncated = false;
    let buf = '';
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve({ results, truncated });
    };
    const stop = () => child.kill('SIGKILL');
    // タイムアウト時は、それまでの結果を打ち切りとして返す
    const timer = setTimeout(() => {
      truncated = true;
      stop();
    }, SEARCH_TIMEOUT_MS);
    const take = (line: string) => {
      if (truncated || !line) return;
      const hit = parse(line);
      if (!hit) return;
      if (results.length >= MAX_RESULTS) {
        truncated = true;
        stop();
        return;
      }
      results.push(hit);
    };
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      buf += chunk;
      let i: number;
      while ((i = buf.indexOf('\n')) >= 0) {
        take(buf.slice(0, i));
        buf = buf.slice(i + 1);
      }
    });
    child.on('error', (e) => finish(e));
    child.on('close', () => {
      take(buf);
      finish();
    });
  });
}

const clip = (s: string) => (s.length > MAX_TEXT ? s.slice(0, MAX_TEXT) : s);

export async function search(cwd: string, query: string, caseSensitive: boolean): Promise<SearchResult> {
  if (await ripgrepAvailable()) {
    // --null: "file\0line:text"
    const args = ['--null', '--line-number', '--no-heading', '--color', 'never', '--hidden', '--glob', '!.git', '--fixed-strings', caseSensitive ? '--case-sensitive' : '--ignore-case', '-e', query, '--', '.'];
    const r = await run(cwd, 'rg', args, (line) => {
      const m = /^(.*?)\0(\d+):(.*)$/.exec(line);
      return m ? { file: m[1].replace(/^\.\//, ''), line: Number(m[2]), text: clip(m[3]) } : undefined;
    });
    return { ...r, engine: 'ripgrep' };
  }
  // -z: "file\0line\0text"
  const args = ['grep', '-z', '-n', '-I', '--no-color', '--untracked', '--fixed-strings', ...(caseSensitive ? [] : ['-i']), '-e', query, '--'];
  const r = await run(cwd, 'git', args, (line) => {
    const m = /^(.*?)\0(\d+)\0(.*)$/.exec(line);
    return m ? { file: m[1], line: Number(m[2]), text: clip(m[3]) } : undefined;
  });
  return { ...r, engine: 'git-grep' };
}

/** 追跡中 + 未追跡（無視対象を除く）のファイル一覧。.git 配下は含まれない */
export function listFiles(cwd: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    execFile('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd, maxBuffer: 64 * 1024 * 1024, timeout: SEARCH_TIMEOUT_MS }, (err, out) => {
      if (err) return reject(err);
      resolve([...new Set(out.split('\0').filter((f) => f && f !== '.git' && !f.startsWith('.git/')))].sort());
    });
  });
}
