// 開発用: タスクが 1 件も無いとき、メイン Workspace に紐づくサンプルタスクを保存する（画面確認・撮影用）。
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import type { Task } from '../shared/task';
import { TaskStore } from './taskStore';
import { workspaceId } from './workspaces';

export function seedDevTask(repo: string): boolean {
  const top = realpathSync(execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: repo, encoding: 'utf8' }).trim());
  const store = new TaskStore(top);
  if (store.list().length > 0) return false;
  const branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: top, encoding: 'utf8' }).trim();
  const now = new Date().toISOString();
  const task: Task = {
    id: 'dev-seed-task',
    title: 'ログイン画面の不具合を直す',
    prompt: 'ログイン画面で空のパスワードが通ってしまう不具合を直してください',
    kind: '不具合修正',
    agentKind: 'claude',
    model: 'sonnet',
    baseBranch: branch,
    workspaceId: workspaceId(top),
    verifyCommand: 'npm test',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  store.save(task);
  return true;
}
