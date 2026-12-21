// 第5版S2 S6: 確認ダイアログの文言（N119・N120）、停止確認の Esc 後のフォーカス（N121）、Workspace 読み込み中（N130・N76・N46・N88）
// 再現手順の出どころ（docs/design/review-r8.md）と、直す前に落ちる点:
//  - N119: Workspace で workbench.config.json を編集し（保存しない）タブの × → 見出し「確認」・ボタン「OK」だった（見出しにファイル名なし）
//  - N120: 塊の「取り消す」→ 見出し「塊を取り消しますか？」だった
//  - N121: /tasks/<id> の「…」→「Agent を停止」→ Esc → document.activeElement が <body> だった（その他ボタンへ戻らない）
//  - N76・N46・N88: 移った直後（120〜300ms 相当の遅延）に木が骨組みなしの空・Merge が押せる偽の空。
//    今回は木・変更一覧それぞれを page.route で 1.5 秒遅らせ、木側にも骨組みが出ること、片方だけ返った時点でも Merge が disabled のままを確かめる
//    （直す前は loading が変更一覧だけに依存し、木が遅いと骨組みが無く Merge が有効になった）
// r14（docs/eval/review-r14.md）の上位 10 件のうち S6 の対象は無い（読み込み中の骨組みは「今回は確かめていない」の行のみ）
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Route } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { browser, setup } from './workspaceFixture';

const TOKEN = 'e2e-confirm-loading-token-0123456789';

describe.skipIf(!browser)('e2e: 確認ダイアログと読み込み中', () => {
  const s = setup(TOKEN, 'confirm-loading');
  const wsUrl = () => `${s.server.url}workspaces/${encodeURIComponent(s.wsId)}?token=${TOKEN}`;
  const dialog = () => s.page.locator('[role="alertdialog"]');

  it('未保存タブを閉じる確認は、見出しにファイル名があり「保存せずに閉じる」「キャンセル」', async () => {
    await s.page.goto(wsUrl());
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
    expect(await dialog().getByRole('button', { name: '保存せずに閉じる' }).count()).toBe(1);
    expect(await dialog().getByRole('button', { name: /^キャンセル/ }).count()).toBe(1);
    expect(await dialog().getByRole('button', { name: 'OK' }).count()).toBe(0);
    await s.page.keyboard.press('Escape');
    await dialog().waitFor({ state: 'detached' });
  }, 90_000);

  it('塊の取り消し確認の見出しは「この変更を取り消しますか」', async () => {
    writeFileSync(join(s.wsPath, 'README.md'), 'hi\nchanged\n');
    await s.page.goto(wsUrl());
    const revert = s.page.getByRole('button', { name: '取り消す' }).first();
    await revert.waitFor();
    await revert.click();
    await dialog().waitFor();
    expect((await dialog().locator('h2').innerText()).trim()).toBe('この変更を取り消しますか');
    await s.page.keyboard.press('Escape');
    await dialog().waitFor({ state: 'detached' });
  }, 60_000);

  it('停止確認を Esc で閉じると、フォーカスは押したボタンへ戻る', async () => {
    const res = await fetch(`${s.server.url}api/tasks`, { headers: { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1' } });
    const id = ((await res.json()) as Array<{ id: string }>)[0].id;
    await s.page.goto(`${s.server.url}tasks/${id}?token=${TOKEN}`);
    const more = s.page.getByRole('button', { name: 'その他' });
    await more.waitFor();
    await more.click();
    await s.page.getByRole('menuitem', { name: 'Agent を停止' }).click();
    await dialog().waitFor();
    await s.page.keyboard.press('Escape');
    await dialog().waitFor({ state: 'detached' });
    await s.page.waitForTimeout(300);
    expect(await s.page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe('その他');
  }, 60_000);

  it('木か変更一覧のどちらかが遅い間は骨組みが出て Merge は disabled、両方返ると解除される', async () => {
    await s.page.goto(`${s.server.url}?token=${TOKEN}`);
    await s.page.locator('.sidebar').waitFor();
    const delayed = async (r: Route) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue().catch(() => undefined); };
    for (const pat of ['**/api/workspaces/*/tree*', '**/api/workspaces/*/changes*']) {
      await s.page.route(pat, delayed);
      await s.page.goto(`${s.server.url}workspaces/${encodeURIComponent(s.wsId)}`);
      await s.page.locator('.merge-btn').waitFor();
      expect(await s.page.locator('.skeleton').count()).toBeGreaterThan(0);
      // 木が遅いときは、木の側にも骨組みが出る（変更一覧だけの完了では「読み込み済み」にしない）
      if (pat.includes('tree')) expect(await s.page.locator('.file-tree .skeleton').count()).toBeGreaterThan(0);
      expect(await s.page.locator('.changes-col').innerText()).not.toContain('変更はありません');
      expect(await s.page.locator('.merge-btn').isDisabled()).toBe(true);
      await s.page.unroute(pat, delayed);
      await s.page.locator('.skeleton').first().waitFor({ state: 'detached', timeout: 10_000 });
    }
    await s.page.waitForFunction(() => { const b = document.querySelector('.merge-btn') as HTMLButtonElement | null; return !!b && !b.disabled; });
  }, 90_000);
});
