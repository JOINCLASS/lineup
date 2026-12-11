// 画面とAPIを 127.0.0.1 だけで配るサーバー。--dev のときは Vite のミドルウェアで画面を配る。
// ポートは環境変数 PORT（既定 4317）。
import { createServer } from 'node:http';
import { createServer as createViteServer } from 'vite';

const port = Number(process.env.PORT ?? 4317);
const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
const server = createServer((req, res) => vite.middlewares(req, res));
server.listen(port, '127.0.0.1', () => console.log(`AI Workbench: http://127.0.0.1:${port}/`));
