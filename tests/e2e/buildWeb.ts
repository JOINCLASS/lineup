// e2e 共通: 画面を一時フォルダへビルドする。
// vite は同じプロジェクトの build の同時実行を拒否する（Found another Vite build process）。
// e2e ファイルは別プロセスで並列に走るため、ディレクトリ作成（原子的）によるロックで build を直列化する。
import { execFile } from 'node:child_process';
import { mkdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const sh = promisify(execFile);
const LOCK = join(tmpdir(), 'wb-e2e-vite-build.lock');
const STALE_MS = 5 * 60_000;

async function acquire(): Promise<void> {
  for (;;) {
    try {
      mkdirSync(LOCK);
      return;
    } catch {
      try {
        if (Date.now() - statSync(LOCK).mtimeMs > STALE_MS) rmSync(LOCK, { recursive: true, force: true }); // 異常終了で残ったロック
      } catch {
        /* 直前に解放された */
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}

export async function buildWeb(webRoot: string): Promise<void> {
  await acquire();
  try {
    await sh(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'build', '--outDir', webRoot, '--emptyOutDir'], { cwd: resolve('.'), maxBuffer: 64 * 1024 * 1024 });
  } finally {
    rmSync(LOCK, { recursive: true, force: true });
  }
}
