// e2e 共通: 画面を一時フォルダへビルドする。
// vite は同じプロジェクトの build の同時実行を拒否する（Found another Vite build process）。
// e2e ファイルは別プロセスで並列に走るため、ディレクトリ作成（原子的）によるロックで build を直列化する。
// ソースが変わらない間は最初のビルド結果を再利用し（キーはソースの最終更新時刻）、各 e2e のビルド待ちを省く。
import { execFile } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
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

function newest(dir: string): number {
  let m = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    m = Math.max(m, e.isDirectory() ? newest(p) : statSync(p).mtimeMs);
  }
  return m;
}

export async function buildWeb(webRoot: string): Promise<void> {
  await acquire();
  try {
    const stamp = Math.max(newest(resolve('src')), statSync(resolve('package.json')).mtimeMs, statSync(resolve('vite.config.ts')).mtimeMs);
    const cache = join(tmpdir(), `wb-e2e-web-cache-${Math.floor(stamp)}`);
    if (!existsSync(join(cache, 'index.html'))) {
      rmSync(cache, { recursive: true, force: true });
      await sh(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'build', '--outDir', cache, '--emptyOutDir'], { cwd: resolve('.'), maxBuffer: 64 * 1024 * 1024 });
    }
    rmSync(webRoot, { recursive: true, force: true });
    cpSync(cache, webRoot, { recursive: true });
  } finally {
    rmSync(LOCK, { recursive: true, force: true });
  }
}
