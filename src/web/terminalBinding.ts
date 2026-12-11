export interface TermLike {
  cols: number;
  rows: number;
  write(d: string): void;
  onData(cb: (d: string) => void): unknown;
  onResize(cb: (s: { cols: number; rows: number }) => void): unknown;
}
export interface SocketLike {
  readyState: number;
  onopen: (() => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  send(d: string): void;
  close(): void;
}

export function wsUrl(loc: { protocol: string; host: string }, path: string, token?: string) {
  const base = `${loc.protocol === 'https:' ? 'wss:' : 'ws:'}//${loc.host}${path}`;
  return token ? `${base}?token=${encodeURIComponent(token)}` : base;
}

/** 端末の入出力・リサイズを WebSocket に中継する（サーバーの {type:"input"|"resize"} 形式）。 */
export function bindTerminal(socket: SocketLike, term: TermLike) {
  const send = (m: object) => socket.readyState === 1 && socket.send(JSON.stringify(m));
  socket.onopen = () => send({ type: 'resize', cols: term.cols, rows: term.rows });
  socket.onmessage = (e) => term.write(typeof e.data === 'string' ? e.data : '');
  term.onData((data) => send({ type: 'input', data }));
  term.onResize(({ cols, rows }) => send({ type: 'resize', cols, rows }));
}
