// 第5版R FR-6: Workspace の塊の「取り消す」は確認を通し、Base との差を更新する
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { browser, setup } from './workspaceFixture';

const TOKEN = 'e2e-hunk-revert-token-0123456789';

describe.skipIf(!browser)('e2e: 塊の取り消し確認', () => {
  const s = setup(TOKEN, 'hunk-revert');
  const file = () => join(s.wsPath, 'README.md');

  it('取り消すで確認が出て、キャンセルすると取り消されない', async () => {
    writeFileSync(file(), 'hi\nchanged\n');
    await s.page.goto(`${s.server.url}workspaces/${encodeURIComponent(s.wsId)}?token=${TOKEN}`);
    await s.page.locator('.merge-box').waitFor();
    const revert = s.page.getByRole('button', { name: '取り消す' }).first();
    await revert.waitFor();
    await revert.click();
    const dialog = s.page.locator('[role="alertdialog"]');
    await dialog.waitFor();
    await dialog.getByRole('button', { name: 'キャンセル' }).click();
    await s.page.waitForTimeout(500);
    expect(readFileSync(file(), 'utf8')).toBe('hi\nchanged\n');
    expect(await s.page.getByRole('button', { name: '取り消す' }).count()).toBe(1);
  }, 60_000);

  it('確認すると取り消され、Base との差が更新される', async () => {
    const count = async () => Number(((await s.page.locator('[data-testid="branch-count"]').innerText()).match(/\d+/) ?? ['-1'])[0]);
    const before = await count();
    await s.page.getByRole('button', { name: '取り消す' }).first().click();
    const dialog = s.page.locator('[role="alertdialog"]');
    await dialog.waitFor();
    await dialog.getByRole('button', { name: '取り消す' }).click();
    await s.page.locator('.hunk-panel .btn.danger-text').waitFor({ state: 'detached' });
    expect(readFileSync(file(), 'utf8')).toBe('hi\n');
    // 取り消した README.md ぶん「Base との差」が減る
    await expect.poll(count).toBe(before - 1);
  }, 60_000);
});
