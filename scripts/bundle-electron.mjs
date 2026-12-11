// Electron のメイン処理（と src/server）を1つの CJS にまとめる。ネイティブの node-pty と electron、dev 専用の vite は外に置く。
import { build } from 'esbuild';

await build({
  entryPoints: ['src/electron/main.ts'],
  outfile: 'dist/electron/main.cjs',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron', 'node-pty', 'vite'],
  logLevel: 'info',
});
