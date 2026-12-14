import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { Composer } from '../src/web/components/Composer';
import { TaskLimitView } from '../src/web/components/SettingsScreen';
import { agentChoices, composeKey, inferKind, startTask, titleFromPrompt, type Draft } from '../src/web/composeState';
import { saveMaxConcurrent, type TaskOptions } from '../src/web/taskNewState';
import { createApi } from '../src/web/api';
import { parseRoute } from '../src/web/route';

const options = (o: Partial<TaskOptions> = {}): TaskOptions => ({
  models: [
    { agentKind: 'claude', model: 'sonnet', label: 'Sonnet' },
    { agentKind: 'claude', model: 'opus', label: 'Opus' },
    { agentKind: 'codex', model: 'gpt-5-codex', label: 'GPT-5 Codex' },
  ],
  taskKinds: ['不具合修正', 'テスト追加', 'リファクタ', '調査', 'ドキュメント', '機能追加'],
  verifyCommands: ['npm test'],
  allowCustomModel: false,
  maxConcurrentTasks: 4,
  kinds: [
    { id: 'claude', label: 'Claude Code', installed: true },
    { id: 'codex', label: 'Codex CLI', installed: true },
  ],
  ...o,
});
const det = (id: string, label: string, status: string, statusLabel: string) => ({ id, label, command: id, path: null, version: null, status, statusLabel, installCommand: null }) as never;
const detections = [det('claude', 'Claude Code', 'available', '使える'), det('codex', 'Codex CLI', 'login-required', 'ログインが必要')];

describe('題名の自動生成', () => {
  test('指示の最初の文（。 . 改行まで）から作る', () => {
    expect(titleFromPrompt('CSV 出力が落ちるのを直して。再現するテストも足す')).toBe('CSV 出力が落ちるのを直して');
    expect(titleFromPrompt('  fix the bug. then test\nmore')).toBe('fix the bug');
    expect(titleFromPrompt('一行目\n二行目。')).toBe('一行目');
  });
  test('40 文字を超えたら切って「…」を付ける', () => {
    expect(titleFromPrompt('あ'.repeat(60))).toBe('あ'.repeat(40) + '…');
    expect(titleFromPrompt('あ'.repeat(40))).toBe('あ'.repeat(40));
  });
  test('空の指示は空の題名', () => expect(titleFromPrompt('  \n ')).toBe(''));
});

describe('種類の推定', () => {
  test('単純なキーワード規則で返る', () => {
    expect(inferKind('CSV 出力が落ちるのを直して')).toBe('不具合修正');
    expect(inferKind('検索 API の単体テストを追加')).toBe('テスト追加');
    expect(inferKind('再試行処理を1か所にまとめる')).toBe('リファクタ');
    expect(inferKind('署名検証が失敗する原因を調べて')).toBe('調査');
    expect(inferKind('README の手順を更新')).toBe('ドキュメント');
    expect(inferKind('CSV に列を追加して')).toBe('機能追加');
  });
  test('「テストも足す」だけのときは不具合修正を優先し、当たらなければ null', () => {
    expect(inferKind('落ちるのを直して。再現するテストも足す')).toBe('不具合修正');
    expect(inferKind('こんにちは')).toBeNull();
  });
});

describe('キー操作（入力欄）', () => {
  const k = (key: string, o: Partial<{ metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }> = {}) => ({ key, metaKey: false, ctrlKey: false, shiftKey: false, ...o });
  test('⌘↵ は開始、⌘⇧↵ は開始してタスク画面へ', () => {
    expect(composeKey(k('Enter', { metaKey: true }))).toBe('start');
    expect(composeKey(k('Enter', { ctrlKey: true }))).toBe('start');
    expect(composeKey(k('Enter', { metaKey: true, shiftKey: true }))).toBe('startOpen');
    expect(composeKey(k('Enter'))).toBeNull();
  });
});

describe('開始', () => {
  const draft: Draft = { prompt: '落ちるのを直して。テストも足す', kind: '不具合修正', agentKind: 'claude', model: 'sonnet', baseBranch: 'main', verifyCommand: 'npm test' };
  const fake = (calls: string[]) => createApi((async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method} ${url} ${init?.body}`);
    return new Response(JSON.stringify({ id: 'abc/1' }), { status: 201 });
  }) as never);
  test('⌘↵ は画面を移さず、題名は最初の文になる', async () => {
    const calls: string[] = [];
    const r = await startTask(fake(calls), draft, false);
    expect(r).toEqual({ ok: true, id: 'abc/1', href: '/tasks/abc%2F1', navigate: false });
    expect(calls[0]).toContain('POST /api/tasks');
    expect(calls[0]).toContain('"title":"落ちるのを直して"');
    expect(calls[0]).toContain('"prompt":"落ちるのを直して。テストも足す"');
    expect(calls[0]).toContain('"verifyCommand":"npm test"');
  });
  test('⌘⇧↵ は /tasks/:id へ移る', async () => {
    const r = await startTask(fake([]), draft, true);
    expect(r).toMatchObject({ ok: true, navigate: true, href: '/tasks/abc%2F1' });
  });
  test('失敗は理由を返す（上限など）', async () => {
    const api = createApi((async () => new Response(JSON.stringify({ error: '同時に動かせるタスクの上限（4）に達しています' }), { status: 409 })) as never);
    const r = await startTask(api, draft, false);
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toContain('上限');
  });
  test('指示が空なら API を呼ばない', async () => {
    const calls: string[] = [];
    const r = await startTask(fake(calls), { ...draft, prompt: ' ' }, false);
    expect(r.ok).toBe(false);
    expect(calls).toEqual([]);
  });
});

describe('Agent · モデルの一覧', () => {
  const stats = [{ kind: '不具合修正', agentKind: 'claude', model: 'sonnet', count: 9, passRate: 0.89, avgCost: { amount: 0.31, currency: 'USD' } }] as never;
  test('使える Agent のモデルが実績つきで並び、推奨に印が付く', () => {
    const c = agentChoices({ options: options(), detections, stats, recommended: { agentKind: 'claude', model: 'sonnet' } });
    expect(c.usable.map((x) => `${x.agentKind}/${x.model}`)).toEqual(['claude/sonnet', 'claude/opus', 'claude/']);
    expect(c.usable[0]).toMatchObject({ label: 'Claude Code', count: 9, recommended: true });
    expect(c.usable[1].recommended).toBe(false);
  });
  test('使えない Agent は「設定が要る」の群に入り Agents への行き先を持つ', () => {
    const c = agentChoices({ options: options(), detections, stats: [], recommended: null });
    expect(c.unusable).toEqual([expect.objectContaining({ id: 'codex', label: 'Codex CLI', reason: 'ログインが必要', href: '/settings/agents#codex' })]);
  });
  test('Composer は「設定が要る」群に「設定」リンクを出し、選べない行にする', () => {
    const c = agentChoices({ options: options(), detections, stats: [], recommended: null });
    const h = renderToStaticMarkup(createElement(Composer, {
      draft: { prompt: '', kind: '', agentKind: 'claude', model: 'sonnet', baseBranch: 'main', verifyCommand: 'npm test' },
      kindInferred: true, choices: c, kinds: options().taskKinds, branches: ['main'], verifyCommands: ['npm test'], busy: false, running: 1, limit: 4,
      openMenu: 'agent', onChange: () => {}, onMenu: () => {}, onStart: () => {},
    }));
    expect(h).toContain('設定が要る');
    expect(h).toContain('href="/settings/agents#codex"');
    expect(h).toMatch(/class="combo off"[^>]*aria-disabled="true"/);
    expect(h).toContain('opt kind inferred');
  });
});

describe('/tasks/new の転送', () => {
  test('開くと / へ移り入力欄にフォーカスする指定になる', () => {
    expect(parseRoute('/tasks/new', '')).toEqual({ page: 'dashboard', focusCompose: true });
    expect(parseRoute('/', '')).toEqual({ page: 'dashboard' });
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

describe('浮かせた入力欄', () => {
  test('初期の指示（複製して書き直す）が入力欄に入る', async () => {
    const { QuickComposeView } = await import('../src/web/components/QuickCompose');
    const c = agentChoices({ options: options(), detections, stats: [], recommended: null });
    const h = renderToStaticMarkup(createElement(QuickComposeView, {
      composerProps: {
        draft: { prompt: '元の指示です', kind: '', agentKind: 'claude', model: 'sonnet', baseBranch: 'main', verifyCommand: 'npm test' },
        kindInferred: true, choices: c, kinds: options().taskKinds, branches: ['main'], verifyCommands: ['npm test'], busy: false, running: 0, limit: 4,
        openMenu: null, onChange: () => {}, onMenu: () => {}, onStart: () => {},
      },
      onClose: () => {},
    }));
    expect(h).toContain('元の指示です');
    expect(h).toContain('quick-compose');
  });
  test('「指示を複製して書き直す」はホームへ移らず入力欄を開く', () => {
    const src = readFileSync('src/web/components/TaskView.tsx', 'utf8');
    expect(src).not.toMatch(/onLeave\('\/'\)/);
    expect(src).toMatch(/onCompose\(duplicateDraft\(task\)\)/);
  });
});
