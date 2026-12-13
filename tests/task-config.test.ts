// T2: 設定ファイルの models / taskKinds / maxConcurrentTasks / verifyCommands / allowCustomModel
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { ConfigTrust } from '../src/server/configTrust';
import { DEFAULT_TASK_KINDS, loadTaskConfig } from '../src/server/taskConfig';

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
    expect(c.models).toEqual([]);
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
    expect(c.models).toEqual([]);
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
    expect(c.models).toEqual([]);
    expect(c.taskKinds).toEqual(DEFAULT_TASK_KINDS);
    expect(c.maxConcurrentTasks).toBe(4);
    expect(c.verifyCommands).toEqual([]);
    expect(c.allowCustomModel).toBe(false);
    expect(c.warnings.length).toBeGreaterThan(0);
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
