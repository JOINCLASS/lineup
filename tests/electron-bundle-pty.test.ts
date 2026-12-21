// Electron 用の CJS バンドルでも spawn-helper の実行権限が補われ、PTY を起動できること
// （以前は import.meta が {} になり権限補正が黙って失敗し、posix_spawnp failed で起動できなかった）。
// あわせて、sandbox で動く preload に __filename を使う補いが入らないこと（入ると preload が最初の行で止まる）
import { build } from 'esbuild';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
// @ts-expect-error 型定義の無い .mjs
import { cjsMainOptions, cjsNodeOptions } from '../scripts/electron-bundle-options.mjs';

const root = resolve(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const ptyDir = dirname(require.resolve('node-pty/package.json'));
const prebuild = join('prebuilds', `${process.platform}-${process.arch}`, 'spawn-helper');
const work = mkdtempSync(join(tmpdir(), 'lineup-bundle-'));

afterAll(() => rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

describe.skipIf(process.platform === 'win32' || !existsSync(join(ptyDir, prebuild)))('Electron 用バンドルの PTY 起動', () => {
  it('spawn-helper に実行権限が無くても起動できる', async () => {
    // 共有の node_modules の権限は変えない（同時に動く他のテストの PTY を巻き込むため）。node-pty を複製して、その権限を外す
    const copy = join(work, 'node_modules', 'node-pty');
    mkdirSync(dirname(copy), { recursive: true });
    cpSync(ptyDir, copy, { recursive: true });
    const helper = join(copy, prebuild);
    chmodSync(helper, 0o644);

    const outfile = join(work, 'pty-bundle.cjs');
    await build({ ...cjsMainOptions, entryPoints: [join(root, 'src/server/pty.ts')], outfile, external: ['node-pty'], logLevel: 'silent' });
    const { PtyGroup } = require(outfile) as typeof import('../src/server/pty');
    const proc = new PtyGroup().spawn('/bin/echo', ['ok'], work);
    const code = await new Promise<number>((r) => proc.onExit((e) => r(e.exitCode)));
    expect(code).toBe(0);
    expect(statSync(helper).mode & 0o111).not.toBe(0);
  });
});

describe('Electron 用バンドルの preload', () => {
  it('sandbox で使えない __filename を参照しない', async () => {
    const outfile = join(work, 'preload.cjs');
    await build({ ...cjsNodeOptions, entryPoints: [join(root, 'src/electron/preload.ts')], outfile, external: ['electron'], logLevel: 'silent' });
    expect(readFileSync(outfile, 'utf8')).not.toMatch(/__filename|__importMetaUrl/);
  });
});
