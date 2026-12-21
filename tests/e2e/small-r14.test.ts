// 第5版S2 S8-a: 帯・完了導線・承認まわり（擬似 Agent を使い、本物の LLM CLI は起動しない）
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer,type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';
import { settle } from './settle';

const sh = promisify(execFile);
const TOKEN = 'small-r14-token-0123456789';
const browser: Browser | null = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);
const git = (cwd: string, ...args: string[]) => sh('git', args, { cwd }).then((r) => r.stdout.trim());

// 擬似 Agent: 何も出さずに待つ（本物の claude・gemini は起動しない）
const fakeAgent = (id: string, extra: string[] = []) => ({ id, label: id, command: 'sh', args: ['-c', 'sleep 120', ...extra], promptMode: 'immediate' });
const CONFIG = (extra: Record<string, unknown> = {}, gemArgs: string[] = []) =>
  JSON.stringify(
    {
      agents: [fakeAgent('claude'), fakeAgent('gemini', gemArgs)],
      verifyCommands: ['sh check.sh'],
      allowCustomModel: true,
      ...extra,
    },
    null,
    2,
  );

describe.skipIf(!browser)('e2e: 帯・完了導線・承認まわり', () => {
  let tmp: string;
  let repo: string;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const servers: Started[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const headers = { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' };
  const api = async <T = any>(s: Started, method: string, path: string, body?: unknown): Promise<T> => {
    const res = await fetch(`${s.url}${path.replace(/^\//, '')}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return (await res.json()) as T;
  };
  async function makeRepo(name: string): Promise<string> {
    const r = join(tmp, name);
    mkdirSync(r);
    await git(r, 'init', '-q', '-b', 'main');
    await git(r, 'config', 'user.email', 'e2e@example.com');
    await git(r, 'config', 'user.name', 'e2e');
    writeFileSync(join(r, 'README.md'), '# e2e\n');
    writeFileSync(join(r, 'check.sh'), 'exit 0\n');
    writeFileSync(join(r, 'workbench.config.json'), CONFIG());
    await git(r, 'add', '-A');
    await git(r, 'commit', '-q', '-m', 'init');
    return r;
  }
  const approve = async (s: Started) => {
    const st = await api<{ required: boolean; approved: boolean; hash: string | null }>(s, 'GET', '/api/config-trust');
    if (st.required && !st.approved) await api(s, 'POST', '/api/config-trust', { hash: st.hash });
  };

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-small-r14-')));
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'userconfig');
    repo = await makeRepo('repo');
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo, port: 0, token: TOKEN, webRoot });
    servers.push(server);
    await approve(server);
    ctx = await browser!.newContext({ viewport: { width: 1400, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    for (const s of servers) await s.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) await rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  it('帯: 待機中（入力を求めていない）Agent に「入力を待っています」が出ず、変更なしの「完了にする」が最上位の帯になる', async () => {
    const t = await api<{ id: string }>(server, 'POST', '/api/tasks', { title: '待機中', prompt: 'wait', kind: '調査', baseBranch: 'main', verifyCommand: '', agentKind: 'claude', model: 'm1' });
    await expect.poll(async () => (await api<any>(server, 'GET', `/api/tasks/${t.id}`)).state, { timeout: 30_000 }).toBe('waiting');
    await page.goto(`${server.url}tasks/${t.id}?token=${TOKEN}`);
    await settle(page);
    await page.locator('.band.no-changes').waitFor();
    expect(await page.locator('.band').filter({ hasText: '入力を待っています' }).count()).toBe(0);
    expect(await page.locator('.band').first().getAttribute('class')).toContain('no-changes');
    await page.locator('.band.no-changes').getByRole('button', { name: '完了にする' }).waitFor();
  });

  it('帯: 承認待ちの間、断られる Agent のモデルに印が付き、検証が動くなら「検証: 承認待ち」を出さない。承認ダイアログは自動で開かない', async () => {
    writeFileSync(join(repo, 'workbench.config.json'), CONFIG({}, ['--x']));
    const st = await api<any>(server, 'GET', '/api/config-trust');
    expect(st.approved).toBe(false);
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.locator('.composer').waitFor();
    await settle(page);
    const composer = page.locator('.composer');
    // 検証コマンドは変わっておらず実際に動く
    expect(await composer.innerText()).not.toContain('検証: 承認待ち');
    expect(await composer.innerText()).toContain('sh check.sh');
    // 断られる gemini のモデルだけに印
    await composer.locator('button.opt[aria-haspopup="listbox"]').nth(1).click();
    const opts = page.getByRole('option');
    await opts.first().waitFor();
    const gem = opts.filter({ hasText: 'gemini' });
    const cla = opts.filter({ hasText: 'claude' });
    expect(await gem.count()).toBeGreaterThan(0);
    expect(await cla.count()).toBeGreaterThan(0);
    expect(await gem.first().innerText()).toContain('承認待ち');
    expect(await cla.first().innerText()).not.toContain('承認待ち');
    await page.keyboard.press('Escape');
    // Workspace を開き直しても承認ダイアログは自動で開かない
    const ws = (await api<any[]>(server, 'GET', '/api/workspaces'))[0];
    for (let i = 0; i < 2; i++) {
      await page.goto(`${server.url}workspaces/${ws.id}?token=${TOKEN}`);
      await page.locator('.ws-bar').waitFor();
      await settle(page);
      expect(await page.getByRole('alertdialog').count()).toBe(0);
    }
  });

  it('帯: 検証コマンドが変わって承認待ちのときは「検証: 承認待ち」が出る', async () => {
    writeFileSync(join(repo, 'workbench.config.json'), CONFIG({ verifyCommands: ['sh check.sh', 'sh other.sh'] }));
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.locator('.composer').waitFor();
    await settle(page);
    expect(await page.locator('.composer').innerText()).toContain('検証: 承認待ち');
  });

  it('帯: 初回承認前の帯に「前回承認した設定のまま」が出ない', async () => {
    const repo2 = await makeRepo('repo2');
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'userconfig2');
    const s2 = await startServer({ repo: repo2, port: 0, token: TOKEN, webRoot: join(tmp, 'web') });
    servers.push(s2);
    process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'userconfig');
    expect((await api<any>(s2, 'GET', '/api/config-trust')).approved).toBe(false);
    await page.goto(`${s2.url}settings/agents?token=${TOKEN}`);
    await page.locator('.band.approval').waitFor();
    const text = await page.locator('.band.approval').innerText();
    expect(text).toContain('workbench.config.json');
    expect(text).not.toContain('前回承認した設定のまま');
  });

  it('⌘K で「完了」と入力すると先頭が「完了にする」である', async () => {
    const t = await api<{ id: string }>(server, 'POST', '/api/tasks', { title: '完了の検索', prompt: 'wait', kind: '調査', baseBranch: 'main', verifyCommand: '', agentKind: 'claude', model: 'm1' });
    await page.goto(`${server.url}tasks/${t.id}?token=${TOKEN}`);
    await settle(page);
    await page.locator('.band.no-changes').waitFor();
    await page.keyboard.press('Meta+k');
    await page.getByRole('combobox', { name: '操作・タスクを検索' }).fill('完了');
    const first = page.locator('#cmdk-list [role="option"]').first();
    await first.waitFor();
    expect(await first.innerText()).toContain('完了にする');
  });
});

// S8-c: Stats の補足・期間の初期値・推奨表の統合・ライトテーマのコントラスト
describe.skipIf(!browser)('e2e: Stats・コントラスト', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  const ctxs: BrowserContext[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-small-r14c-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
  }, 300_000);

  afterAll(async () => {
    for (const c of ctxs) await c.close().catch(() => undefined);
    await browser?.close().catch(() => undefined); // このファイルの最後の describe
    await server?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) await rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }, 60_000);

  const open = async (path: string, width: number, scheme: 'light' | 'dark') => {
    const c = await browser!.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
    ctxs.push(c);
    await c.addInitScript((v) => { try { localStorage.setItem('lineup.theme', v); } catch { /* */ } }, scheme);
    const p = await c.newPage();
    p.setDefaultTimeout(20_000);
    await p.goto(`${server.url}${path}${path.includes('?') ? '&' : '?'}token=${TOKEN}`);
    return p;
  };
  /** 要素の文字色と、透過を重ねた背景色の比（WCAG） */
  const contrastOf = (p: Page, selector: string) =>
    p.locator(selector).first().evaluate((el) => {
      const parse = (s: string): number[] => (s.match(/[\d.]+/g) ?? []).map(Number);
      const over = (top: number[], bottom: number[]) => {
        const a = top[3] ?? 1;
        return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)).concat(1);
      };
      let bg = [255, 255, 255, 1];
      const chain: Element[] = [];
      for (let e: Element | null = el; e; e = e.parentElement) chain.unshift(e);
      for (const e of chain) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (c.length >= 3 && (c[3] ?? 1) > 0) bg = over(c, bg);
      }
      const fg = over(parse(getComputedStyle(el).color), bg);
      const lum = (c: number[]) => {
        const f = c.slice(0, 3).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
      };
      const [a, b] = [lum(fg), lum(bg)];
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });

  it('Stats: 幅 1024 で上の数字の補足が切れない', async () => {
    const p = await open('stats', 1024, 'light');
    await p.locator('.summary .metric').first().waitFor();
    await settle(p);
    const clipped = await p.locator('.summary .metric .sub, .summary .metric .k, .summary .metric .v').evaluateAll((els) =>
      els.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent));
    expect(clipped).toEqual([]);
  });

  it('Stats: 期間の初期値は過去 30 日', async () => {
    const p = await open('stats', 1400, 'light');
    await p.locator('.period-select').waitFor();
    await settle(p);
    // 選択の箱の値が 30日（過去 30 日）で、アドレスに range が無い
    expect(await p.locator('.period-select .select-trigger').innerText()).toContain('30日');
    expect(p.url()).not.toContain('range=');
    await p.locator('.period-select .select-trigger').click();
    expect(await p.locator('.select-list li[aria-selected="true"]').innerText()).toBe('30日');
    await p.goto(`${server.url}stats?range=all&token=${TOKEN}`);
    await p.locator('.period-select').waitFor();
    expect(await p.locator('.period-select').innerText()).toContain('すべて');
  });

  it('Stats: 推奨の表が 1 つで、列は両者の和集合', async () => {
    const p = await open('stats', 1440, 'light');
    await p.locator('.rec-table').first().waitFor();
    await settle(p);
    expect(await p.locator('.rec-table').count()).toBe(1);
    const heads = (await p.locator('.rec-table th').allInnerTexts()).join('|');
    for (const h of ['種類', '推奨', 'トークン/合格', '作業時間/合格', '上限停止']) expect(heads).toContain(h);
  });

  it('Stats・コントラスト: ライトテーマの「M 変更」の札が 4.5 以上', async () => {
    const t = demo.tasks.find((x) => x.status === 'active' && demo.workspaces[x.id])!;
    // main にもあるファイルを変更して「M 変更」を作る
    writeFileSync(join(demo.workspaces[t.id].path, 'README.md'), '# Lineup 見本 — 変更\n');
    const p = await open(`workspaces/${demo.workspaces[t.id].id}`, 1440, 'light');
    await p.locator('.fstat.m').first().waitFor();
    const ratio = await contrastOf(p, '.fstat.m');
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('Stats・コントラスト: ライトテーマの Settings › Agents の数の札が 4.5 以上', async () => {
    const p = await open('settings/agents', 1440, 'light');
    await p.locator('.count-pill.attn').first().waitFor();
    const ratio = await contrastOf(p, '.count-pill.attn');
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });
});
