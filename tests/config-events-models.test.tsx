// T6: 設定変更の配信（FR-7）とモデル・Agent の選択（FR-12）
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { buildApp } from '../src/server/app';
import { watchConfig } from '../src/server/configWatch';
import { ConfigTrust } from '../src/server/configTrust';
import { createApi } from '../src/web/api';
import { AgentsView } from '../src/web/components/AgentsView';
import { ConfigTrustView } from '../src/web/components/ConfigTrustDialog';
import { agentChoices } from '../src/web/composeState';
import { ApprovalBanner } from '../src/web/components/ApprovalBanner';
import { trustChanges } from '../src/web/settingsState';
import { TYPES } from '../src/web/useEvents';
import { withDefaults } from './helpers';

const tmp = () => realpathSync(mkdtempSync(join(tmpdir(), 'wb-t6-')));
const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

describe('設定ファイル変更の配信', () => {
  test('設定ファイルを書き換えると config-changed が配られる', async () => {
    const repo = tmp();
    const emit = vi.fn();
    const stop = watchConfig(repo, emit, 20);
    cleanups.push(async () => stop());
    writeFileSync(join(repo, 'workbench.config.json'), '{"maxConcurrentTasks":2}');
    await vi.waitFor(() => expect(emit).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(emit.mock.calls[0][0].type).toBe('config-changed');
    writeFileSync(join(repo, 'workbench.config.json'), '{"maxConcurrentTasks":3}');
    await vi.waitFor(() => expect(emit).toHaveBeenCalledTimes(2), { timeout: 2000 });
  });

  test('画面側が config-changed を購読し、承認待ちの帯を出す', () => {
    expect(TYPES).toContain('config-changed');
    const html = renderToStaticMarkup(createElement(ApprovalBanner, { hasPrevious: true, onReview() {} }));
    expect(html).toContain('workbench.config.json');
    expect(html).toContain('が変わりました');
    expect(readFileSync('src/web/main.tsx', 'utf8')).toMatch(/config-changed[\s\S]*setPendingApproval/);
  });

});

describe('2回目の承認', () => {
  const content1 = JSON.stringify({ verifyCommands: ['npm test'], maxConcurrentTasks: 4 });
  const content2 = JSON.stringify({ verifyCommands: ['npm test', 'npm run lint'], maxConcurrentTasks: 4 });
  const base = { required: true, approved: false, hash: 'h2', agents: [], setupCommands: null };

  test('サーバーが前回承認した内容を返す', () => {
    const repo = tmp();
    const dir = tmp();
    writeFileSync(join(repo, 'workbench.config.json'), content1);
    const t = new ConfigTrust(repo, dir);
    expect(t.status().previousContent).toBeNull();
    expect(t.approve(t.status().hash!)).toBe(true);
    writeFileSync(join(repo, 'workbench.config.json'), content2);
    const s = t.status();
    expect(s.approved).toBe(false);
    expect(s.previousContent).toBe(content1);
  });

  test('ダイアログが変わった箇所だけを示す', () => {
    const changes = trustChanges({ ...base, content: content2, previousContent: content1 });
    const changed = changes.flatMap((g) => g.rows.filter((_, i) => g.changed?.[i]));
    expect(changed).toEqual(['npm run lint']);
    const html = renderToStaticMarkup(createElement(ConfigTrustView, { status: { ...base, content: content2, previousContent: content1 }, onApprove() {}, onReject() {} }));
    expect(html).toContain('前回の承認から変わった箇所');
    expect(html).toContain('data-changed="true"');
    // 初回は印を付けない
    const first = renderToStaticMarkup(createElement(ConfigTrustView, { status: { ...base, content: content2 }, onApprove() {}, onReject() {} }));
    expect(first).not.toContain('前回の承認から変わった箇所');
    expect(first).not.toContain('data-changed');
  });
});

describe('モデルと Agent の選択', () => {
  const det = (id: string, status: 'available' | 'unknown' | 'login-required' | 'not-installed') => ({
    id, label: id, command: id, path: status === 'not-installed' ? null : `/bin/${id}`, version: null, status, statusLabel: status, installCommand: null,
  });
  const options = {
    models: [{ agentKind: 'gemini', model: 'gemini-2.5-pro', label: 'gemini-2.5-pro' }],
    taskKinds: [], verifyCommands: [], allowCustomModel: false, maxConcurrentTasks: 4,
    kinds: [{ id: 'gemini', label: 'Gemini', installed: true }],
  };

  test('Ollama が消えるとき理由が表示される', () => {
    const html = renderToStaticMarkup(createElement(AgentsView, {
      agents: [det('ollama', 'available') as never],
      models: [],
      hiddenModels: [{ agentKind: 'ollama', reason: 'Ollama が見つからないか起動していないため' }],
      onRescan() {}, onCopy() {}, onRun() {},
    }));
    expect(html).toContain('モデル一覧に出していません');
    expect(html).toContain('Ollama が見つからないか起動していないため');
  });

  test('Gemini のログイン判定が不明でも選べる。未導入・要ログインは選べない', () => {
    const pick = (status: Parameters<typeof det>[1]) => agentChoices({ options, detections: [det('gemini', status) as never], stats: [], recommended: null });
    expect(pick('unknown').usable.map((c) => c.model)).toContain('gemini-2.5-pro');
    expect(pick('available').usable.length).toBeGreaterThan(0);
    expect(pick('login-required').usable).toHaveLength(0);
    expect(pick('not-installed').usable).toHaveLength(0);
  });

  test('設定画面にモデル追加の欄があり、押すと onAddModel が呼ばれる', () => {
    const html = renderToStaticMarkup(createElement(AgentsView, {
      agents: [det('claude', 'available') as never], models: [], onAddModel: async () => {}, onRescan() {}, onCopy() {}, onRun() {},
    }));
    expect(html).toContain('モデルを追加');
    expect(html).toContain('data-add-model="claude"');
  });

  test('API: モデルを追加すると task-options に出る。不正な名前は拒否', async () => {
    const base = tmp();
    const repo = join(base, 'repo');
    mkdirSync(repo);
    const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
    git('init', '-b', 'main');
    git('config', 'user.email', 't@example.com');
    git('config', 'user.name', 't');
    writeFileSync(join(repo, 'README.md'), 'hi\n');
    git('add', '.');
    git('commit', '-m', 'init');
    const app = withDefaults(await buildApp({ repo, token: 'tok', userConfigDir: join(base, 'user') }));
    cleanups.push(() => app.close());
    const auth = { authorization: 'Bearer tok' };
    const add = (payload: unknown) => app.inject({ method: 'POST', url: '/api/models', headers: auth, payload: payload as never });
    expect((await add({ agentKind: 'claude', model: 'my-model-1' })).statusCode).toBe(200);
    expect((await add({ agentKind: 'claude', model: '--bad' })).statusCode).toBe(400);
    expect((await add({ agentKind: 'nope', model: 'x' })).statusCode).toBe(400);
    const o = (await app.inject({ method: 'GET', url: '/api/task-options', headers: auth })).json();
    expect(o.models.filter((m: { model: string }) => m.model === 'my-model-1')).toHaveLength(1);
    expect(o.models.some((m: { model: string }) => m.model === 'sonnet')).toBe(true); // 既定一覧も残る
  });

  test('web の api.addModel が POST /api/models を呼ぶ', async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit) => new Response('{}', { status: 200 }));
    await createApi(f as unknown as typeof fetch).addModel('claude', 'm1');
    expect(f.mock.calls[0][0]).toContain('/api/models');
    expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ agentKind: 'claude', model: 'm1' });
  });
});
