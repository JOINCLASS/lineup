import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// @monaco-editor/loader は既定の取得先に CDN の URL を持つ。monacoSetup.ts で同梱版を渡すので使われないが、
// 成果物に外部 URL を残さないよう、ローカルのパスへ置き換える。
const noMonacoCdn: Plugin = {
  name: 'no-monaco-cdn',
  enforce: 'pre',
  transform(code, id) {
    if (!id.includes('@monaco-editor/loader') || !code.includes('cdn.jsdelivr.net')) return null;
    return code.replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/monaco-editor@[^'"`]*/g, '/monaco-unused/vs');
  },
};

export default defineConfig({
  root: 'src/web',
  plugins: [noMonacoCdn, react()],
  build: { outDir: '../../dist/web', emptyOutDir: true },
});
