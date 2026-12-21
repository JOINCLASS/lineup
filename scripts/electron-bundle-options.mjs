// Electron 向け CJS バンドルの esbuild 共通設定（bundle-electron.mjs と回帰テストで共有する）
export const cjsNodeOptions = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
};

// メイン処理（src/server を含む）用。CJS では import.meta が {} に置き換わり、src/server の
// createRequire(import.meta.url) 等が壊れる（spawn-helper の権限補正が黙って失敗し posix_spawnp failed になった）。
// __filename から同じ値を作って渡す。preload は sandbox で動き __filename が無いので、こちらを使わない
export const cjsMainOptions = {
  ...cjsNodeOptions,
  define: { 'import.meta.url': '__importMetaUrl' },
  banner: { js: "const __importMetaUrl = require('node:url').pathToFileURL(__filename).href;" },
};
