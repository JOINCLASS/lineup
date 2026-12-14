// 見本を 1440×900 と 1280×800（幅の見本は 1024×700・1920×1080）で描画し、はみ出し・切れを数える。
// 使い方: node render.mjs [ページ名...]（Playwright は ai-workbench の node_modules から借りる。Chrome を使う）
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const require = createRequire(process.env.PLAYWRIGHT_FROM ?? path.join(os.homedir(), 'workspace/ai-workbench/package.json'));
const { chromium } = require('playwright');
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGES = ['home', 'new-task', 'task-working', 'task-attention', 'task-conflict', 'task-discarded', 'stats', 'agents', 'first-run', 'approve',
  // v3 で足した見本
  'home-empty', 'loading', 'workspaces', 'workspace', 'settings-general', 'settings-tasks', 'settings-config', 'settings-keys',
  'task-menu', 'compose-duplicate', 'compose-workspace', 'stats-few'];
const SIZES = [[1440, 900], [1280, 800]];
// 幅の見本（3 章の表の両端）。ファイル名は home-1024.png・home-1920.png
const EXTRA = { home: [[1024, 700], [1920, 1080]] };
const pages = process.argv.slice(2).length ? process.argv.slice(2) : [...PAGES, 'states'];

const browser = await chromium.launch({ channel: 'chrome' });
for (const name of pages) {
  const sizes = name === 'states' ? [[1440, 900]] : [...SIZES, ...(EXTRA[name] ?? [])];
  for (const [w, h] of sizes) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await page.goto('file://' + path.join(OUT, name + '.html'));
    await page.waitForTimeout(250);
    const report = await page.evaluate(() => {
      const out = { clipped: [], ellipsis: [], hscroll: document.scrollingElement.scrollWidth > innerWidth };
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        if (!el.childNodes.length || cs.display === 'none') continue;
        const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (!hasText) continue;
        const over = el.scrollWidth > el.clientWidth + 1 && cs.overflow !== 'visible';
        if (!over) continue;
        const t = el.textContent.trim().slice(0, 40);
        (cs.textOverflow === 'ellipsis' ? out.ellipsis : out.clipped).push(`${el.className || el.tagName}: ${t}`);
      }
      return out;
    });
    const file = name === 'states' ? `${name}.png` : `${name}-${w}.png`;
    await page.screenshot({ path: path.join(OUT, file), fullPage: name === 'states' });
    console.log(`${file}  横スクロール:${report.hscroll ? 'あり' : 'なし'}  切れ:${report.clipped.length}  省略:${report.ellipsis.length}`);
    for (const c of report.clipped) console.log('   切れ  ', c);
    for (const c of report.ellipsis) console.log('   省略  ', c);
    await page.close();
  }
}
await browser.close();
