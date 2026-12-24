// 画面とAPIを 127.0.0.1 だけで配るサーバー。--dev のときは Vite のミドルウェアで画面を配る。
// ポートは環境変数 PORT（既定 4330。4317 は社内のオフィス画面が使う）。--repo <path> で開くリポジトリを指定（省略時はカレントディレクトリ）。
import { resolve } from 'node:path';
import { seedDevTask } from './devSeed';
import { loadLineupDemo } from './lineupDemo';
import { startServer } from './start';

const args = process.argv.slice(2);
const dev = args.includes('--dev');
const repoArg = args.indexOf('--repo') >= 0 ? args[args.indexOf('--repo') + 1] : undefined;
const port = Number(process.env.PORT ?? 4330);

try {
  // LINEUP_DEMO=1 の dev のときだけ、一時ディレクトリの見本リポジトリ・見本タスクを開く（実データには触れない）
  // 画面撮影用（トークンなしの dev）も同じ開発専用の見本を使う。本番（--dev なし）では常に読み込まれない
  const shot = dev && process.env.WORKBENCH_DEV_NO_TOKEN === '1';
  const demo = loadLineupDemo({ dev, env: shot ? { ...process.env, LINEUP_DEMO: '1' } : process.env });
  if (demo) {
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1'; // Agents の検出結果を見本（3種が使える）にする
    Object.assign(process.env, demo.terminalEnv);
  }
  // 画面撮影用（トークンなしの dev）に限り、タスクが無ければサンプルを 1 件用意する
  if (dev && process.env.WORKBENCH_DEV_NO_TOKEN === '1') {
    if (demo) seedDevTask(demo.repo, { force: true });
    else seedDevTask(resolve(repoArg ?? process.cwd()));
  }
  const s = await startServer({ repo: demo ? demo.repo : resolve(repoArg ?? process.cwd()), port, dev });
  console.log(`Lineup: ${s.openUrl}`);
} catch (e) {
  console.error(`Lineup: ${(e as Error).message}`);
  process.exit(1);
}
