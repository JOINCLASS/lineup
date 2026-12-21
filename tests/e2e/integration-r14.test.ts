// 第5版S2 T7: S6〜S8 の主要な流れを、実 git リポジトリ・実サーバ・実ブラウザで一気通貫に通す（モックなし）
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Route } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { browser, setup } from './workspaceFixture';

const TOKEN = 'e2e-integration-r14-token-0123456789';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');

describe.skipIf(!browser)('e2e: r14 統合（S6〜S8）', () => {
  const s = setup(TOKEN, 'integration-r14');
  const api = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`${s.server.url}${path.slice(1)}`, { method, headers: { 'x-workbench': '1', authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    return (await r.json()) as any;
  };
  const wsUrl = (id: string) => `${s.server.url}workspaces/${encodeURIComponent(id)}?token=${TOKEN}`;
  const dialog = () => s.page.locator('[role="alertdialog"]');
  let b: { id: string; wsId: string; path: string };

  it('Workspace を開くと骨組みが出て、両 API が返った後に変更の欄が出て Merge が有効になる', async () => {
    // 変更ありのタスク（同一ファイルを Stage 後に更に編集）を実 git で用意する
    const t = await api('POST', '/api/tasks', { title: '変更あり', prompt: '指示', kind: '調査', agentKind: 'gemini', model: 'm', baseBranch: 'main' });
    const ws = (await api('GET', '/api/workspaces')) as Array<{ id: string; path: string }>;
    b = { id: t.id, wsId: t.workspaceId, path: ws.find((w) => w.id === t.workspaceId)!.path };
    writeFileSync(join(b.path, 'README.md'), 'hi\nstaged\n');
    await api('POST', `/api/workspaces/${b.wsId}/stage`, { files: ['README.md'] });
    writeFileSync(join(b.path, 'README.md'), 'hi\nstaged\nunstaged\n');
    const delayed = async (r: Route) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue().catch(() => undefined); };
    const pats = ['**/api/workspaces/*/tree*', '**/api/workspaces/*/changes*'];
    for (const p of pats) await s.page.route(p, delayed);
    await s.page.goto(wsUrl(b.wsId));
    await s.page.locator('.merge-btn').waitFor();
    expect(await s.page.locator('.skeleton').count()).toBeGreaterThan(0);
    expect(await s.page.locator('.changes-col').innerText()).not.toContain('変更はありません');
    expect(await s.page.locator('.merge-btn').isDisabled()).toBe(true);
    for (const p of pats) await s.page.unroute(p, delayed);
    await s.page.locator('.skeleton').first().waitFor({ state: 'detached', timeout: 15_000 });
    await s.page.waitForFunction(() => { const m = document.querySelector('.merge-btn') as HTMLButtonElement | null; return !!m && !m.disabled; });
    expect(await s.page.locator('.changes-col').innerText()).toContain('README.md');
  }, 60_000);

  it('同一ファイルを部分 Stage すると両群に出て、Commit 下書きがファイル名の箇条書きになる', async () => {
    await s.page.goto(wsUrl(b.wsId));
    await s.page.locator('[data-testid="group-staged"]').waitFor();
    const names = (id: string) =>
      s.page.locator(`[data-testid="${id}"]`).locator('xpath=following-sibling::ul[1]').locator('.change-name').evaluateAll((els) => els.map((e) => (e as HTMLElement).title));
    expect(await names('group-staged')).toContain('README.md');
    expect(await names('group-unstaged')).toContain('README.md');
    const field = s.page.getByLabel('Commit メッセージ');
    await s.page.getByRole('button', { name: '下書き' }).click();
    await s.page.waitForFunction(() => (document.querySelector('.commit-box textarea') as HTMLTextAreaElement | null)?.value.length);
    const lines = (await field.inputValue()).split('\n');
    expect(lines.some((l) => /^[MADR?]\s+\S/.test(l))).toBe(false);
    expect(lines).toContain('- README.md');
  }, 60_000);

  it('Markdown の相対 PNG と <details> が Workspace のプレビューで表示される', async () => {
    mkdirSync(join(b.path, 'img'), { recursive: true });
    writeFileSync(join(b.path, 'img', 'dot.png'), PNG);
    writeFileSync(join(b.path, 'doc.md'), '# 文書\n\n![点](img/dot.png)\n\n<details><summary>詳細</summary>\n\n中身\n\n</details>\n');
    await s.page.goto(wsUrl(b.wsId));
    await s.page.locator('.file-tree [data-path="doc.md"]').click();
    const img = '.md-preview img[data-src="img/dot.png"]';
    await s.page.locator(img).waitFor();
    await s.page.waitForFunction((q) => { const i = document.querySelector(q) as HTMLImageElement | null; return !!i && i.naturalWidth > 0; }, img);
    expect(await s.page.locator('.md-preview details > summary', { hasText: '詳細' }).count()).toBe(1);
  }, 60_000);

  it('未保存タブを閉じると見出しにファイル名があり「保存せずに閉じる」で閉じられる', async () => {
    await s.page.goto(wsUrl(s.wsId));
    await s.page.locator('.merge-box').waitFor();
    await s.page.locator('.file-tree [data-path="workbench.config.json"]').click();
    const editor = s.page.locator('.monaco-editor textarea').first();
    await editor.waitFor({ state: 'attached', timeout: 30_000 });
    await editor.focus();
    await s.page.locator('.monaco-editor .view-lines').first().click();
    await s.page.keyboard.type('zzz');
    await s.page.locator('.tab .dirty').waitFor();
    await s.page.getByRole('button', { name: /workbench\.config\.json.*閉じる/ }).first().click();
    await dialog().waitFor();
    expect(await dialog().locator('h2').innerText()).toContain('workbench.config.json');
    await dialog().getByRole('button', { name: '保存せずに閉じる' }).click();
    await dialog().waitFor({ state: 'detached' });
    expect(await s.page.locator('.tab .dirty').count()).toBe(0);
  }, 90_000);

  it('変更なしタスクで「完了にする」が最上位で、押すと完了状態になる', async () => {
    const tasks = (await api('GET', '/api/tasks')) as Array<{ id: string; workspaceId?: string }>;
    const a = tasks.find((t) => t.workspaceId === s.wsId)!;
    await s.page.goto(`${s.server.url}tasks/${a.id}?token=${TOKEN}`);
    await s.page.locator('.band.no-changes').waitFor();
    expect(await s.page.locator('.band').first().getAttribute('class')).toContain('no-changes');
    await s.page.locator('.band.no-changes').getByRole('button', { name: '完了にする' }).click();
    await dialog().waitFor();
    await dialog().getByRole('button', { name: '完了にする' }).click();
    await expect.poll(async () => (await api('GET', `/api/tasks/${a.id}`)).status, { timeout: 20_000 }).toBe('completed');
  }, 60_000);
});
