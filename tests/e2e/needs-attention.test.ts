// 実機録画（確認画面 → 応答後の入力待ち）を擬似エージェント（sh + cat）から本物の PTY に流し、
// 検知 → ready では書き込まない → wait → API/MCP → ブラウザ表示 → idle 復帰 を 1 本で通す。
// 静的なスクリーンショット基準は使わない（アサーションのみ）。Chrome が無い環境では skip。
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createMcp } from '../../src/mcp/server';
import { startServer, type Started } from '../../src/server/start';

const sh = promisify(execFile);
const TOKEN = 'attn-token-0123456789';
const PROMPT = 'PROMPT-MUST-NOT-BE-WRITTEN-XYZ';
const DIALOG = resolve('tests/fixtures/real-claude-trust-dialog.ansi');
const IDLE = resolve('tests/fixtures/real-claude-arg-idle.ansi');

async function launchChrome(): Promise<Browser | null> {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 });
  } catch {
    return null;
  }
}
const browser = await launchChrome();
const git = (cwd: string, ...args: string[]) => sh('git', args, { cwd }).then((r) => r.stdout.trim());

describe.skipIf(!browser)('e2e: 確認画面の検知から idle 復帰まで', () => {
  let tmp: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const headers = { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' };
  const api = async <T = any>(method: string, path: string, body?: unknown): Promise<T> => {
    const res = await fetch(`${server.url}${path.replace(/^\//, '')}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return (await res.json()) as T;
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-attn-')));
    const repo = join(tmp, 'repo');
    mkdirSync(repo);
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'userconfig');
    await git(repo, 'init', '-q', '-b', 'main');
    await git(repo, 'config', 'user.email', 'e2e@example.com');
    await git(repo, 'config', 'user.name', 'e2e');
    writeFileSync(join(repo, 'README.md'), '# e2e\n');
    // 組み込みの claude 種別（判定パターン）を残し、コマンドだけ録画を cat で流す擬似エージェントに差し替える。
    // 確認画面を流したあと GO ファイルができるまで待ち、応答後の画面を流す
    const go = join(tmp, 'GO');
    const script = 'cat "$1"; while [ ! -f "$2" ]; do sleep 0.2; done; cat "$3"; cat "$3"; sleep 300'; // 応答後の画面を 2 回流し（描き直し）、確認画面の文言を末尾 2000 文字から押し出す
    writeFileSync(
      join(repo, 'workbench.config.json'),
      JSON.stringify({ agents: [{ id: 'claude', label: 'Claude Code', command: 'sh', args: ['-c', script, 'sh', DIALOG, go, IDLE], promptMode: 'ready' }] }, null, 2),
    );
    await git(repo, 'add', '-A');
    await git(repo, 'commit', '-q', '-m', 'init');
    const webRoot = join(tmp, 'web');
    await sh(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'build', '--outDir', webRoot, '--emptyOutDir'], { cwd: resolve('.'), maxBuffer: 64 * 1024 * 1024 });
    server = await startServer({ repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1400, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  it('確認画面で needs-attention → 指示は書かない → wait/API/MCP/画面に出る → 消えて静かになれば idle', async () => {
    const st = await api<{ required: boolean; approved: boolean; hash: string | null }>('GET', '/api/config-trust');
    if (st.required && !st.approved) await api('POST', '/api/config-trust', { hash: st.hash });
    const ws = await api<{ id: string }>('POST', '/api/workspaces', { branch: 'feature-attn' });
    const agent = await api<{ id: string; status: string }>('POST', `/api/workspaces/${encodeURIComponent(ws.id)}/agents`, { kindId: 'claude', prompt: PROMPT });

    // wait は確認画面を検知した時点で、タイムアウト（30 秒）を待たずに理由つきで返る
    const t0 = Date.now();
    const w = await api<any>('GET', `/api/agents/${agent.id}/wait?until=idle&timeout=30`);
    expect(Date.now() - t0).toBeLessThan(10_000);
    expect(w.timedOut).toBe(false);
    expect(w.status).toBe('needs-attention');
    expect(w.attentionReason).toMatch(/信頼/);
    expect(w.session.attentionReason).toBe(w.attentionReason);

    // 確認画面の間、ready モードの指示は PTY に書き込まれない（端末のエコーにも出ない）
    await new Promise((r) => setTimeout(r, 1000));
    expect(await api<{ output: string }>('GET', `/api/agents/${agent.id}/output?plain=1`).then((o) => o.output)).not.toContain(PROMPT);

    // API の一覧と MCP の応答に状態と理由が出る
    const listed = (await api<any[]>('GET', '/api/agents')).find((a) => a.id === agent.id);
    expect(listed.status).toBe('needs-attention');
    expect(listed.attentionReason).toBe(w.attentionReason);
    const mcp = createMcp({ baseUrl: server.url.replace(/\/$/, ''), token: TOKEN });
    const call = async (name: string, args: object) => {
      const r = (await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })) as { result: { content: Array<{ text: string }>; isError?: boolean } };
      expect(r.result.isError).toBeFalsy();
      return JSON.parse(r.result.content[0].text);
    };
    for (const tool of ['wait', 'wait_agent']) {
      const m = await call(tool, { agentId: agent.id, until: 'idle', timeout: 10 });
      expect(m.timedOut).toBe(false);
      expect(m.status).toBe('needs-attention');
      expect(m.attentionReason).toBe(w.attentionReason);
      expect(m.session.status).toBe('needs-attention');
      expect(m.session.attentionReason).toBe(w.attentionReason);
    }

    // ダッシュボード: 色の点と「要対応」の文字（理由も）
    await page.goto(`${server.url}?token=${TOKEN}`);
    const cell = page.locator('.cell.needs-attention').first();
    await cell.waitFor();
    expect(await cell.locator('.status').innerText()).toContain('要対応');
    const dot = cell.locator('.mark.needs-attention');
    expect(await dot.innerText()).toContain('●');
    const dotColor = await dot.evaluate((e) => getComputedStyle(e).color);
    expect(dotColor).not.toBe(await page.evaluate(() => getComputedStyle(document.body).color));
    expect(await cell.locator('.attention-reason').innerText()).toBe(w.attentionReason);

    // 下のタブ（作業場の画面）
    await page.goto(`${server.url}workspaces/${encodeURIComponent(ws.id)}`);
    const tab = page.locator('.agent-tabs .tab', { hasText: '要対応' }).first();
    await tab.waitFor();
    expect(await tab.innerText()).toContain('要対応');
    const tabDot = tab.locator('.tab-dot.needs-attention');
    expect(await tabDot.innerText()).toContain('●');
    expect(await tabDot.evaluate((e) => getComputedStyle(e).color)).toBe(dotColor);

    // 確認画面が消える（応答後の画面が流れる）と、出力が静かになった後に idle へ戻る
    writeFileSync(join(tmp, 'GO'), '');
    await expect.poll(async () => (await api<any[]>('GET', '/api/agents')).find((a) => a.id === agent.id)?.status, { timeout: 30_000, interval: 300 }).toBe('idle');
    const back = (await api<any[]>('GET', '/api/agents')).find((a) => a.id === agent.id);
    expect('attentionReason' in back).toBe(false);
    const w2 = await api<any>('GET', `/api/agents/${agent.id}/wait?until=idle&timeout=5`);
    expect(w2.status).toBe('idle');
    expect('attentionReason' in w2).toBe(false);
    await expect.poll(() => page.locator('.agent-tabs .tab', { hasText: '入力待ち' }).count(), { timeout: 20_000 }).toBeGreaterThan(0);

    await api('POST', `/api/agents/${agent.id}/stop`);
  }, 180_000);
});
