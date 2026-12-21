// 第5版R FR-6: Workspace 遷移直後は「変更はありません」を出さず骨組みを出し、Merge を押せなくする
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Route } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { browser, setup } from './workspaceFixture';

const TOKEN = 'e2e-ws-loading-token-0123456789';

describe.skipIf(!browser)('e2e: Workspace の読み込み中', () => {
  const s = setup(TOKEN, 'ws-loading');
  const delayed = async (r: Route) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue().catch(() => undefined); };

  it('遷移直後は骨組みが出て「変更はありません」は無く、Merge は押せない', async () => {
    await s.page.goto(`${s.server.url}?token=${TOKEN}`);
    await s.page.locator('.sidebar').waitFor();
    await s.page.route('**/api/workspaces/*/changes*', delayed);
    await s.page.goto(`${s.server.url}workspaces/${encodeURIComponent(s.wsId)}`);
    await s.page.locator('.merge-btn').waitFor();
    expect(await s.page.locator('.changes-col .skeleton').count()).toBeGreaterThan(0);
    expect(await s.page.locator('.changes-col').innerText()).not.toContain('変更はありません');
    expect(await s.page.locator('.merge-btn').isDisabled()).toBe(true);
    await s.page.unroute('**/api/workspaces/*/changes*', delayed);
  }, 60_000);

  it('読み込み完了後は骨組みが消え、Merge が有効になる', async () => {
    writeFileSync(join(s.wsPath, 'added.txt'), 'x\n');
    await s.page.reload();
    await s.page.locator('.changes-col .skeleton').first().waitFor({ state: 'detached' });
    await s.page.waitForFunction(() => document.querySelector('.merge-btn') && !(document.querySelector('.merge-btn') as HTMLButtonElement).disabled);
  }, 60_000);
});
