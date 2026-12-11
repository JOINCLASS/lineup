// 画面とAPIを 127.0.0.1 だけで配るサーバー。--dev のときは Vite のミドルウェアで画面を配る。
// ポートは環境変数 PORT（既定 4330。4317 は社内のオフィス画面が使う）。--repo <path> で開くリポジトリを指定（省略時はカレントディレクトリ）。
import { resolve } from 'node:path';
import { startServer } from './start';

const args = process.argv.slice(2);
const dev = args.includes('--dev');
const repoArg = args.indexOf('--repo') >= 0 ? args[args.indexOf('--repo') + 1] : undefined;
const port = Number(process.env.PORT ?? 4330);

try {
  const s = await startServer({ repo: resolve(repoArg ?? process.cwd()), port, dev });
  console.log(`AI Workbench: ${s.openUrl}`);
} catch (e) {
  console.error(`AI Workbench: ${(e as Error).message}`);
  process.exit(1);
}
