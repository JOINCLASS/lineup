// T9: LINEUP_DEMO=1 の本物の配線で、入力欄から開始→一覧→タスク画面→Merge を通し、全画面の健全性（横スクロール・console・使わないもの・構造の約束）を検査する。Chrome が無ければ skip
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { summarizeStats } from '../../src/shared/stats';
import { DEMO_MODELS, loadLineupDemo, type LineupDemo } from '../../src/server/lineupDemo';
import { startServer, type Started } from '../../src/server/start';
import { COMMON_RULES, CONTRACT, TASK_RULES, violations } from '../support/structure';
import { buildWeb } from './buildWeb';

const TOKEN = 'e2e-all-token-0123456789';
const STEP = 120_000;
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);
const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
];

describe.skipIf(!browser)('e2e: 全画面の統合確認（LINEUP_DEMO）', () => {
  let tmp: string;
  let demo: LineupDemo;
  let server: Started;
  let ctx: BrowserContext;
  let page: Page;
  const errors: string[] = [];
  const prevCfg = process.env.WORKBENCH_CONFIG_DIR;
  const open = async (p: string) => {
    await page.goto(`${server.url}${p.replace(/^\//, '')}`);
    // ホームは Agent の検出が終わると入力欄が出る。出てから検査する
    if (p === '/') await page.locator('.home-compose .composer').waitFor();
    // タスク画面は取得が終わって情報欄が出てから検査する（負荷が高いと 700ms では描き終わらず、構造の検査が 0 件で落ちていた）
    if (/^\/tasks\/(?!new\b)/.test(p)) await page.locator('.task-grid > .info').waitFor();
    await page.waitForTimeout(700);
  };
  const byState = (s: string) => demo.tasks[demo.tasks.findIndex((t) => demo.stateOf(t.id) === s)].id;
  const screens = () => [
    { path: '/', rules: [...COMMON_RULES, ...CONTRACT.Tasks] },
    ...(['attention', 'working', 'conflict', 'discarded'] as const).map((s) => ({ path: `/tasks/${byState(s)}`, rules: [...COMMON_RULES, ...TASK_RULES(s)] })),
    { path: '/stats', rules: COMMON_RULES },
    // Workspaces には見本が無く .page-head の帯を持たないので、骨格の項目だけを当てる
    { path: '/workspaces', rules: COMMON_RULES.filter((r) => !r.selector.includes('page-head')) },
    { path: '/settings/agents', rules: COMMON_RULES },
  ];

  beforeAll(async () => {
    tmp = realpathSync(mkdtempSync(join(tmpdir(), 'wb-e2e-all-')));
    demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp })!;
    process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
    writeFileSync(
      join(demo.repo, 'workbench.config.json'),
      JSON.stringify({
        models: DEMO_MODELS, // 見本の単価を残す（設定に行の無いモデルは費用に入れない）
        agents: [
          { id: 'fake-a', label: 'Fake A', command: 'sh', args: ['-c', 'printf "ready> "; read l'], idlePattern: 'ready> $' },
          // すぐ終わる Agent（作業中でない状態のタスクを作る）
          { id: 'fake-done', label: 'Fake Done', command: 'sh', args: ['-c', 'exit 0'] },
          // 長く動き続ける Agent（作業中のタスクを作る）
          { id: 'fake-busy', label: 'Fake Busy', command: 'sh', args: ['-c', 'sleep 300'] },
        ],
        verifyCommands: ['true'],
        allowCustomModel: true,
      }),
    );
    const webRoot = join(tmp, 'web');
    await buildWeb(webRoot);
    server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot });
    ctx = await browser!.newContext({ viewport: VIEWPORTS[0] });
    page = await ctx.newPage();
    page.setDefaultTimeout(20_000);
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/favicon/.test(m.location().url ?? '')) errors.push(`console: ${m.text()}`);
    });
    await page.goto(`${server.url}?token=${TOKEN}`);
    const call = (path: string, body?: unknown) =>
      fetch(`${server.url}api${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      }).then((r) => r.json());
    const trust = (await call('/config-trust')) as { required: boolean; approved: boolean; hash: string | null };
    if (trust.required && !trust.approved) await call('/config-trust', { hash: trust.hash });
    // 見本データだけで同時実行の上限（4）に達しているので、新しい行を作れるよう上げる
    await fetch(`${server.url}api/task-options`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ maxConcurrentTasks: 8 }),
    });
    await page.waitForTimeout(800);
  }, 300_000);

  afterAll(async () => {
    await ctx?.close().catch(() => undefined);
    await server?.close().catch(() => undefined);
    await browser?.close().catch(() => undefined);
    if (prevCfg === undefined) delete process.env.WORKBENCH_CONFIG_DIR;
    else process.env.WORKBENCH_CONFIG_DIR = prevCfg;
    if (tmp) rmSync(tmp, { recursive: true, force: true });
  }, 60_000);

  it('/tasks/new は / の入力欄へ移る', async () => {
    await open('/tasks/new');
    await page.getByLabel('Agent への指示').waitFor();
    expect(new URL(page.url()).pathname).toBe('/');
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('Agent への指示');
  }, STEP);

  // 1 回の訪問で、その画面の検査に要るもの（横スクロール量・使わないもの・構造・表示テキスト）をまとめて取る。
  // 同じ幅・同じ画面を検査ごとに開き直さない（検査の項目と対象の画面・幅は変えない）
  type Seen = { over: number; found: string[]; html: string; text: string };
  const seen = new Map<string, Seen>();
  const inspect = async (vp: (typeof VIEWPORTS)[number], path: string): Promise<Seen> => {
    const key = `${vp.width}x${vp.height} ${path}`;
    const hit = seen.get(key);
    if (hit) return hit;
    await page.setViewportSize(vp);
    await open(path);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const found = await page.evaluate(() => {
      const bad: string[] = [];
      const emoji = /\p{Extended_Pictographic}/u;
      // Monaco（外部ライブラリ）の内部描画は数えない。自前のマークアップだけを対象にする
      for (const el of Array.from(document.body.querySelectorAll('*:not(.monaco-editor *):not(.monaco-editor)'))) {
        const cs = getComputedStyle(el);
        if (/gradient/.test(cs.backgroundImage)) bad.push(`gradient ${el.className}`);
        if (el.tagName === 'SELECT') bad.push('select');
        if (parseFloat(cs.animationDuration) > 0 && cs.animationName !== 'none') bad.push(`animation ${el.className}`);
        const own = Array.from(el.childNodes)
          .filter((n) => n.nodeType === 3 && n.textContent?.trim())
          .map((n) => n.textContent)
          .join('');
        if (own) {
          if (parseFloat(cs.fontSize) < 11) bad.push(`font ${cs.fontSize} ${el.className}`);
          if (emoji.test(own)) bad.push(`emoji ${own.trim()}`);
        }
      }
      return bad;
    });
    const r: Seen = { over, found, html: await page.content(), text: await page.locator('body').innerText() };
    seen.set(key, r);
    return r;
  };

  it('全画面で 1440 と 1280 に横スクロールが無い', async () => {
    for (const vp of VIEWPORTS) {
      for (const s of screens()) {
        expect((await inspect(vp, s.path)).over, `${vp.width}x${vp.height} ${s.path}`).toBeLessThanOrEqual(0);
      }
    }
  }, STEP);

  it('全画面で使わないものが0件・構造の約束が全項目通る', async () => {
    for (const s of screens()) {
      const r = await inspect(VIEWPORTS[0], s.path);
      expect(r.found, s.path).toEqual([]);
      expect(violations(r.html, s.rules), s.path).toEqual([]);
    }
  }, STEP);

  it('全画面の表示テキストに「Codex ·」（CLI なし）が無く、Stats に「Codex CLI · gpt-5」が出る', async () => {
    for (const s of screens()) expect((await inspect(VIEWPORTS[0], s.path)).text, s.path).not.toMatch(/Codex ·/);
    expect((await inspect(VIEWPORTS[0], '/stats')).text).toContain('Codex CLI · gpt-5');
  }, STEP);

  it('入力欄で ⌘↵ → 一覧に新しい行 → 要対応のタスクを Merge できる', async () => {
    await page.setViewportSize(VIEWPORTS[0]);
    await open('/');
    const input = page.getByLabel('Agent への指示');
    await input.waitFor();
    await page.locator('.composer-bar .opt[aria-haspopup="listbox"]').nth(1).click();
    await page.locator('.popover .combo', { hasText: 'Fake A' }).first().click();
    await input.fill('統合確認のタスクを作る。二文目');
    await page.keyboard.press('ControlOrMeta+Enter');
    await page.locator('.row', { hasText: '統合確認のタスクを作る' }).waitFor();
    expect(new URL(page.url()).pathname).toBe('/');
    await page.locator('.row', { hasText: '設定画面の保存ボタンが反応しない' }).first().click();
    await page.waitForURL(/\/tasks\/[^/]+$/);
    await page.locator('.band.attention').waitFor();
    // r10-#2: 要対応のタスクは Merge できない（ボタンは無効で理由が出る）
    expect(await page.getByRole('button', { name: 'Merge', exact: true }).isDisabled()).toBe(true);
    expect(await page.locator('.merge-reason').innerText()).toMatch(/Merge/);
  }, STEP);

  // ---- T8: 受け入れ条件の主要な流れを実配線（本物のサーバー・git・ブラウザ）で通す ----
  const api = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${server.url}api${path}`, {
      method,
      headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, json: (await r.json().catch(() => null)) as any };
  };
  const newTask = async (agentKind: string, title: string) => {
    const r = await api('POST', '/tasks', { title, prompt: title, kind: '調査', agentKind, model: 'sonnet', baseBranch: 'main', verifyCommand: 'true' });
    expect(r.status, JSON.stringify(r.json)).toBeLessThan(300);
    return r.json.id as string;
  };

  it('検証 → コードが変わって古い判定 → 3 箇所に「古い（再実行が必要）」→ Merge 拒否（実配線）', async () => {
    const id = await newTask('fake-done', 'T8 古い検証の流れ');
    await expect.poll(async () => (await api('GET', `/tasks/${id}`)).json.state, { timeout: 20_000 }).not.toBe('working');
    const v = await api('POST', `/tasks/${id}/verify`);
    expect(v.status, JSON.stringify(v.json)).toBeLessThan(300);
    let t = (await api('GET', `/tasks/${id}`)).json;
    expect(t.verifyFreshness).toBe('fresh');
    // 検証の後に、そのタスクの Workspace のコードを変える
    const ws = ((await api('GET', '/workspaces')).json as Array<{ id: string; path: string }>).find((w) => w.id === t.workspaceId)!;
    writeFileSync(join(ws.path, 't8-after-verify.txt'), 'changed after verify\n');
    t = (await api('GET', `/tasks/${id}`)).json;
    expect(t.verifyFreshness).toBe('stale');
    // タスク画面の検証欄
    await page.setViewportSize(VIEWPORTS[0]);
    await open(`/tasks/${id}`);
    await page.getByText('古い（再実行が必要）').first().waitFor();
    // 了承なしの Merge は 409 で、main に入らない
    const before = execFileSync('git', ['-C', demo.repo, 'rev-parse', 'main'], { encoding: 'utf8' });
    const m = await api('POST', `/tasks/${id}/complete`, {});
    expect(m.status).toBe(409);
    expect(execFileSync('git', ['-C', demo.repo, 'rev-parse', 'main'], { encoding: 'utf8' })).toBe(before);
    // 一覧の行（完了後の表示）は Merge を了承した後に出る。ここでは一覧が「合格」と出さないことだけ見る
    await open('/');
    const row = page.locator('.row', { hasText: 'T8 古い検証の流れ' });
    await row.waitFor();
    expect(await row.innerText()).not.toContain('合格');
  }, STEP);

  it('作業中のタスクの Merge は API で 409 になる（了承しても）', async () => {
    const id = await newTask('fake-busy', 'T8 作業中の Merge 拒否');
    await expect.poll(async () => (await api('GET', `/tasks/${id}`)).json.state, { timeout: 20_000 }).toBe('working');
    const m = await api('POST', `/tasks/${id}/complete`, { acknowledgeUnverified: true });
    expect(m.status).toBe(409);
    expect(JSON.stringify(m.json)).toContain('作業中');
    await api('POST', `/tasks/${id}/abort`, { confirmDiscardDirty: true });
  }, STEP);

  it('競合タスク → Workspace で直す → 未解決ファイルを Stage → Merge は確認ダイアログを通る', async () => {
    const id = byState('conflict');
    await page.setViewportSize(VIEWPORTS[0]);
    await open(`/tasks/${id}`);
    await page.getByRole('button', { name: 'Workspace で直す' }).click();
    await page.waitForURL(/\/workspaces\/[^/?]+/, { timeout: 30_000 });
    const wsId = new URL(page.url()).pathname.split('/').pop()!;
    await page.locator('.ws-git, [aria-label="Git"]').first().waitFor().catch(() => undefined);
    expect(await page.locator('body').innerText()).not.toContain('見つかりません');
    const t = (await api('GET', `/tasks/${id}`)).json;
    expect(t.workspaceId).toBe(wsId);
    // 未解決の競合ファイルを Stage できる
    const ch = (await api('GET', `/workspaces/${wsId}/changes`)).json as Array<{ path: string }>;
    const file = (ch[0]?.path ?? 'src/router.ts') as string;
    const st = await api('POST', `/workspaces/${wsId}/stage`, { files: [file] });
    expect(st.status, JSON.stringify(st.json)).toBeLessThan(300);
    // Workspace の Merge はタスク画面と同じ確認ダイアログを通る（API の文をそのまま出さない）
    await page.reload();
    await page.getByRole('button', { name: /^Merge$/ }).first().click();
    const dlg = page.getByRole('alertdialog');
    await dlg.waitFor({ timeout: 8000 }).catch(async () => {
      throw new Error(`確認ダイアログが出ない。画面:\n${(await page.locator('body').innerText()).slice(0, 1500)}\nボタン: ${(await page.getByRole('button').allInnerTexts()).join(' | ')}`);
    });
    const text = await dlg.innerText();
    expect(text).toContain('Merge');
    expect(text).not.toMatch(/HTTP \d{3}|Error:/);
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'hidden' });
  }, STEP);

  it('Stats の集計が API・shared の関数・画面で一致する（費用合計・合格率・合格1件あたり）', async () => {
    const rows = (await api('GET', '/stats/models')).json as Array<{ overall: { passRate: number | null; totalCost: { amount: number } | null; costPerPass: { amount: number } | null } }>;
    expect(rows.length).toBeGreaterThan(0);
    const overall = rows[0].overall;
    const tasks = (await api('GET', '/tasks')).json as Parameters<typeof summarizeStats>[0];
    const calc = summarizeStats(tasks.filter((t) => t.status === 'completed' || t.status === 'discarded'));
    if (overall.totalCost && calc.totalCost) expect(overall.totalCost.amount).toBeCloseTo(calc.totalCost.amount, 3);
    await page.setViewportSize(VIEWPORTS[0]);
    await open('/stats?kind=all');
    const val = async (label: string) => (await page.locator('.metric', { hasText: label }).first().locator('.v').innerText()).trim();
    const num = (s: string) => Number(s.replace(/[^0-9.]/g, ''));
    // 定額の Agent があるとき、費用の合計は API の Agent の費用だけ（見本は全員が定額なので 0）
    const allRows = rows as unknown as Array<{ billing?: string; totalCost?: { amount: number } | null }>;
    const hasSub = allRows.some((r) => r.billing === 'subscription');
    const apiCost = allRows.filter((r) => r.billing !== 'subscription').reduce((n, r) => n + (r.totalCost?.amount ?? 0), 0);
    const allSub = allRows.length > 0 && allRows.every((r) => r.billing === 'subscription');
    if (allSub) expect(await page.locator('.metric .k', { hasText: /^費用の合計$/ }).count()).toBe(0); // 全定額は「API 換算の合計（参考）」に分ける
    else expect(num(await val('費用の合計'))).toBeCloseTo(hasSub ? apiCost : overall.totalCost!.amount, 1);
    expect(num(await val('検証合格率'))).toBe(Math.round(overall.passRate! * 100));
    if (!hasSub) expect(num(await val('合格1件あたりの費用'))).toBeCloseTo(overall.costPerPass!.amount, 2);
  }, STEP);

  it('追加の画面（Workspace・Settings 各区分・浮く入力欄・Stats の絞り込み）も 3 幅で横スクロール 0', async () => {
    const wsId = demo.tasks.find((t) => demo.stateOf(t.id) === 'attention')!.workspaceId;
    const extra = [`/workspaces/${wsId}`, '/settings/general', '/settings/tasks', '/settings/config-files', '/settings/keys', '/?compose=1', '/stats?range=30d','/stats?kind=不具合修正'];
    for (const vp of VIEWPORTS) {
      await page.setViewportSize(vp);
      for (const p of extra) {
        await page.goto(`${server.url}${p.replace(/^\//, '')}`);
        await page.waitForTimeout(900);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(over, `${vp.width} ${p}`).toBeLessThanOrEqual(0);
      }
    }
  }, STEP);

  it('全画面を通して console error と pageerror が 0 件', () => {
    expect(errors).toEqual([]);
  });
});

// ---- 比較画像と2つの対応表（ブラウザ不要） ----
const read = (p: string) => readFileSync(p, 'utf8');
const section = (text: string, heading: string) => {
  const i = text.indexOf(heading);
  expect(i, `${heading} が無い`).toBeGreaterThanOrEqual(0);
  const rest = text.slice(i + heading.length);
  const j = rest.search(/\n## /);
  return j < 0 ? rest : rest.slice(0, j);
};
/** 対応表の「## 全指摘の対応表」の行を ID → [内容, テスト, 判定] にする */
const fixRows = (doc: string) => {
  const rows = new Map<string, string[]>();
  for (const line of section(read(doc), '## 全指摘の対応表').split('\n')) {
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length >= 4 && !/^-+$/.test(cells[0]) && cells[0] !== '指摘') rows.set(cells[0], cells.slice(1));
  }
  return rows;
};

describe('対応表と比較画像（FR-19）', () => {
  const r3 = read('docs/design/review-r3.md');
  const r9 = read('docs/eval/review-r9.md');
  const r3Ids = [
    ...[...section(r3, '## 第1回の34件の判定').matchAll(/^\| (\d+) \|/gm)].map((m) => m[1]),
    ...[...section(r3, '## 第2回の新しい指摘（N1〜N21）の判定').matchAll(/^\| (N\d+) \|/gm)].map((m) => m[1]),
    ...[...r3.matchAll(/^\*\*(N(?:2[2-9]|3\d|4[0-3]))[.*]/gm)].map((m) => m[1]),
  ];
  const r9Ids = [
    ...[...section(r9, '## 前回の指摘ごとの判定（r8 の「直すべき点」14 件）').matchAll(/^\| (\d+) \|/gm)].map((m) => `r8-${m[1]}`),
    ...[...section(r9, '## 新しい指摘（重い順・再現手順と直し方つき）').matchAll(/^(\d+)\. \*\*/gm)].map((m) => m[1]),
  ];

  it('指摘の数え方が review の本文と合う（34 + 43、14 + 11）', () => {
    expect(r3Ids).toHaveLength(34 + 43);
    expect(new Set(r3Ids).size).toBe(77);
    expect(r9Ids).toHaveLength(14 + 11);
  });

  for (const [label, doc, ids] of [
    ['review-r3', 'docs/design/review-r3-fixes.md', r3Ids],
    ['review-r9', 'docs/eval/review-r9-fixes.md', r9Ids],
  ] as const) {
    it(`${label} の全指摘が対応表にあり、テストまたは理由と判定が書かれ、テストのファイルが実在する`, () => {
      const rows = fixRows(doc);
      const missing = ids.filter((id) => !rows.has(id));
      expect(missing, '表に無い指摘').toEqual([]);
      for (const id of ids) {
        const [what, test, verdict] = rows.get(id)!;
        expect(what, `${id} の内容`).not.toBe('');
        expect(verdict, `${id} の判定`).toMatch(/^(直した|直った|直っていた|直さない)/);
        expect(test, `${id} のテスト`).not.toBe('');
        for (const f of test.match(/tests\/[\w./-]+\.(?:test|spec)\.tsx?/g) ?? []) expect(existsSync(f), `${id}: ${f}`).toBe(true);
        // 「直さない」は理由が要る。テスト欄が「—」の行は判定の欄に理由がある
        if (test === '—' && verdict.startsWith('直さない')) expect(verdict.length, `${id} の理由`).toBeGreaterThan(12);
        else if (test !== '—') expect(test, `${id}`).toMatch(/tests\//);
      }
    });
  }

  it('比較画像が 1024・1440 で全画面そろっている', () => {
    for (const w of [1024, 1440]) {
      for (const name of ['home', 'task-attention', 'task-working', 'task-conflict', 'task-discarded', 'stats', 'agents', 'workspaces', 'workspace', 'settings', 'settings-keys', 'compose']) {
        for (const f of [`${name}-${w}.png`, `${name}-compare-${w}.png`]) expect(existsSync(`docs/screenshots/${f}`), f).toBe(true);
      }
    }
  });
});
