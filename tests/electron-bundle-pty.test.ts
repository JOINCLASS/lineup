// Electron 用の CJS バンドルでも spawn-helper の実行権限が補われ、PTY を起動できること
// （以前は import.meta が {} になり権限補正が黙って失敗し、posix_spawnp failed で起動できなかった）
import { build } from 'esbuild';
import { chmodSync, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error 型定義の無い .mjs
import { cjsNodeOptions } from '../scripts/electron-bundle-options.mjs';

const root = resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const helper = join(dirname(require.resolve('node-pty/package.json')), 'prebuilds', `${process.platform}-${process.arch}`, 'spawn-helper');
const outDir = mkdtempSync(join(tmpdir(), 'lineup-bundle-'));

afterAll(() => rmSync(outDir, { recursive: true, force: true }));

describe.skipIf(process.platform === 'win32' || !existsSync(helper))('Electron 用バンドルの PTY 起動', () => {
  it('spawn-helper に実行権限が無くても起動できる', async () => {
    // node_modules を解決できるよう、出力はリポジトリ内の一時ファイルにする
    const outfile = join(root, 'node_modules', '.cache', `pty-bundle-${process.pid}.cjs`);
    await build({ ...cjsNodeOptions, entryPoints: [join(root, 'src/server/pty.ts')], outfile, external: ['node-pty'], logLevel: 'silent' });
    try {
      chmodSync(helper, 0o644);
      const { PtyGroup } = require(outfile) as typeof import('../src/server/pty');
      const group = new PtyGroup();
      const proc = group.spawn('/bin/echo', ['ok'], outDir);
      const code = await new Promise<number>((r) => proc.onExit((e) => r(e.exitCode)));
      expect(code).toBe(0);
      expect(statSync(helper).mode & 0o111).not.toBe(0);
    } finally {
      chmodSync(helper, 0o755);
      rmSync(outfile, { force: true });
    }
  });
});
