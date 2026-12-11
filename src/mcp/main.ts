// npm run mcp: stdio（1行1メッセージの JSON-RPC）で MCP サーバーを起動する。
import { createInterface } from 'node:readline';
import { createMcp, McpConfigError, resolveMcpConfig } from './server';

try {
  const mcp = createMcp(resolveMcpConfig(process.env));
  const rl = createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }) + '\n');
      return;
    }
    void mcp.handle(msg).then((res) => {
      if (res) process.stdout.write(JSON.stringify(res) + '\n');
    });
  });
} catch (e) {
  if (!(e instanceof McpConfigError)) throw e;
  process.stderr.write(`${e.message}\n`);
  process.exit(1);
}
