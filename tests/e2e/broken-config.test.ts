// 設定が読めないとき: 承認済み Agent を維持し、前回承認が無ければ開始させない。帯と承認画面に文言を出す
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startServer, type Started } from '../../src/server/start';
import { ConfigUnreadableBanner } from '../../src/web/components/ApprovalBanner';
import { ConfigTrustView } from '../../src/web/components/ConfigTrustDialog';
import { unreadableMessage } from '../../src/web/configTrustState';

const TOKEN = 'e2e-broken-config-token-0123456789';
const BLOCKED = '承認済みの設定がないためタスクを開始できません';

describe('e2e: 設定が読めないとき', () => {
  let tmp: string;
  let server: Started;
  let repo: string;
  let builtinMarker: string;
  let approvedMarker: string;
  const prev = { cfg: process.env.WORKBENCH_CONFIG_DIR, path: process.env.PATH };
  const api = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${server.url}api${path}`, {
      method,
      headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, json: (await r.json().catch(() => ({}))) as any };
  };
  const start = () => api('POST', '/tasks', { title: 't', prompt: 'do', kind: '調査', baseBranch: 'main', verifyCommand: '', agentKind: 'gemini', model: '' });
  const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-broken-')));
    repo = join(tmp, 'repo');
    const bin = join(tmp, 'bin');
    mkdirSync(repo);
    mkdirSync(bin);
    builtinMarker = join(tmp, 'builtin-called');
    approvedMarker = join(tmp, 'approved-called');
    writeFileSync(join(bin, 'gemini'), `#!/bin/sh\necho called > "${builtinMarker}"\nsleep 5\n`);
    writeFileSync(join(bin, 'approved-gemini'), `#!/bin/sh\necho called > "${approvedMarker}"\nsleep 5\n`);
    chmodSync(join(bin, 'gemini'), 0o755);
    chmodSync(join(bin, 'approved-gemini'), 0o755);
    process.env.PATH = `${bin}:${process.env.PATH}`;
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'user');
    const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
    git('init', '-b', 'main');
    git('config', 'user.email', 't@example.com');
    git('config', 'user.name', 't');
    writeFileSync(join(repo, 'README.md'), 'hi\n');
    git('add', '.');
    git('commit', '-m', 'init');
    server = await startServer({ repo, port: 0, token: TOKEN });
  }, 120_000);

  afterAll(async () => {
    await server?.close().catch(() => undefined);
    if (prev.cfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prev.cfg;
    process.env.PATH = prev.path;
    if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  it('前回承認が無く設定が壊れていると、開始が理由付きで拒否され gemini は呼ばれない', async () => {
    writeFileSync(join(repo, 'workbench.config.json'), '{"agents":[{"id":"gem');
    const st = (await api('GET', '/config-trust')).json;
    expect(st.unreadable).toBe(true);
    expect(unreadableMessage(st)).toContain(BLOCKED);
    const r = await start();
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(r.json)).toContain(BLOCKED);
    await wait(500);
    expect(existsSync(builtinMarker)).toBe(false);
  });

  it('承認済みの設定を壊しても、前回承認の command で動き PATH の組み込み gemini は呼ばれない', async () => {
    const cfg = join(repo, 'workbench.config.json');
    const good = JSON.stringify({ agents: [{ id: 'gemini', label: 'gemini', command: 'approved-gemini', args: [] }] });
    writeFileSync(cfg, good);
    const st = (await api('GET', '/config-trust')).json;
    expect((await api('POST', '/config-trust', { hash: st.hash })).status).toBe(200);
    writeFileSync(cfg, good.slice(0, 40)); // 途中で切れた JSON
    const broken = (await api('GET', '/config-trust')).json;
    expect(broken.unreadable).toBe(true);
    expect(unreadableMessage(broken)).toContain('前回承認した設定のまま');
    const r = await start();
    expect(r.status).toBeLessThan(400);
    for (let i = 0; i < 40 && !existsSync(approvedMarker); i++) await wait(100);
    expect(existsSync(approvedMarker)).toBe(true);
    expect(existsSync(builtinMarker)).toBe(false);
  });

  it('読み直しのたびに読めない表示が更新される', async () => {
    const cfg = join(repo, 'workbench.config.json');
    const good = JSON.stringify({ agents: [{ id: 'gemini', label: 'gemini', command: 'approved-gemini', args: [] }] });
    writeFileSync(cfg, good);
    expect((await api('GET', '/config-trust')).json.unreadable).toBeFalsy();
    writeFileSync(cfg, '{');
    expect((await api('GET', '/config-trust')).json.unreadable).toBe(true);
    writeFileSync(cfg, good);
    expect(unreadableMessage((await api('GET', '/config-trust')).json)).toBeNull();
  });

  it('上の帯と承認画面に文言が出る', () => {
    const blocked = { required: false, approved: false, hash: 'h', content: '{', agents: [], unreadable: true, previousContent: null };
    const kept = { ...blocked, previousContent: '{"agents":[]}' };
    const band = renderToStaticMarkup(createElement(ConfigUnreadableBanner, { message: unreadableMessage(blocked)! }));
    expect(band).toContain(BLOCKED);
    const dlg = renderToStaticMarkup(createElement(ConfigTrustView, { status: blocked, onApprove: () => {}, onReject: () => {} }));
    expect(dlg).toContain(BLOCKED);
    const dlg2 = renderToStaticMarkup(createElement(ConfigTrustView, { status: kept, onApprove: () => {}, onReject: () => {} }));
    expect(dlg2).toContain('前回承認した設定のまま');
  });
});
