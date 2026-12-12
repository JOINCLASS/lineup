// タスクの永続化。承認記録（configTrust）と同じユーザー設定フォルダに、リポジトリの実パスごとに保存する（リポジトリ内・.git 内には置かない）。
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Task } from '../shared/task';
import { defaultUserConfigDir } from './configTrust';

const FILE = 'tasks.json';

export class TaskStore {
  private readonly key: string;

  constructor(
    repo: string,
    private readonly dir: string = defaultUserConfigDir(),
  ) {
    let real = repo;
    try {
      real = realpathSync(repo);
    } catch {
      /* 実在しなければそのまま */
    }
    this.key = createHash('sha256').update(real).digest('hex').slice(0, 16);
  }

  private all(): Record<string, Task[]> {
    try {
      const j = JSON.parse(readFileSync(join(this.dir, FILE), 'utf8'));
      return j && typeof j === 'object' && !Array.isArray(j) ? j : {};
    } catch {
      return {};
    }
  }

  list(): Task[] {
    const v = this.all()[this.key];
    return Array.isArray(v) ? v : [];
  }

  get(id: string): Task | undefined {
    return this.list().find((t) => t.id === id);
  }

  /** id が同じ Task があれば置き換え、無ければ追加する */
  save(task: Task): void {
    const all = this.all();
    const rest = this.list().filter((t) => t.id !== task.id);
    all[this.key] = [...rest, task];
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const tmp = join(this.dir, `${FILE}.tmp`);
    writeFileSync(tmp, JSON.stringify(all, null, 2), { mode: 0o600 });
    renameSync(tmp, join(this.dir, FILE));
  }
}
