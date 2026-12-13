import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { TaskNewView } from '../src/web/components/TaskNew';
import { TaskLimitView } from '../src/web/components/SettingsDialog';
import { applyRecommendation, emptyForm, modelsFor, submitTask, saveMaxConcurrent, type TaskOptions } from '../src/web/taskNewState';
import { createApi } from '../src/web/api';

const options = (o: Partial<TaskOptions> = {}): TaskOptions => ({
  models: [
    { agentKind: 'claude', model: 'sonnet', label: 'Sonnet', description: '汎用' },
    { agentKind: 'claude', model: 'opus', label: 'Opus' },
    { agentKind: 'codex', model: 'gpt-5', label: 'GPT-5' },
  ],
  taskKinds: ['不具合修正', '機能追加'],
  verifyCommands: ['npm test'],
  allowCustomModel: false,
  maxConcurrentTasks: 4,
  kinds: [
    { id: 'claude', label: 'Claude', installed: true },
    { id: 'codex', label: 'Codex', installed: false, reason: 'codex コマンドが見つかりません' },
  ],
  ...o,
});
const view = (o: TaskOptions, form = emptyForm(o, 'main'), error = '', extra: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(TaskNewView, { ...extra, options: o, branches: ['main', 'dev'], form, error, busy: false, onChange: () => {}, onSubmit: () => {}, onCancel: () => {} }));

describe('タスク作成画面', () => {
  test('必須項目と、設定のモデル一覧が種別ごとに表示される', () => {
    const h = view(options());
    for (const t of ['題名', '指示文', '種類', 'Agent', 'モデル', 'Base branch', '検証コマンド', '作成', 'キャンセル']) expect(h).toContain(t);
    expect(h).toContain('Sonnet');
    expect(h).toContain('Opus');
    expect(h).not.toContain('GPT-5'); // 既定は claude のモデルのみ
    expect(modelsFor(options(), 'codex').map((m) => m.model)).toEqual(['gpt-5', '']);
    expect(h).toContain('npm test');
  });
  test('設定の models が空なら claude に opus・sonnet・haiku と CLI の既定モデルが出る', () => {
    const o = options({ models: [] });
    expect(modelsFor(o, 'claude').map((m) => m.model)).toEqual(['opus', 'sonnet', 'haiku', '']);
    expect(view(o)).toContain('CLI の既定モデル');
  });
  test('設定の models があれば既定一覧は使わない', () => {
    const ms = modelsFor(options(), 'claude').map((m) => m.model);
    expect(ms).not.toContain('haiku');
  });
  test('ollama には CLI の既定モデルが出ない', () => {
    expect(modelsFor(options({ models: [] }), 'ollama')).toEqual([]);
    expect(modelsFor(options({ models: [{ agentKind: 'ollama', model: 'llama3', label: 'L' }] }), 'ollama').map((m) => m.model)).toEqual(['llama3']);
  });
  test('未導入の種別は選択不可で理由が表示される', () => {
    const h = view(options());
    expect(h).toMatch(/<input(?=[^>]*type="radio")(?=[^>]*name="agentKind")(?=[^>]*value="codex")(?=[^>]*disabled)[^>]*>/);
    expect(h).toContain('codex コマンドが見つかりません');
  });
  test('New task で model 空（CLI の既定モデル）を選べる', () => {
    const o = options({ models: [] });
    const h = view(o, { ...emptyForm(o, 'main'), model: '' });
    expect(h).toMatch(/<input(?=[^>]*type="radio")(?=[^>]*name="model")(?=[^>]*value="")(?=[^>]*checked)[^>]*>/);
    expect(h).toContain('CLI の既定モデル');
  });
  test('承認待ち中は設定由来の Agent が選べず理由が出る', () => {
    const o = options({ kinds: [{ id: 'claude', label: 'Claude', installed: true }, { id: 'mine', label: 'Mine', installed: true }] });
    const h = view(o, emptyForm(o, 'main'), '', { pendingAgents: ['mine'] });
    expect(h).toContain('class="banner approval"');
    expect(h).toMatch(/<input(?=[^>]*name="agentKind")(?=[^>]*value="mine")(?=[^>]*disabled)[^>]*>/);
    expect(h).toContain('設定の承認待ち');
  });
  test('ollama はモデル未指定で選べない', () => {
    const o = options({ models: [], kinds: [{ id: 'ollama', label: 'Ollama', installed: true }] });
    const h = view(o);
    expect(h).toMatch(/<button[^>]*type="submit"[^>]*disabled/);
    expect(h).toContain('モデルの指定が必要');
  });
  test('allowCustomModel が false ならモデル名の直接入力ができない', () => {
    expect(view(options())).not.toContain('name="customModel"');
    expect(view(options({ allowCustomModel: true }))).toContain('name="customModel"');
  });
  test('作成成功で /tasks/:id へ遷移する', async () => {
    const calls: string[] = [];
    const api = createApi((async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method} ${url} ${init?.body}`);
      return new Response(JSON.stringify({ id: 'abc/1' }), { status: 201 });
    }) as never);
    const o = options();
    const form = { ...emptyForm(o, 'main'), title: 't', prompt: 'p' };
    const r = await submitTask(api, form);
    expect(r).toEqual({ ok: true, href: '/tasks/abc%2F1' });
    expect(calls[0]).toContain('POST /api/tasks');
    expect(calls[0]).toContain('"model":"sonnet"');
  });
  test('上限超過の拒否理由が画面に出る', async () => {
    const api = createApi((async () => new Response(JSON.stringify({ error: '同時に動かせるタスクの上限（4）に達しています' }), { status: 409 })) as never);
    const o = options();
    const r = await submitTask(api, { ...emptyForm(o, 'main'), title: 't', prompt: 'p' });
    expect(r.ok).toBe(false);
    const msg = (r as { error: string }).error;
    expect(msg).toContain('上限');
    expect(view(o, emptyForm(o, 'main'), msg)).toContain('同時に動かせるタスクの上限');
  });
});

describe('作成画面の推奨', () => {
  const rec = { recommendation: { agentKind: 'claude', model: 'opus', count: 5, completionRate: 1, passRate: 0.9, avgCost: { amount: 0.25, currency: 'USD' }, avgTokens: null, avgDurationMs: null }, reason: null };
  const none = { recommendation: null, reason: '件数不足（各組み合わせ 3 件未満）' };
  const withRec = (o: TaskOptions, r: typeof rec | typeof none) =>
    renderToStaticMarkup(createElement(TaskNewView, { options: o, branches: ['main'], form: applyRecommendation(o, emptyForm(o, 'main'), r), recommend: r, error: '', busy: false, onChange: () => {}, onSubmit: () => {}, onCancel: () => {} }));
  test('種類を選ぶと推奨の種別・モデルが初期選択され根拠が1行出る', () => {
    const o = options();
    const f = applyRecommendation(o, emptyForm(o, 'main'), rec);
    expect(f.agentKind).toBe('claude');
    expect(f.model).toBe('opus');
    const h = withRec(o, rec);
    expect(h).toContain('推奨: claude / Opus');
    expect(h).toContain('5 件');
    expect(h).toContain('合格率 90%');
    expect(h).toContain('平均費用 0.25 USD');
  });
  test('推奨が無いとき理由が出て初期選択は変わらない', () => {
    const o = options();
    const base = emptyForm(o, 'main');
    expect(applyRecommendation(o, base, none)).toEqual(base);
    expect(withRec(o, none)).toContain('推奨なし: 件数不足');
  });
  test('推奨の種別が未導入・一覧外なら選択を変えない', () => {
    const o = options();
    const base = emptyForm(o, 'main');
    const r = { ...rec, recommendation: { ...rec.recommendation, agentKind: 'codex', model: 'gpt-5' } };
    expect(applyRecommendation(o, base, r)).toEqual(base);
  });
  test('利用者が推奨後に変更できる', () => {
    expect(withRec(options(), rec)).toContain('name="model"');
  });
});

describe('設定画面の同時実行上限', () => {
  test('現在値が表示される', () => {
    const h = renderToStaticMarkup(createElement(TaskLimitView, { value: 4, error: '', onChange: () => {} }));
    expect(h).toContain('同時実行上限');
    expect(h).toContain('value="4"');
  });
  test('上限を変更できる', async () => {
    const calls: string[] = [];
    const api = createApi((async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method} ${url} ${init?.body}`);
      return new Response(JSON.stringify({ maxConcurrentTasks: 2 }));
    }) as never);
    expect(await saveMaxConcurrent(api, 2)).toBe(2);
    expect(calls[0]).toBe('PUT /api/task-options {"maxConcurrentTasks":2}');
  });
});
