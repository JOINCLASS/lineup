// 画面とAPIを 127.0.0.1 だけで配るサーバー。--dev のときは Vite のミドルウェアで画面を配る。
// ポートは環境変数 PORT（既定 4317）。--repo <path> で開くリポジトリを指定（省略時はカレントディレクトリ）。
import { existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { buildApp } from './app';
import { resolveToken } from './auth';
import { openRepo } from './workspaces';

const args = process.argv.slice(2);
const dev = args.includes('--dev');
const repoArg = args.indexOf('--repo') >= 0 ? args[args.indexOf('--repo') + 1] : undefined;
const port = Number(process.env.PORT ?? 4317);

let repo: string;
try {
  repo = await openRepo(resolve(repoArg ?? process.cwd()));
} catch (e) {
  console.error(`AI Workbench: ${(e as Error).message}`);
  process.exit(1);
}

const token = resolveToken({ dev, env: process.env });

const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
function serveStatic(req: IncomingMessage, res: ServerResponse) {
  const root = resolve('dist/web');
  const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  let file = join(root, normalize(pathname));
  if (!file.startsWith(root) || !existsSync(file) || extname(file) === '') file = join(root, 'index.html');
  if (!existsSync(file)) {
    res.writeHead(404).end('画面が未ビルド: npm run build を実行する');
    return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
}

let fallback = serveStatic;
if (dev) {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
  fallback = (req, res) => vite.middlewares(req, res);
}

const app = await buildApp({ repo, token, fallback });
await app.listen({ port, host: '127.0.0.1' });
const url = `http://127.0.0.1:${port}/`;
console.log(`AI Workbench: ${token ? `${url}?token=${token}` : url}`);
