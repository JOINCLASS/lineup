// アプリ内サーバーの番号選び。0 番で OS に空き番号を選ばせ、予約済みの番号（4317 社内オフィス画面・4330 ブラウザ版の既定）に当たったら選び直す。
import { createServer } from 'node:net';

export const RESERVED_PORTS: readonly number[] = [4317, 4330];

function probe(host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, host, () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

/** 127.0.0.1 の空き番号を返す。`probe` はテスト用の差し替え口。 */
export async function pickFreePort(opts: { reserved?: readonly number[]; probe?: () => Promise<number>; attempts?: number } = {}): Promise<number> {
  const reserved = opts.reserved ?? RESERVED_PORTS;
  const run = opts.probe ?? (() => probe('127.0.0.1'));
  for (let i = 0; i < (opts.attempts ?? 20); i++) {
    const port = await run();
    if (port > 0 && !reserved.includes(port)) return port;
  }
  throw new Error('空いている番号が見つからない');
}
