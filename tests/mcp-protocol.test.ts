// T9: initialize の protocolVersion ネゴシエーション
import { describe, expect, test } from 'vitest';
import { createMcp, LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS } from '../src/mcp/server';

const mcp = createMcp({ baseUrl: 'http://127.0.0.1:1', token: 't' });
const init = async (params?: unknown) =>
  ((await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params })) as { result: { protocolVersion: string } }).result.protocolVersion;

describe('MCP protocolVersion', () => {
  test('サーバー名が Lineup である', async () => {
    const r = (await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })) as { result: { serverInfo: { name: string } } };
    expect(r.result.serverInfo.name).toBe('Lineup');
  });
  test('現行版を示すと同じ版が返る', async () => {
    expect(await init({ protocolVersion: LATEST_PROTOCOL_VERSION })).toBe(LATEST_PROTOCOL_VERSION);
  });
  test('旧版（既存コードの版）を示すと同じ版が返る', async () => {
    expect(SUPPORTED_PROTOCOL_VERSIONS).toContain('2024-11-05');
    expect(await init({ protocolVersion: '2024-11-05' })).toBe('2024-11-05');
  });
  test('未対応の版なら最新版が返る', async () => {
    expect(await init({ protocolVersion: '1999-01-01' })).toBe(LATEST_PROTOCOL_VERSION);
    expect(await init({ protocolVersion: 42 })).toBe(LATEST_PROTOCOL_VERSION);
  });
  test('版を省略しても最新版が返る', async () => {
    expect(await init({})).toBe(LATEST_PROTOCOL_VERSION);
    expect(await init()).toBe(LATEST_PROTOCOL_VERSION);
  });
});
