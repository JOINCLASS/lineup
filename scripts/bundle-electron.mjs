// Electron のメイン処理（と src/server）を1つの CJS にまとめる。ネイティブの node-pty と electron、dev 専用の vite は外に置く。
import { build } from 'esbuild';
import { cjsMainOptions, cjsNodeOptions } from './electron-bundle-options.mjs';

await build({
  ...cjsMainOptions,
  entryPoints: ['src/electron/main.ts'],
  outfile: 'dist/electron/main.cjs',
  external: ['electron', 'node-pty', 'vite'],
  logLevel: 'info',
});

// レンダラへ Electron 専用 API（外観設定の通知）を渡す preload。sandbox で動くため __filename を使う banner を付けない
await build({
  ...cjsNodeOptions,
  entryPoints: ['src/electron/preload.ts'],
  outfile: 'dist/electron/preload.cjs',
  external: ['electron'],
  logLevel: 'info',
});
