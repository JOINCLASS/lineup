// T4: タスクの作成（同時実行上限の判定を含む）と追加指示、種別の導入有無の判定。
// 上限判定・作業場作成・エージェント起動・保存はすべて同じリポジトリロック内で行い、並行作成でも上限を超えない。
import { randomUUID } from 'node:crypto';
import type { Task } from '../shared/task';
import { isValidModelName } from './agentKinds';
import { type AgentSession, type Agents } from './agents';
import type { AgentKind } from './config';
import { repoKey, withRepoLock } from './repoMutex';
import type { TaskConfig } from './taskConfig';
import type { TaskStore } from './taskStore';
import type { Workspaces } from './workspaces';

export class TaskError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

export interface CreateTaskInput {
  title: string;
  prompt: string;
  kind: string;
  agentKind: string;
  model: string;
  baseBranch: string;
  effort?: string;
  verifyCommand?: string;
}

export interface TaskManagerDeps {
  repo: string;
  workspaces: Workspaces;
  agents: Agents;
  store: TaskStore;
  kinds: () => AgentKind[];
  config: () => TaskConfig;
}

/** 作業場に紐づく最新のエージェントセッション */
function latestSession(agents: Agents, workspaceId: string): AgentSession | undefined {
  const l = agents.list(workspaceId);
  return l[l.length - 1];
}

export class TaskManager {
  constructor(private readonly d: TaskManagerDeps) {}

  /** 種別が導入済みか（未導入・不明は理由つきで返す） */
  installStatus(agentKind: string): { installed: boolean; reason?: string } {
    const k = this.d.kinds().find((x) => x.id === agentKind);
    if (!k) return { installed: false, reason: `不明なエージェント種別: ${agentKind}` };
    if (!k.installed) return { installed: false, reason: `${k.command} コマンドが見つかりません` };
    return { installed: true };
  }

  isInstalled(agentKind: string): boolean {
    return this.installStatus(agentKind).installed;
  }

  /** 上限に数えるタスク数: 完了・やめる・止まった（エージェント終了／不在）以外 */
  activeCount(): number {
    return this.d.store.list().filter((t) => {
      if (t.status !== 'active') return false;
      const s = latestSession(this.d.agents, t.workspaceId);
      return !!s && s.status !== 'exited';
    }).length;
  }

  async create(input: CreateTaskInput): Promise<Task> {
    const cfg = this.d.config();
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
    if (!title) throw new TaskError('題名が必要');
    if (!prompt) throw new TaskError('指示文が必要');
    if (!cfg.taskKinds.includes(input.kind)) throw new TaskError(`不明なタスク種類: ${input.kind}`);
    if (!isValidModelName(input.model)) throw new TaskError(`モデル名が不正: ${JSON.stringify(input.model)}（英数字と . _ : / @ + - のみ）`);
    if (typeof input.baseBranch !== 'string' || !input.baseBranch || input.baseBranch.startsWith('-')) throw new TaskError('元ブランチが不正');
    const listed = cfg.models.some((m) => m.agentKind === input.agentKind && m.model === input.model);
    if (!listed && !cfg.allowCustomModel) throw new TaskError(`一覧に無いモデルは指定できない: ${input.model}`);
    if (input.verifyCommand !== undefined && !cfg.verifyCommands.includes(input.verifyCommand))
      throw new TaskError('検証コマンドが承認済み設定に無い');
    const inst = this.installStatus(input.agentKind);
    if (!inst.installed) throw new TaskError(inst.reason!, 409);
    const kind = this.d.kinds().find((k) => k.id === input.agentKind)!;

    return withRepoLock(await repoKey(this.d.repo), async () => {
      const active = this.activeCount();
      if (active >= cfg.maxConcurrentTasks)
        throw new TaskError(`同時に動かせるタスクの上限（${cfg.maxConcurrentTasks}）に達しています（現在 ${active} 件）`, 409);
      const id = randomUUID();
      const ws = await this.d.workspaces.createNumberedUnlocked(`task/${id.slice(0, 8)}`, input.baseBranch);
      try {
        this.d.agents.start(kind, ws.id, ws.path, prompt, ws.branch, input.model);
      } catch (e) {
        await this.d.workspaces.removeUnlocked(ws.id).catch(() => undefined); // 起動失敗: 作った作業場を戻す
        throw new TaskError(`エージェントを起動できない: ${(e as Error).message}`, 500);
      }
      const now = new Date().toISOString();
      const task: Task = {
        id,
        title,
        prompt,
        kind: input.kind,
        agentKind: input.agentKind,
        model: input.model,
        ...(input.effort ? { effort: input.effort } : {}),
        baseBranch: input.baseBranch,
        workspaceId: ws.id,
        ...(input.verifyCommand ? { verifyCommand: input.verifyCommand } : {}),
        status: 'active',
        createdAt: now,
        updatedAt: now,
      };
      this.d.store.save(task);
      return task;
    });
  }

  /** 追加の指示を、既存の指示渡し（agents.input）で動作中のエージェントへ送る */
  async send(id: string, message: string): Promise<void> {
    const task = this.d.store.get(id);
    if (!task) throw new TaskError('タスクが見つからない', 404);
    if (task.status !== 'active') throw new TaskError('終了したタスクには送れない', 409);
    if (typeof message !== 'string' || !message.trim()) throw new TaskError('指示が空');
    const s = latestSession(this.d.agents, task.workspaceId);
    if (!s || s.status === 'exited') throw new TaskError('エージェントが止まっている', 409);
    this.d.agents.input(s.id, message + '\r');
    this.d.store.save({ ...task, updatedAt: new Date().toISOString() });
  }
}
