// T10: README・AGENTS.md がタスク中心で、旧ダッシュボード記述が無いこと
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const docs = { 'README.ja.md': readFileSync('README.ja.md', 'utf8'), 'AGENTS.md': readFileSync('AGENTS.md', 'utf8') };

describe('ドキュメント', () => {
  for (const [name, text] of Object.entries(docs)) {
    test(`${name} にタスク中心の手順がある`, () => {
      for (const w of ['タスク', '要対応', '検証', '完了', '/api/tasks', 'task_create']) expect(text).toContain(w);
    });
    test(`${name} に旧ダッシュボードの記述が無い`, () => {
      expect(text).not.toContain('ダッシュボード');
    });
  }
});
