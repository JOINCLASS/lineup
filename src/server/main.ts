// 画面とAPIを 127.0.0.1 だけで配るサーバー。--dev のときは Vite のミドルウェアで画面を配る。
// ポートは環境変数 PORT（既定 4330。4317 は社内のオフィス画面が使う）。--repo <path> で開くリポジトリを指定（省略時はカレントディレクトリ）。
import { existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { buildApp } from './app';
import { resolveToken, tokenValid } from './auth';
import { resolveInside } from './static';
import { openRepo, Workspaces } from './workspaces';
import { embedWorkspaces } from './workspacesPage';

const args = process.argv.slice(2);
const dev = args.includes('--dev');
const repoArg = args.indexOf('--repo') >= 0 ? args[args.indexOf('--repo') + 1] : undefined;
const port = Number(process.env.PORT ?? 4330);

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
  const requested = resolveInside(root, new URL(req.url ?? '/', 'http://x').pathname);
  // root の外・不正なパスは index.html に落とす（外のファイルは返さない）
  let file = requested ?? join(root, 'index.html');
  if (!existsSync(file) || extname(file) === '') file = join(root, 'index.html');
  if (!existsSync(file)) {
    res.writeHead(404).end('画面が未ビルド: npm run build を実行する');
    return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
}

let fallback: (req: IncomingMessage, res: ServerResponse) => unknown = serveStatic;
let viteServer: import('vite').ViteDevServer | undefined;
if (dev) {
  const { createServer } = await import('vite');
  const vite = (viteServer = await createServer({ server: { middlewareMode: true }, appType: 'spa' }));
  fallback = (req, res) => {
    // dev でも同じ判定で、プロジェクトの外を指すパスは Vite に渡さず拒否する
    if (resolveInside(process.cwd(), new URL(req.url ?? '/', 'http://x').pathname) === null) {
      res.writeHead(403).end('forbidden');
      return;
    }
    return vite.middlewares(req, res);
  };
}

// /workspaces は作業場へのリンク一覧。JS の実行や API 応答を待たずに辿れるよう HTML に埋め込む（トークンが要るときは有効なトークン付きのときだけ）
{
  const inner = fallback;
  fallback = async (req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://x').pathname;
    if (req.method !== 'GET' || pathname.replace(/\/$/, '') !== '/workspaces' || !tokenValid(token, req.headers, req.url ?? '/')) return inner(req, res);
    try {
      const list = await new Workspaces(repo).list();
      let html = readFileSync(dev ? resolve('src/web/index.html') : join(resolve('dist/web'), 'index.html'), 'utf8');
      if (dev) html = await viteServer!.transformIndexHtml('/index.html', html, req.url);
      res.writeHead(200, { 'content-type': 'text/html' }).end(embedWorkspaces(html, list));
    } catch {
      inner(req, res);
    }
  };
}

const app = await buildApp({ repo, token, fallback });
await app.listen({ port, host: '127.0.0.1' });
const url = `http://127.0.0.1:${port}/`;
console.log(`AI Workbench: ${token ? `${url}?token=${token}` : url}`);
