// T6: MCP の search・ファイル/フォルダ操作ツールが HTTP と同じ結果・同じエラーになる
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { createMcp } from '../src/mcp/server';
import { buildApp } from '../src/server/app';
import { repoKey, withRepoLock } from '../src/server/repoMutex';

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function start() {
  const token = 'tok-files';
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'wb-mcpf-')));
  const repo = join(base, 'repo');
  mkdirSync(repo);
  const g = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@example.com');
  g('config', 'user.name', 't');
  g('config', 'commit.gpgsign', 'false');
  writeFileSync(join(repo, 'a.txt'), 'needle here\n');
  mkdirSync(join(repo, 'sub'));
  writeFileSync(join(repo, 'sub', 'k.txt'), 'k\n');
  mkdirSync(join(base, 'outside'));
  symlinkSync(join(base, 'outside'), join(repo, 'link'));
  g('add', '.');
  g('commit', '-qm', 'init');
  const app = await buildApp({ repo, token });
  await app.listen({ port: 0, host: '127.0.0.1' });
  cleanups.push(() => app.close());
  const port = (app.server.address() as AddressInfo).port;
  const headers = { host: '127.0.0.1:' + port, 'x-workbench': '1', authorization: 'Bearer ' + token };
  const id = (await app.inject({ url: '/api/workspaces', headers })).json()[0].id as string;
  const mcp = createMcp({ baseUrl: `http://127.0.0.1:${port}`, token });
  let n = 0;
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const res = (await mcp.handle({ jsonrpc: '2.0', id: ++n, method: 'tools/call', params: { name, arguments: args } })) as {
      result: { isError?: boolean; content: Array<{ text: string }> };
    };
    return { isError: !!res.result.isError, text: res.result.content[0].text };
  };
  const http = async (method: 'GET' | 'POST' | 'DELETE', path: string, payload?: unknown) => {
    const r = await app.inject({ method, url: `/api/workspaces/${id}${path}`, headers, payload: payload as object });
    return { isError: r.statusCode >= 400, text: r.body };
  };
  return { repo, id, tool, http };
}

describe('MCP search・ファイル操作', () => {
  test('search が HTTP と同じ結果を返す', async () => {
    const { tool, http, id } = await start();
    const m = await tool('search', { workspaceId: id, q: 'needle' });
    const h = await http('GET', '/search?q=needle');
    expect(m.isError).toBe(false);
    expect(JSON.parse(m.text)).toEqual(JSON.parse(h.text));
    expect(m.text).toContain('a.txt');
  });

  test('フォルダを作成・名前変更・削除できる', async () => {
    const { tool, repo, id } = await start();
    expect((await tool('create_file', { workspaceId: id, path: 'dir/.gitkeep' })).isError).toBe(false);
    expect(existsSync(join(repo, 'dir'))).toBe(true);
    expect(JSON.parse((await tool('folder_info', { workspaceId: id, path: 'dir' })).text)).toEqual({ files: 1, folders: 0 });
    expect((await tool('rename_file', { workspaceId: id, from: 'dir', to: 'dir2' })).isError).toBe(false);
    expect(existsSync(join(repo, 'dir2/.gitkeep'))).toBe(true);
    expect((await tool('delete_folder', { workspaceId: id, path: 'dir2' })).isError).toBe(false);
    expect(existsSync(join(repo, 'dir2'))).toBe(false);
  });

  test('ファイルの作成・名前変更・削除が HTTP と同じ結果になる', async () => {
    const { tool, http, repo, id } = await start();
    const m1 = await tool('create_file', { workspaceId: id, path: 'm.txt', content: 'x' });
    const h1 = await http('POST', '/file/create', { path: 'h.txt', content: 'x' });
    expect(m1.text).toBe(h1.text);
    expect((await tool('create_file', { workspaceId: id, path: 'm.txt' })).isError).toBe(true);
    const m2 = await tool('rename_file', { workspaceId: id, from: 'm.txt', to: 'm2.txt' });
    const h2 = await http('POST', '/file/rename', { from: 'h.txt', to: 'h2.txt' });
    expect(m2.text).toBe(h2.text);
    const m3 = await tool('delete_file', { workspaceId: id, path: 'm2.txt' });
    const h3 = await http('DELETE', '/file?path=h2.txt');
    expect(m3.text).toBe(h3.text);
    expect(existsSync(join(repo, 'm2.txt'))).toBe(false);
  });

  test('リポジトリ外・.git を指す引数が HTTP と同じエラーになる', async () => {
    const { tool, http, id } = await start();
    for (const p of ['../x.txt', '.git/config', 'link/x.txt']) {
      const m = await tool('create_file', { workspaceId: id, path: p, content: 'x' });
      const h = await http('POST', '/file/create', { path: p, content: 'x' });
      expect(m.isError).toBe(true);
      expect(m.text).toBe(h.text);
      const d = await tool('delete_file', { workspaceId: id, path: p });
      expect(d.isError).toBe(true);
      expect(d.text).toBe((await http('DELETE', '/file?path=' + encodeURIComponent(p))).text);
      const r = await tool('rename_file', { workspaceId: id, from: 'a.txt', to: p });
      expect(r.isError).toBe(true);
      expect(r.text).toBe((await http('POST', '/file/rename', { from: 'a.txt', to: p })).text);
      const f = await tool('delete_folder', { workspaceId: id, path: p });
      expect(f.isError).toBe(true);
      expect(f.text).toBe((await http('DELETE', '/folder?path=' + encodeURIComponent(p))).text);
    }
  });

  test('不正な引数が HTTP と同じエラーになる', async () => {
    const { tool, http, id } = await start();
    const m = await tool('create_file', { workspaceId: id, path: 123 });
    expect(m.isError).toBe(true);
    expect(m.text).toBe((await http('POST', '/file/create', { path: 123 })).text);
    const m2 = await tool('search', { workspaceId: id });
    expect(m2.isError).toBe(true);
    expect(m2.text).toBe((await http('GET', '/search')).text);
    const m3 = await tool('rename_file', { workspaceId: id, from: 'a.txt' });
    expect(m3.isError).toBe(true);
    expect(m3.text).toBe((await http('POST', '/file/rename', { from: 'a.txt' })).text);
  });

  test('追加ツールがリポジトリ単位のミューテックスを使う', async () => {
    const { tool, repo, id } = await start();
    const calls: Array<[string, Record<string, unknown>]> = [
      ['create_file', { path: 'l1.txt' }],
      ['rename_file', { from: 'a.txt', to: 'a2.txt' }],
      ['delete_file', { path: 'sub/k.txt' }],
      ['delete_folder', { path: 'sub' }],
    ];
    for (const [name, args] of calls) {
      let release!: () => void;
      const held = new Promise<void>((r) => (release = r));
      const lock = withRepoLock(await repoKey(repo), () => held);
      let done = false;
      const p = tool(name, { workspaceId: id, ...args }).then((r) => {
        done = true;
        return r;
      });
      await new Promise((r) => setTimeout(r, 150));
      expect(done, name + ' はロック保持中は待つ').toBe(false);
      release();
      await lock;
      expect((await p).isError, name).toBe(false);
    }
  });
});
