// T6: scripts/screenshots.ts が ?compose=1 を含む URL 再現の撮影を 1024・1440 で成功させ、比較画像を docs/screenshots に出す
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { chromium } from 'playwright-core';
import { describe, expect, it } from 'vitest';

const sh = promisify(execFile);
const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30_000 }).catch(() => null);
await browser?.close();

describe.skipIf(!browser)('scripts/screenshots.ts', () => {
  it('?compose=1 の撮影が 1024・1440 で成功し、比較画像ができる', async () => {
    const out = mkdtempSync(join(tmpdir(), 'lineup-shot-out-'));
    await sh(process.execPath, [resolve('node_modules/tsx/dist/cli.mjs'), 'scripts/screenshots.ts'], { cwd: resolve('.'), timeout: 280_000, env: { ...process.env, SCREENSHOT_OUT: out } });
    for (const w of [1024, 1440]) {
      for (const name of ['home', 'task-working', 'stats', 'workspaces', 'settings', 'settings-keys', 'workspace', 'compose']) {
        for (const f of [`${name}-${w}.png`, `${name}-compare-${w}.png`]) {
          const p = join(out, f);
          expect(existsSync(p), f).toBe(true);
          expect(statSync(p).size, f).toBeGreaterThan(5_000);
        }
      }
    }
  }, 300_000);
});
