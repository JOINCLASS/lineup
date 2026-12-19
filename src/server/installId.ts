// FR-2: インストール単位の識別子。設定フォルダに初回のみ生成して保存し、以後は再利用する。
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defaultUserConfigDir } from './configTrust';

const FILE = 'install-id';

export function getInstallId(dir: string = defaultUserConfigDir()): string {
  const path = join(dir, FILE);
  try {
    const existing = readFileSync(path, 'utf8').trim();
    if (existing) return existing;
  } catch {
    // 無ければ生成する
  }
  const id = randomUUID();
  mkdirSync(dir, { recursive: true });
  try {
    writeFileSync(path, `${id}\n`, { flag: 'wx' });
  } catch {
    // 同時生成に負けた場合は先に書かれた値を使う
    const won = readFileSync(path, 'utf8').trim();
    if (won) return won;
    throw new Error('installId を保存できません');
  }
  return id;
}
