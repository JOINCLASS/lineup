// トークンのファイル永続化。<dir>/token（権限 600、親ディレクトリ 700）。保存の有無は <dir>/settings.json の persistToken（既定 true）。
import { randomBytes } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const TOKEN_FILE = 'token';
const TOKEN_RE = /^[0-9a-f]{32,}$/;

export function newToken(): string {
  return randomBytes(24).toString('hex');
}

/** 保存する設定か。settings.json が無い・読めない・キーが無いときは true（既定） */
export function persistEnabled(dir: string): boolean {
  try {
    const v = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8')) as { persistToken?: unknown };
    return v.persistToken !== false;
  } catch {
    return true;
  }
}

/** 保存の有無を settings.json に書く（他のキーは残す）。「保存しない」にしたときは保存済みトークンも消す */
export function setPersistEnabled(dir: string, value: boolean): void {
  let cur: Record<string, unknown> = {};
  try {
    const v = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'));
    if (v && typeof v === 'object' && !Array.isArray(v)) cur = v as Record<string, unknown>;
  } catch {
    /* 無い・不正なら新規 */
  }
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, 'settings.json');
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ ...cur, persistToken: value }, null, 2) + '\n', { mode: 0o600 });
  renameSync(tmp, file);
  if (!value) rmSync(join(dir, TOKEN_FILE), { force: true });
}

function readSettings(dir: string): Record<string, unknown> {
  try {
    const v = JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'));
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* 無い・不正 */
  }
  return {};
}

/** 画面で変更した同時実行上限（settings.json）。未設定・不正は undefined */
export function readMaxConcurrentTasks(dir: string | undefined): number | undefined {
  if (!dir) return undefined;
  const n = readSettings(dir).maxConcurrentTasks;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 ? n : undefined;
}

export function writeMaxConcurrentTasks(dir: string, n: number): void {
  const cur = readSettings(dir);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, 'settings.json');
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ ...cur, maxConcurrentTasks: n }, null, 2) + '\n', { mode: 0o600 });
  renameSync(tmp, file);
}

export interface ExtraModel { agentKind: string; model: string; label: string }

/** 画面から足したモデル（settings.json の extraModels）。不正な項目は読み飛ばす */
export function readExtraModels(dir: string | undefined): ExtraModel[] {
  if (!dir) return [];
  const v = readSettings(dir).extraModels;
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is ExtraModel => !!x && typeof x.agentKind === 'string' && typeof x.model === 'string')
    .map((x) => ({ agentKind: x.agentKind, model: x.model, label: x.model }));
}

export function addExtraModel(dir: string, agentKind: string, model: string): void {
  const cur = readSettings(dir);
  const list = readExtraModels(dir);
  if (!list.some((m) => m.agentKind === agentKind && m.model === model)) list.push({ agentKind, model, label: model });
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, 'settings.json');
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ ...cur, extraModels: list }, null, 2) + '\n', { mode: 0o600 });
  renameSync(tmp, file);
}

function readValid(file: string): string | null {
  try {
    const st = statSync(file);
    if (!st.isFile() || (st.mode & 0o077) !== 0) return null; // 権限過大
    const text = readFileSync(file, 'utf8').trim();
    return TOKEN_RE.test(text) ? text : null;
  } catch {
    return null;
  }
}

/** 保存済みトークンを再利用する。無い・権限過大・空・破損なら生成して 600 で書く。保存しない設定ならファイルを消して毎回生成する */
export function loadOrCreateToken(dir: string): string {
  const file = join(dir, TOKEN_FILE);
  if (!persistEnabled(dir)) {
    rmSync(file, { force: true });
    return newToken();
  }
  const existing = readValid(file);
  if (existing) return existing;
  const token = newToken();
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    chmodSync(dir, 0o700);
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, token + '\n', { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, file);
  } catch {
    // 書けないときはこの起動だけのトークンで続行する（古いファイルが残っていれば使われないよう消す）
    if (existsSync(file)) rmSync(file, { force: true });
  }
  return token;
}
