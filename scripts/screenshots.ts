// LINEUP_DEMO=1 の見本データで全画面を撮り、見本 PNG と左右に並べた比較画像を docs/screenshots に出す。
// 実行: npx tsx scripts/screenshots.ts（実 Chrome が必要）
// 幅は 1024/1440（証跡用）。C 押下後は compose-after-c-<画面>-<幅>.png
// 出力: <画面>-1440.png / <画面>-1280.png（実画面）と <画面>-compare-1440.png / -compare-1280.png（左: 見本 / 右: 実画面）。home.png・task.png は README 用（1440）
import { mkdirSync, mkdtempSync, readFileSync, existsSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Page } from 'playwright-core';
import { loadLineupDemo } from '../src/server/lineupDemo';
import { startServer } from '../src/server/start';
import { buildWeb } from '../tests/e2e/buildWeb';

const TOKEN = 'screenshot-token-0123456789';
const out = resolve(process.env.SCREENSHOT_OUT ?? 'docs/screenshots'); // テストは一時フォルダに出す（作業ツリーを汚さない）
const mockups = resolve('docs/design/mockups');
const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'lineup-shot-')));
mkdirSync(out, { recursive: true });
const demo = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: tmp });
if (!demo) throw new Error('LINEUP_DEMO の見本データを作れませんでした');
process.env.WORKBENCH_CONFIG_DIR = demo.configDir;
process.env.LINEUP_DEMO_AGENTS = '1'; // Agents の検出結果を見本（3種が使える）にする
await buildWeb(join(tmp, 'web')); // vite の同時 build を直列化するロック付き（e2e と並列で走っても落ちない）
const server = await startServer({ repo: demo.repo, port: 0, token: TOKEN, webRoot: join(tmp, 'web') });
const browser = await chromium.launch({ channel: 'chrome', headless: true });

const idOf = (state: string) => demo.tasks.find((t) => demo.stateOf(t.id) === state)!.id;
/** name は見本 PNG（mockups/<name>-<幅>.png）と同じ。見本が無い画面は null */
const SCREENS: Array<{ name: string; path: string; mockup: string | null; ready?: string }> = [
  { name: 'home', path: '/', mockup: 'home', ready: '.home-compose .composer' },
  { name: 'task-attention', path: `/tasks/${idOf('attention')}`, mockup: 'task-attention', ready: '.band.attention' },
  { name: 'task-working', path: `/tasks/${idOf('working')}`, mockup: 'task-working', ready: '.task-grid' },
  { name: 'task-conflict', path: `/tasks/${idOf('conflict')}`, mockup: 'task-conflict', ready: '.band.conflict' },
  { name: 'task-discarded', path: `/tasks/${idOf('discarded')}`, mockup: 'task-discarded', ready: '.band.discarded' },
  { name: 'stats', path: '/stats', mockup: 'stats' },
  { name: 'agents', path: '/settings/agents', mockup: 'agents' },
  { name: 'workspaces', path: '/workspaces', mockup: 'workspaces' },
  { name: 'settings', path: '/settings/general', mockup: 'settings-general' },
  { name: 'settings-keys', path: '/settings/keys', mockup: 'settings-keys' },
  // Workspace 画面（要対応タスクの Workspace。見本 workspace と並べる）
  { name: 'workspace', path: `/workspaces/${demo.tasks.find((t) => demo.stateOf(t.id) === 'attention')!.workspaceId}`, mockup: 'workspace' },
  // キー操作なしの URL 再現で Compose を開いた状態（見本 new-task と並べる）
  { name: 'compose', path: '/?compose=1', mockup: 'new-task', ready: '[role=dialog] textarea' },
];
const VIEWPORTS = [{ width: 1440, height: 900 }, { width: 1024, height: 768 }];

const dataUri = (file: string) => `data:image/png;base64,${readFileSync(file).toString('base64')}`;
async function compare(page: Page, left: string, right: string, dest: string, label: string) {
  await page.setContent(
    `<body style="margin:0;background:#888;font:12px sans-serif;color:#fff"><div style="display:flex;gap:8px;align-items:flex-start">` +
      `<div><div style="padding:4px">見本 ${label}</div><img src="${dataUri(left)}" style="display:block"></div>` +
      `<div><div style="padding:4px">実画面 ${label}</div><img src="${dataUri(right)}" style="display:block"></div></div></body>`,
  );
  await page.locator('img').last().evaluate((i: HTMLImageElement) => i.decode());
  await page.screenshot({ path: dest, fullPage: true });
}

try {
  const headers = { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' };
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: vp });
    const page = await ctx.newPage();
    await page.goto(`${server.url}?token=${TOKEN}`);
    if (vp === VIEWPORTS[0]) {
      const st = (await (await fetch(`${server.url}api/config-trust`, { headers })).json()) as { required: boolean; approved: boolean; hash: string | null };
      if (st.required && !st.approved) await fetch(`${server.url}api/config-trust`, { method: 'POST', headers, body: JSON.stringify({ hash: st.hash }) });
    }
    for (const s of SCREENS) {
      await page.goto(`${server.url}${s.path.replace(/^\//, '')}`);
      if (s.ready) await page.locator(s.ready).first().waitFor({ timeout: 20_000 });
      await page.waitForTimeout(1200);
      const actual = join(out, `${s.name}-${vp.width}.png`);
      await page.screenshot({ path: actual });
      if (vp.width === 1440 && s.name === 'home') await page.screenshot({ path: join(out, 'home.png') });
      if (vp.width === 1440 && s.name === 'task-attention') await page.screenshot({ path: join(out, 'task.png') });
      // 見本に同じ幅が無ければ 1280 の見本で代用する
      const exact = s.mockup ? join(mockups, `${s.mockup}-${vp.width}.png`) : null;
      const ref = exact && existsSync(exact) ? exact : s.mockup ? join(mockups, `${s.mockup}-1280.png`) : null;
      if (ref && existsSync(ref)) {
        const cmp = await ctx.newPage();
        await compare(cmp, ref, actual, join(out, `${s.name}-compare-${vp.width}.png`), `${s.name} ${vp.width}`);
        await cmp.close();
      }
    }
    // C を押した後の画面（浮く入力欄）。ホームと Stats の両方
    for (const [name, path] of [['home', '/'], ['stats', '/stats']] as const) {
      await page.goto(`${server.url}${path.replace(/^\//, '')}`);
      await page.waitForTimeout(1000);
      await page.keyboard.press('c');
      await page.waitForTimeout(600);
      await page.screenshot({ path: join(out, `compose-after-c-${name}-${vp.width}.png`) });
      await page.keyboard.press('Escape');
    }
    await ctx.close();
  }
} finally {
  await browser.close();
  await server.close();
  rmSync(tmp, { recursive: true, force: true });
}
writeFileSync(join(out, '.gitkeep'), '');
