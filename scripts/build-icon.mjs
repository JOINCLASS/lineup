// assets/icon.svg から assets/icon.png（1024）と assets/icon.icns を作り直す。macOS（sips・iconutil）と Chrome が要る
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const svg = readFileSync('assets/icon.svg', 'utf8');
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
await page.setContent(`<style>body{margin:0}</style>${svg}`);
await page.screenshot({ path: 'assets/icon.png', omitBackground: true });
await browser.close();

const iconset = join(tmpdir(), 'ai-workbench.iconset');
rmSync(iconset, { recursive: true, force: true });
mkdirSync(iconset);
for (const size of [16, 32, 128, 256, 512]) {
  for (const [scale, suffix] of [[1, ''], [2, '@2x']]) {
    const px = String(size * scale);
    execFileSync('sips', ['-z', px, px, 'assets/icon.png', '--out', join(iconset, `icon_${size}x${size}${suffix}.png`)], { stdio: 'ignore' });
  }
}
execFileSync('iconutil', ['-c', 'icns', iconset, '-o', 'assets/icon.icns']);
rmSync(iconset, { recursive: true, force: true });
console.log('assets/icon.png と assets/icon.icns を作り直しました');
