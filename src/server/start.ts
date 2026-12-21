// サーバーの起動本体。CLI（main.ts）と Electron アプリ（src/electron）の両方から使う。
import { existsSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { extname, join, resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app';
import { defaultUserConfigDir } from './configTrust';
import { resolveToken, tokenValid } from './auth';
import { loadOrCreateToken } from './tokenStore';
import { withToken } from '../shared/ws-url';
import { PtyGroup } from './pty';
import { resolveInside } from './static';
import { openRepo, Workspaces } from './workspaces';
import { embedWorkspaces } from './workspacesPage';

// 「//?token=…」のような // で始まるパスを、別のホストを指す URL と解釈して例外にしないよう、基準の後ろに連結して読む
function requestUrl(url: string | undefined): URL {
  return new URL(`http://x${url ?? '/'}`);
}

export interface StartOptions {
  /** 開くリポジトリ（git のルートに解決される） */
  repo: string;
  /** 0 なら OS が空き番号を選ぶ */
  port: number;
  dev?: boolean;
  /** 未指定なら resolveToken の規則（本番はランダム生成） */
  token?: string;
  /** ビルド済み画面の場所（既定 dist/web） */
  webRoot?: string;
}

export interface Started {
  app: FastifyInstance;
  repo: string;
  port: number;
  token: string | undefined;
  url: string;
  /** トークン付きの URL */
  openUrl: string;
  /** サーバーを閉じる。エージェントと端末の PTY も終了させる */
  close(): Promise<void>;
}

const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };

export async function startServer(opts: StartOptions): Promise<Started> {
  const dev = !!opts.dev;
  const repo = await openRepo(resolve(opts.repo));
  const token = opts.token ?? resolveToken({ dev, env: process.env, store: () => loadOrCreateToken(defaultUserConfigDir()) });
  const webRoot = resolve(opts.webRoot ?? 'dist/web');

  function serveStatic(req: IncomingMessage, res: ServerResponse) {
    const requested = resolveInside(webRoot, requestUrl(req.url).pathname);
    // root の外・不正なパスは index.html に落とす（外のファイルは返さない）
    let file = requested ?? join(webRoot, 'index.html');
    if (!existsSync(file) || extname(file) === '') file = join(webRoot, 'index.html');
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
    // HMR の WebSocket は空いているポートを使う（既定の 24678 を別の開発サーバと取り合うと、画面に失敗の通知が出る）
    const hmrPort = await freePort();
    const vite = (viteServer = await createServer({ server: { middlewareMode: true, host: '127.0.0.1', hmr: { port: hmrPort, host: '127.0.0.1' } }, appType: 'spa' }));
    fallback = (req, res) => {
      // アプリ自身のソース・Vite の配信物はトークン（クエリ・Bearer・Cookie）が無ければ返さない。
      // トークン付きで開いた画面には Cookie を渡し、以降のモジュール読み込みで使う
      if (!tokenValid(token, req.headers, req.url ?? '/')) {
        res.writeHead(401, { 'content-type': 'text/plain' }).end('トークンが必要');
        return;
      }
      if (token && requestUrl(req.url).searchParams.get('token') === token) {
        res.setHeader('Set-Cookie', 'wb_token=' + encodeURIComponent(token) + '; Path=/; HttpOnly; SameSite=Strict');
      }
      // dev でも同じ判定で、プロジェクトの外を指すパスは Vite に渡さず拒否する
      if (resolveInside(process.cwd(), requestUrl(req.url).pathname) === null) {
        res.writeHead(403).end('forbidden');
        return;
      }
      return vite.middlewares(req, res);
    };
  }

  // favicon: アプリのアイコン（assets/icon.svg）。ビルド済みは dist/web/favicon.svg に入っている。/favicon.ico も同じ内容を返す
  {
    const inner = fallback;
    const iconFile = dev ? resolve('assets/icon.svg') : join(webRoot, 'favicon.svg');
    fallback = (req, res) => {
      const pathname = requestUrl(req.url).pathname;
      if (req.method === 'GET' && (pathname === '/favicon.ico' || pathname === '/favicon.svg') && existsSync(iconFile)) {
        res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=3600' }).end(readFileSync(iconFile));
        return;
      }
      return inner(req, res);
    };
  }

  // /workspaces はWorkspaceへのリンク一覧。JS の実行や API 応答を待たずに辿れるよう HTML に埋め込む（トークンが要るときは有効なトークン付きのときだけ）
  {
    const inner = fallback;
    fallback = async (req, res) => {
      const pathname = requestUrl(req.url).pathname;
      if (req.method !== 'GET' || pathname.replace(/\/$/, '') !== '/workspaces' || !tokenValid(token, req.headers, req.url ?? '/')) return inner(req, res);
      try {
        const list = await new Workspaces(repo).list();
        let html = readFileSync(dev ? resolve('src/web/index.html') : join(webRoot, 'index.html'), 'utf8');
        if (dev) html = await viteServer!.transformIndexHtml('/index.html', html, req.url);
        res.writeHead(200, { 'content-type': 'text/html' }).end(embedWorkspaces(html, list));
      } catch {
        inner(req, res);
      }
    };
  }

  const ptys = new PtyGroup();
  const app = await buildApp({ repo, token, dev, fallback, ptys, userConfigDir: defaultUserConfigDir() });
  await app.listen({ port: opts.port, host: '127.0.0.1' });
  const addr = app.server.address();
  const port = typeof addr === 'object' && addr ? addr.port : opts.port;
  const url = `http://127.0.0.1:${port}/`;
  return {
    app,
    repo,
    port,
    token,
    url,
    openUrl: withToken(url, token),
    close: async () => {
      // 先に全 PTY（エージェント・端末）を終わらせ、その終了を待ってからサーバーを閉じる
      await ptys.closeAll();
      await app.close();
      await viteServer?.close();
    },
  };
}

/** 127.0.0.1 で空いている TCP ポートを 1 つ返す */
function freePort(): Promise<number> {
  return new Promise((ok, ng) => {
    const srv = createNetServer();
    srv.once('error', ng);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => (typeof addr === 'object' && addr ? ok(addr.port) : ng(new Error('ポートを取れない'))));
    });
  });
}
