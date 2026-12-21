// 第5版Q Q0: 「Agent を起動」ダイアログが Button・Modal footer で作られ、他のダイアログと見た目が揃う
// 1024 / 1440 × ライト / ダーク: primary は --accent・28px 以上・角丸あり、キャンセルと同じ高さ、textarea の枠は --border-control、⌘↵ で起動 API
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-launch-dialog-token-0123456789';
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);

describe.skipIf(!browser)('e2e: Agent を起動ダイアログ', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  let wsId: string;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const prevFlag = process.env.LINEUP_DEMO_AGENTS;

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-launch-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    process.env.LINEUP_DEMO_AGENTS = '1';
    wsId = demo.workspaces[demo.tasks.find((t) => t.status === 'active' && demo.workspaces[t.id])!.id].id;
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/favicon/.test(m.location().url ?? '')) errors.push(`console: ${m.text()}`);
    });
    await page.goto(`${server.url}?token=${TOKEN}`);
    await page.waitForTimeout(500);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (prevFlag === undefined) delete process.env.LINEUP_DEMO_AGENTS;
    else process.env.LINEUP_DEMO_AGENTS = prevFlag;
    // 端末やサーバーの後始末が worktree に書き込み中のことがあるので、消せるまでやり直す
    if (tmp) rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }, 60_000);

  const openDialog = async (width: number, theme: 'light' | 'dark') => {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate((t) => localStorage.setItem('lineup.theme', t), theme);
    await page.goto(`${server.url}workspaces/${wsId}`);
    await page.locator('.ws-bar').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: /Agent を起動/ }).click();
    await page.locator('[role="dialog"]').waitFor();
    await page.mouse.move(2, 2); // 押した位置にダイアログのボタンが来ても hover 色にならないよう外す
    await page.waitForTimeout(250);
  };

  for (const width of [1024, 1440]) {
    for (const theme of ['light', 'dark'] as const) {
      it(`${width} ${theme}: ボタンと入力欄が他のダイアログと揃う`, async () => {
        errors.length = 0;
        await openDialog(width, theme);
        const m = await page.evaluate(() => {
          (document.activeElement as HTMLElement | null)?.blur(); // フォーカス中は枠が --accent になるので外してから測る
          const dlg = document.querySelector('[role="dialog"]')!;
          const css = (v: string, prop: 'color' | 'borderTopColor') => {
            const probe = document.createElement('i');
            probe.style[prop === 'color' ? 'color' : 'borderTopColor'] = `var(${v})`;
            probe.style.borderTopStyle = 'solid';
            document.body.append(probe);
            const out = getComputedStyle(probe)[prop];
            probe.remove();
            return out;
          };
          const btn = (re: RegExp) => Array.from(dlg.querySelectorAll<HTMLElement>('.dialog-foot button')).find((b) => re.test(b.textContent ?? ''))!;
          const primary = btn(/起動/);
          const cancel = btn(/キャンセル/);
          const ps = getComputedStyle(primary);
          const ta = dlg.querySelector('textarea')!;
          return {
            inFoot: !!dlg.querySelector('.dialog-foot'),
            plainActions: !!dlg.querySelector('.modal-actions'),
            primaryBg: ps.backgroundColor,
            accent: css('--accent', 'color'),
            primaryH: primary.getBoundingClientRect().height,
            cancelH: cancel.getBoundingClientRect().height,
            radius: parseFloat(ps.borderTopLeftRadius),
            taBorder: getComputedStyle(ta).borderTopColor,
            control: css('--border-control', 'borderTopColor'),
            width: dlg.getBoundingClientRect().width,
            placeholder: ta.placeholder,
            scrollX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          };
        });
        expect(m.inFoot).toBe(true);
        expect(m.plainActions).toBe(false);
        expect(m.primaryBg).toBe(m.accent);
        expect(m.primaryH).toBeGreaterThanOrEqual(28);
        expect(m.radius).toBeGreaterThan(0);
        expect(m.cancelH).toBe(m.primaryH);
        expect(m.taBorder).toBe(m.control);
        expect(m.width).toBe(440);
        expect(m.placeholder).toBe('何をさせるか（空でも起動できます）');
        expect(m.scrollX).toBe(false);
        expect(errors).toEqual([]);
        await page.keyboard.press('Escape');
        await page.locator('[role="dialog"]').waitFor({ state: 'detached' });
      });
    }
  }

  for (const theme of ['light', 'dark'] as const) {
    it(`${theme}: primary 内の Kbd の文字と地のコントラスト比が 4.5 以上`, async () => {
      await openDialog(1440, theme);
      const ratio = await page.evaluate(() => {
        const primary = Array.from(document.querySelectorAll<HTMLElement>('.dialog-foot button')).find((b) => /起動/.test(b.textContent ?? ''))!;
        const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
        const over = (top: number[], bot: number[]) => {
          const a = top[3] ?? 1;
          return [0, 1, 2].map((i) => top[i] * a + bot[i] * (1 - a));
        };
        const lum = (c: number[]) => {
          const [r, g, b] = c.map((v) => {
            const x = v / 255;
            return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const kbds = Array.from(primary.querySelectorAll<HTMLElement>('.kbd'));
        let worst = 21;
        for (const k of kbds) {
          // 地: ボタン → 外側の .kbds → .kbd の順に重ねる
          let bg = parse(getComputedStyle(primary).backgroundColor).slice(0, 3);
          const chain: HTMLElement[] = [];
          for (let e: HTMLElement | null = k; e && e !== primary; e = e.parentElement) chain.unshift(e);
          for (const e of chain) {
            const c = parse(getComputedStyle(e).backgroundColor);
            if (c.length >= 3 && (c[3] ?? 1) > 0) bg = over(c, bg);
          }
          const fg = over(parse(getComputedStyle(k).color), bg);
          const [l1, l2] = [lum(fg), lum(bg)].sort((a, b) => b - a);
          worst = Math.min(worst, (l1 + 0.05) / (l2 + 0.05));
        }
        return kbds.length ? worst : 0;
      });
      expect(ratio).toBeGreaterThanOrEqual(4.5);
      await page.keyboard.press('Escape');
    });
  }

  it('未導入の Agent は disabled で「未導入」があり、導入済みが上', async () => {
    // 実機の PATH に Aider・Ollama があっても未導入として扱う
    await page.route('**/api/agent-kinds', async (route) => {
      const res = await route.fetch();
      const kinds = (await res.json()) as Array<{ id: string; installed: boolean }>;
      const body = kinds.map((k) => (/aider|ollama/.test(k.id) ? { ...k, installed: false } : k.id === 'claude' ? { ...k, installed: true } : k));
      await route.fulfill({ response: res, json: body });
    });
    await openDialog(1440, 'light');
    const rows = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('[role="dialog"] .launch-kind')).map((b) => ({ text: b.textContent ?? '', disabled: b.disabled })),
    );
    const off = rows.filter((r) => /Aider|Ollama/.test(r.text));
    expect(off).toHaveLength(2);
    for (const r of off) {
      expect(r.disabled).toBe(true);
      expect(r.text).toContain('未導入');
    }
    const firstOff = rows.findIndex((r) => r.disabled);
    const lastOn = rows.map((r) => r.disabled).lastIndexOf(false);
    expect(lastOn).toBeGreaterThanOrEqual(0);
    expect(lastOn).toBeLessThan(firstOff);
    await page.keyboard.press('Escape');
    await page.unroute('**/api/agent-kinds');
  });

  it('小見出し「Agent」「モデル」「最初の指示（任意）」が 3 つある', async () => {
    await openDialog(1440, 'light');
    const heads = await page.locator('[role="dialog"] .launch-head').allTextContents();
    expect(heads.map((t) => t.trim())).toEqual(['Agent', 'モデル', '最初の指示（任意）']);
    await page.keyboard.press('Escape');
  });

  it('/api/agent-kinds の installed が /api/agents/status の導入状態と一致する', async () => {
    const h = { Authorization: `Bearer ${TOKEN}` };
    const kinds = (await (await fetch(`${server.url}api/agent-kinds`, { headers: h })).json()) as Array<{ id: string; installed: boolean }>;
    const st = (await (await fetch(`${server.url}api/agents/status`, { headers: h })).json()) as { agents: Array<{ id: string; status: string }> };
    expect(kinds.length).toBeGreaterThan(0);
    let compared = 0;
    for (const k of kinds) {
      const d = st.agents.find((a) => a.id === k.id);
      if (!d) continue;
      compared++;
      expect(k.installed).toBe(d.status !== 'not-installed');
    }
    expect(compared).toBeGreaterThan(0);
  });

  it('導入済み Agent は従来どおり選べる', async () => {
    await openDialog(1440, 'light');
    const claude = page.locator('[role="dialog"] .launch-kind[data-kind="claude"]');
    expect(await claude.isDisabled()).toBe(false);
    await claude.click();
    expect(await claude.getAttribute('aria-checked')).toBe('true');
    await page.keyboard.press('Escape');
  });

  it('モデル選択の箱で Esc を押すと箱だけ閉じ、ダイアログは残る', async () => {
    await openDialog(1440, 'light');
    const box = page.locator('[role="dialog"] [role="combobox"]');
    await box.focus();
    await page.keyboard.press('Enter');
    expect(await box.getAttribute('aria-expanded')).toBe('true');
    await page.keyboard.press('Escape');
    expect(await box.getAttribute('aria-expanded')).toBe('false');
    expect(await page.locator('[role="dialog"]').count()).toBe(1);
    await page.keyboard.press('Escape');
    await page.locator('[role="dialog"]').waitFor({ state: 'detached' });
  });

  it('⌘↵ で起動 API が呼ばれ console error が無い', async () => {
    errors.length = 0;
    const calls: Array<{ kindId?: string; prompt?: string }> = [];
    await page.route(`**/api/workspaces/${wsId}/agents`, async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      calls.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'fake-agent', workspaceId: wsId, kindId: 'x', status: 'running' }) });
    });
    await openDialog(1440, 'light');
    await page.locator('[role="dialog"] textarea').fill('テストの指示');
    await page.keyboard.press('Meta+Enter');
    await page.locator('[role="dialog"]').waitFor({ state: 'detached' });
    expect(calls).toHaveLength(1);
    expect(calls[0].prompt).toBe('テストの指示');
    expect(errors).toEqual([]);
  });
});
