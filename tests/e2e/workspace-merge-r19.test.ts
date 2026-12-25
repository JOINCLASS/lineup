// 第5版W3b FR-2 (E2・E6): Workspace の Merge の既定・断り時の知らせ・Unmerged path
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { browser, setup } from './workspaceFixture';

const TOKEN = 'e2e-ws-merge-r19-token-0123456789';

describe.skipIf(!browser)('e2e: Workspace の Merge r19', () => {
  const s = setup(TOKEN, 'ws-merge-r19');
  const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });

  it('Unmerged path が漏れる経路（トーストの詳細）も git-output-humanize を通る', async () => {
    const { summarizeError } = await import('../../src/web/toastState');
    const raw = 'Merge failed\n* Unmerged path a.txt';
    const err = Object.assign(new Error('Merge できませんでした'), { detail: raw });
    expect(summarizeError(err).detail).not.toContain('Unmerged path');
    expect(summarizeError(new Error(raw)).detail ?? '').not.toContain('Unmerged path');
  });

  it('Merge 方式の既定がマージコミットで、main が進んだ断りに「Base を取り込んで直す」が出て、Unmerged path は出ない', async () => {
    const repo = join(s.tmp, 'repo');
    writeFileSync(join(s.wsPath, 'README.md'), 'task\n');
    writeFileSync(join(repo, 'README.md'), 'main\n');
    git(repo, 'commit', '-am', 'main advances');
    const page = s.page;
    await page.goto(s.server.url + 'workspaces/' + encodeURIComponent(s.wsId) + '?token=' + TOKEN);
    const btn = page.locator('.merge-btn');
    await btn.waitFor();
    await expect.poll(async () => btn.isDisabled(), { timeout: 10_000 }).toBe(false);
    await btn.click();
    const dialog = page.getByRole('alertdialog');
    await dialog.waitFor();
    expect(await dialog.getByRole('radio', { name: 'マージコミット' }).getAttribute('aria-checked')).toBe('true');
    expect(await dialog.getByRole('radio', { name: '早送り' }).getAttribute('aria-checked')).toBe('false');
    await dialog.getByRole('button', { name: /Merge する/ }).click();
    await page.getByText('Base を取り込んで直す').first().waitFor();
    const body = await page.locator('body').innerText();
    expect(body).not.toContain('Unmerged path');
    expect(body).not.toMatch(/^\*\s/m);
    expect(readFileSync(join(repo, 'README.md'), 'utf8')).toBe('main\n');
  }, 120_000);
});
