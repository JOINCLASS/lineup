// README 用のスクリーンショットを docs/screenshots に撮り直す。実行: npx tsx scripts/screenshots.ts（実 Chrome が必要）
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { startServer } from '../src/server/start';

const TOKEN = 'screenshot-token-0123456789';
const out = resolve('docs/screenshots');
const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'lineup-shot-')));
const repo = join(tmp, 'repo');
mkdirSync(repo);
mkdirSync(out, { recursive: true });
process.env.WORKBENCH_CONFIG_DIR = join(tmp, 'userconfig');
const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
git('init', '-q', '-b', 'main');
git('config', 'user.email', 'shot@example.com');
git('config', 'user.name', 'shot');
writeFileSync(join(repo, 'README.md'), '# demo\n');
writeFileSync(
  join(repo, 'workbench.config.json'),
  JSON.stringify({ agents: [{ id: 'demo-agent', label: 'Demo Agent', command: 'sh', args: ['-c', 'printf "ready> "; read l'], idlePattern: 'ready> $' }] }),
);
git('add', '-A');
git('commit', '-q', '-m', 'init');
execFileSync(process.execPath, [resolve('node_modules/vite/bin/vite.js'), 'build', '--outDir', join(tmp, 'web'), '--emptyOutDir'], { stdio: 'ignore' });
const server = await startServer({ repo, port: 0, token: TOKEN, webRoot: join(tmp, 'web') });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto(`${server.url}?token=${TOKEN}`);
  await page.getByRole('link', { name: /New task/ }).waitFor();
  const headers = { authorization: `Bearer ${TOKEN}`, 'x-workbench': '1', 'content-type': 'application/json' };
  const st = (await (await fetch(`${server.url}api/config-trust`, { headers })).json()) as { required: boolean; approved: boolean; hash: string | null };
  if (st.required && !st.approved) await fetch(`${server.url}api/config-trust`, { method: 'POST', headers, body: JSON.stringify({ hash: st.hash }) });
  const res = await fetch(`${server.url}api/tasks`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ title: 'Fix empty password check', prompt: 'Reject empty passwords on the login form', kind: '不具合修正', agentKind: 'demo-agent', model: '', baseBranch: 'main' }),
  });
  const task = (await res.json()) as { id: string };
  await page.goto(server.url);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(out, 'home.png') });
  await page.goto(`${server.url}tasks/${task.id}`);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: join(out, 'task.png') });
} finally {
  await browser.close();
  await server.close();
  rmSync(tmp, { recursive: true, force: true });
}
