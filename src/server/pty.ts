// node-pty の spawn。npm の展開によっては prebuilds の spawn-helper に実行権限が無く
// posix_spawnp が失敗するため、初回に権限を補ってから起動する。
import { chmodSync, existsSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import * as pty from 'node-pty';

let fixed = false;
function ensureHelperExecutable() {
  if (fixed) return;
  fixed = true;
  try {
    const dir = join(dirname(createRequire(import.meta.url).resolve('node-pty/package.json')), 'prebuilds');
    if (!existsSync(dir)) return;
    for (const d of readdirSync(dir)) {
      const helper = join(dir, d, 'spawn-helper');
      if (existsSync(helper)) chmodSync(helper, 0o755);
    }
  } catch {
    /* 権限を直せなくても spawn 側のエラーに任せる */
  }
}

export function spawnPty(command: string, args: string[], cwd: string, cols = 100, rows = 30): pty.IPty {
  ensureHelperExecutable();
  return pty.spawn(command, args, { name: 'xterm-256color', cols, rows, cwd, env: process.env as Record<string, string> });
}
