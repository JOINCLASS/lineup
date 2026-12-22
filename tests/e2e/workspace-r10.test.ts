// 第5版U FR-5（画面レビュー r10 N145・N146・N76・N112・N122・N119）: Workspace の幅・Commit 欄・読み込み中
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Route } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { browser, setup } from './workspaceFixture';

const TOKEN = 'e2e-ws-r10-token-0123456789';

describe.skipIf(!browser)('e2e: Workspace r10（幅・Commit 欄・読み込み中）', () => {
  const s = setup(TOKEN, 'ws-r10');
  const wsUrl = (id = s.wsId) => `${s.server.url}workspaces/${encodeURIComponent(id)}?token=${TOKEN}`;
  const box = (sel: string) => s.page.locator(sel).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; });
  const api = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${s.server.url}${path.slice(1)}`, { method, headers: { 'x-workbench': '1', authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return (await r.json()) as any;
  };
  const dirty = () => writeFileSync(join(s.wsPath, 'r10-added.txt'), 'x\n');

  it('Commit 欄は開いた直後から 76px 以上で文字が切れず、変更の欄は 260px 以内', async () => {
    dirty();
    for (const width of [1440, 1024]) {
      await s.page.setViewportSize({ width, height: 800 });
      await s.page.goto(wsUrl());
      await s.page.locator('.commit-msg').waitFor();
      const m = await s.page.locator('.commit-msg').evaluate((el: HTMLTextAreaElement) => ({ client: el.clientHeight, scroll: el.scrollHeight }));
      expect(m.client, `幅 ${width}`).toBeGreaterThanOrEqual(76);
      expect(m.client).toBeGreaterThanOrEqual(m.scroll);
      if (width < 1200) expect((await box('.changes-col')).w).toBeLessThanOrEqual(260);
    }
  }, 60_000);

  it('1024px で左の欄を開いても Editor は 560px 以上', async () => {
    await s.page.setViewportSize({ width: 1024, height: 700 });
    await s.page.goto(wsUrl());
    await s.page.locator('.editor-area').waitFor();
    expect((await box('.editor-area')).w).toBeGreaterThanOrEqual(560);
    await s.page.locator('body').click({ position: { x: 600, y: 300 } });
    await s.page.keyboard.press('[');
    await s.page.locator('.app.side-open').waitFor();
    expect((await box('.editor-area')).w).toBeGreaterThanOrEqual(560);
    expect((await box('.changes-col')).w).toBeLessThanOrEqual(260);
  }, 60_000);

  it('読み込み中は「Terminal がありません」と変更数を出さず骨組みを出し、Merge は最初から disabled で名前が同じ', async () => {
    await s.page.setViewportSize({ width: 1440, height: 900 });
    await s.page.goto(`${s.server.url}?token=${TOKEN}`);
    await s.page.locator('.sidebar').waitFor();
    const delayed = async (r: Route) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue().catch(() => undefined); };
    await s.page.route('**/api/workspaces/*/changes*', delayed);
    await s.page.route('**/api/workspaces/*/terminals', delayed);
    await s.page.goto(wsUrl());
    const merge = s.page.getByRole('button', { name: 'main へ Merge' });
    await merge.waitFor();
    expect(await merge.isDisabled()).toBe(true);
    const text = await s.page.locator('body').innerText();
    expect(text).not.toContain('Terminal がありません');
    expect(await s.page.locator('.changes-col .skeleton').count()).toBeGreaterThan(0);
    expect(await s.page.locator('.git-changes-head .count-pill').count()).toBe(0);
    await s.page.unroute('**/api/workspaces/*/changes*', delayed);
    await s.page.unroute('**/api/workspaces/*/terminals', delayed);
    await s.page.locator('.git-changes-head .count-pill').waitFor();
    await s.page.waitForFunction(() => !(document.querySelector('.merge-btn') as HTMLButtonElement)?.disabled);
    expect(await s.page.getByRole('button', { name: 'main へ Merge' }).count()).toBe(1);
  }, 60_000);

  it('保存のトーストが Merge ボタンに重ならない', async () => {
    dirty();
    await s.page.goto(wsUrl());
    await s.page.locator('.file-tree [data-path="r10-added.txt"]').click();
    const editor = s.page.locator('.monaco-editor textarea').first();
    await editor.waitFor({ state: 'attached', timeout: 30_000 });
    await editor.focus();
    await s.page.locator('.monaco-editor .view-lines').first().click();
    await s.page.keyboard.type('zzz');
    await s.page.keyboard.press('Meta+s');
    await s.page.keyboard.press('Control+s');
    await s.page.locator('.toast').first().waitFor();
    const t = await box('.toast');
    const m = await box('.merge-btn');
    const overlap = t.x < m.right && t.right > m.x && t.y < m.bottom && t.bottom > m.y;
    expect(overlap).toBe(false);
  }, 60_000);

  it('Commit 下書きに指示の写しが入らない', async () => {
    const prompt = '指示の本文です。関連するテストも確認してください。';
    const t = await api('POST', '/api/tasks', { title: 'README の導入手順を更新', prompt, kind: '調査', agentKind: 'gemini', model: 'm', baseBranch: 'main' });
    for (let i = 0; i < 100; i++) {
      const st = (await api('GET', `/api/tasks/${t.id}`)).state;
      if (st !== 'working' && st !== 'attention') break;
      await new Promise((r) => setTimeout(r, 200));
    }
    const ws = (await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>;
    const path = ws.find((w) => w.id === t.workspaceId)!.path;
    writeFileSync(join(path, 'README.md'), 'changed\n');
    execFileSync('git', ['add', 'README.md'], { cwd: path, stdio: 'ignore' });
    await s.page.goto(wsUrl(t.workspaceId));
    await s.page.getByRole('button', { name: '下書き' }).click();
    await s.page.waitForFunction(() => ((document.querySelector('.commit-msg') as HTMLTextAreaElement)?.value.length ?? 0) > 0);
    const v = await s.page.locator('.commit-msg').inputValue();
    expect(v).toContain('README.md');
    expect(v).not.toContain('指示の本文');
    expect(v).not.toContain('関連するテスト');
  }, 90_000);

  it('未保存タブを閉じる確認に primary の「保存して閉じる」がある', async () => {
    await s.page.goto(wsUrl());
    await s.page.locator('.file-tree [data-path="workbench.config.json"]').click();
    const editor = s.page.locator('.monaco-editor textarea').first();
    await editor.waitFor({ state: 'attached', timeout: 30_000 });
    await editor.focus();
    await s.page.locator('.monaco-editor .view-lines').first().click();
    await s.page.keyboard.type('zzz');
    await s.page.locator('.tab .dirty').waitFor();
    await s.page.getByRole('button', { name: /workbench\.config\.json.*閉じる/ }).first().click();
    const dialog = s.page.locator('[role="alertdialog"]');
    await dialog.waitFor();
    const save = dialog.getByRole('button', { name: '保存して閉じる' });
    expect(await save.count()).toBe(1);
    expect(await save.evaluate((el) => el.className)).toContain('primary');
    expect(await dialog.getByRole('button', { name: '保存せずに閉じる' }).count()).toBe(1);
    expect(await dialog.getByRole('button', { name: /^キャンセル/ }).count()).toBe(1);
    await s.page.keyboard.press('Escape');
  }, 60_000);
});
