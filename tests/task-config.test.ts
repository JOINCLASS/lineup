// T2: 設定ファイルの models / taskKinds / maxConcurrentTasks / verifyCommands / allowCustomModel
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { ConfigTrust } from '../src/server/configTrust';
import { DEFAULT_TASK_KINDS, defaultModels, loadTaskConfig } from '../src/server/taskConfig';

function repoWith(config?: unknown) {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'wb-taskcfg-')));
  if (config !== undefined) writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify(config));
  return repo;
}
const sample = {
  models: [{ agentKind: 'claude', model: 'opus', label: 'Opus', effort: 'high', description: '難しい設計' }],
  taskKinds: ['調査', '実装'],
  maxConcurrentTasks: 2,
  verifyCommands: ['npm test'],
  allowCustomModel: true,
};

describe('タスク設定', () => {
  test('設定が無いとき既定: 上限 4・種類は既定6種・独自モデル不可', () => {
    const c = loadTaskConfig(repoWith(), true);
    expect(c.maxConcurrentTasks).toBe(4);
    expect(c.taskKinds).toEqual(['不具合修正', '機能追加', 'リファクタ', 'テスト追加', '調査', 'ドキュメント']);
    expect(c.taskKinds).toEqual(DEFAULT_TASK_KINDS);
    expect(c.models).toEqual(defaultModels().models);
    expect(c.verifyCommands).toEqual([]);
    expect(c.allowCustomModel).toBe(false);
  });

  test('承認済みの設定が読み込まれる', () => {
    const c = loadTaskConfig(repoWith(sample), true);
    expect(c.models).toEqual([{ agentKind: 'claude', model: 'opus', label: 'Opus', effort: 'high', description: '難しい設計' }]);
    expect(c.taskKinds).toEqual(['調査', '実装']);
    expect(c.maxConcurrentTasks).toBe(2);
    expect(c.verifyCommands).toEqual(['npm test']);
    expect(c.allowCustomModel).toBe(true);
  });

  test('未承認の設定は反映されない', () => {
    const c = loadTaskConfig(repoWith(sample), false);
    expect(c.models).toEqual(defaultModels().models);
    expect(c.taskKinds).toEqual(DEFAULT_TASK_KINDS);
    expect(c.maxConcurrentTasks).toBe(4);
    expect(c.verifyCommands).toEqual([]);
    expect(c.allowCustomModel).toBe(false);
  });

  test('不正な型は既定にフォールバックし警告を出す', () => {
    const c = loadTaskConfig(
      repoWith({ models: 'x', taskKinds: [1, ''], maxConcurrentTasks: 0, verifyCommands: [3], allowCustomModel: 'yes' }),
      true,
    );
    expect(c.models).toEqual(defaultModels().models);
    expect(c.taskKinds).toEqual(DEFAULT_TASK_KINDS);
    expect(c.maxConcurrentTasks).toBe(4);
    expect(c.verifyCommands).toEqual([]);
    expect(c.allowCustomModel).toBe(false);
    expect(c.warnings.length).toBeGreaterThan(0);
  });

  test('price と stats を含む設定が検証を通る。既定は 3 / 0.8 / 0.8', () => {
    expect(loadTaskConfig(repoWith(), true).stats).toEqual({ minCount: 3, minCompletionRate: 0.8, minPassRate: 0.8 });
    const price = { input: 3, output: 15, currency: 'USD' };
    const c = loadTaskConfig(
      repoWith({ models: [{ agentKind: 'claude', model: 'opus', price }], stats: { minCount: 5, minPassRate: 0.9 } }),
      true,
    );
    expect(c.models[0].price).toEqual(price);
    expect(c.stats).toEqual({ minCount: 5, minCompletionRate: 0.8, minPassRate: 0.9 });
    expect(c.warnings).toEqual([]);
  });

  test('不正な price・stats は無視して警告', () => {
    const c = loadTaskConfig(
      repoWith({ models: [{ agentKind: 'claude', model: 'opus', price: { input: -1 } }], stats: { minCount: 0, minPassRate: 2 } }),
      true,
    );
    expect(c.models[0].price).toBeUndefined();
    expect(c.stats.minCount).toBe(3);
    expect(c.stats.minPassRate).toBe(0.8);
    expect(c.warnings.length).toBe(3);
  });

  test('シェル特殊文字を含むモデル名の項目は捨てる', () => {
    const c = loadTaskConfig(
      repoWith({ models: [{ agentKind: 'claude', model: 'a;rm -rf /' }, { agentKind: 'claude', model: 'ok-1.5' }] }),
      true,
    );
    expect(c.models.map((m) => m.model)).toEqual(['ok-1.5']);
  });

  test('新項目は承認の対象になる（承認前は未承認、承認後に承認済み）', () => {
    const repo = repoWith({ models: sample.models });
    const dir = join(repo, '..', `u-${Date.now()}`);
    mkdirSync(dir);
    const t = new ConfigTrust(repo, dir);
    const s = t.status();
    expect(s.required).toBe(true);
    expect(s.approved).toBe(false);
    expect(t.approve(s.hash!)).toBe(true);
    expect(t.status().approved).toBe(true);
  });
});

describe('モデル規則（画面と API 共通）', () => {
  test('ollama はモデル必須、それ以外・独自 Agent は空を許す', async () => {
    const { checkTaskModel } = await import('../src/shared/models');
    expect(checkTaskModel('claude', '')).toEqual({ ok: true });
    expect(checkTaskModel('mine', '')).toEqual({ ok: true });
    expect(checkTaskModel('mine', 'x1')).toEqual({ ok: true });
    expect(checkTaskModel('ollama', '').ok).toBe(false);
    expect(checkTaskModel('ollama', 'llama3')).toEqual({ ok: true });
    expect(checkTaskModel('claude', '--x; rm').ok).toBe(false);
  });
});

describe('既定 models（T5）', () => {
  test('設定ファイル無しで Gemini・Codex のモデルが既定に含まれる', () => {
    const c = loadTaskConfig(repoWith(), true);
    const has = (k: string, m: string) => c.models.some((x) => x.agentKind === k && x.model === m);
    expect(has('gemini', 'gemini-2.5-pro')).toBe(true);
    expect(has('gemini', 'gemini-2.5-flash')).toBe(true);
    expect(c.models.some((x) => x.agentKind === 'codex' && x.model.startsWith('gpt-5'))).toBe(true);
  });

  test('検出した Ollama モデルが既定に含まれる', () => {
    const c = loadTaskConfig(repoWith(), true, { ollama: ['llama3:8b', 'qwen2.5-coder'] });
    expect(c.models.filter((x) => x.agentKind === 'ollama').map((x) => x.model)).toEqual(['llama3:8b', 'qwen2.5-coder']);
    expect(c.hiddenModels ?? []).toEqual([]);
  });

  test('Ollama 未検出時は理由付きで非表示になる', () => {
    const c = loadTaskConfig(repoWith(), true, { ollama: null });
    expect(c.models.some((x) => x.agentKind === 'ollama')).toBe(false);
    expect(c.hiddenModels?.find((h) => h.agentKind === 'ollama')?.reason).toMatch(/Ollama/);
  });

  test('設定の models があればそれを使う', () => {
    const c = loadTaskConfig(repoWith(sample), true);
    expect(c.models.map((m) => m.model)).toEqual(['opus']);
  });
});

describe('r10-#10: 小さな残り（設定の単価・表記・行数・Esc・列）', () => {
  test('r10-#10: 設定の price があり推奨が無い種類は、入力単価が低いモデルが既定になる', async () => {
    const { agentChoices, pickAgent } = await import('../src/web/composeState');
    const price = (input: number) => ({ input, output: input * 5, currency: 'USD' });
    const c = loadTaskConfig(repoWith({ models: [
      { agentKind: 'claude', model: 'opus', label: 'Opus', price: price(15) },
      { agentKind: 'claude', model: 'haiku', label: 'Haiku', price: price(1) },
    ] }), true);
    const choices = agentChoices({
      options: { models: c.models, kinds: [{ id: 'claude', label: 'Claude Code', installed: true }], taskKinds: [], verifyCommands: [], allowCustomModel: false } as never,
      detections: [], stats: [], recommended: null,
    });
    expect(pickAgent(choices, null)?.model).toBe('haiku');
  });
  test('r10-#10: 「1 files」が出ない・新規ファイルは 2 行と数える', async () => {
    const { lineStats } = await import('../src/web/components/DiffViewer');
    expect(lineStats('', 'a\nb\n')).toEqual({ added: 2, deleted: 0 });
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('src/web/taskViewState.ts', 'utf8')).not.toMatch(/\} files/);
  });
  test('r10-#10: / の Esc と 1024 幅の検証の列', async () => {
    const { searchKeyAction } = await import('../src/web/taskListState');
    expect(searchKeyAction('Escape')).toBe('close');
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('src/web/styles.css', 'utf8')).not.toMatch(/\.row \.c-verify, \.list-head \.c-verify \{ display: none/);
  });
});
