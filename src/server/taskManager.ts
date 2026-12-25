// T4: タスクの作成（同時実行上限の判定を含む）と追加指示、種別の導入有無の判定。
// 上限判定・Workspace作成・エージェント起動・保存はすべて同じリポジトリロック内で行い、並行作成でも上限を超えない。
import { execFile } from 'node:child_process';
import { checkTaskModel, effectiveModels } from '../shared/models';
import { withDefaultPrice } from '../shared/defaultPricing';
import { createHash, randomUUID } from 'node:crypto';
import { atConcurrencyLimit, concurrencySnapshot, isTaskRunning, type ConcurrencyBreakdown } from '../shared/concurrency';
import { getInstallId } from './installId';
import { worktreeState } from './worktreeHash';
import { CONFLICT_RESOLUTION, deriveTaskState, isFailedTask, lastOutputLine, taskLeadTimeMs, taskWorkMs, verifyFreshness, verifyOf, verifyTail, type VerifyFreshness, type ModelPrice, type Task, type TaskMetrics, type VerifyResult } from '../shared/task';
import { bindUsageSession, computeTaskLimitHits, computeTaskUsage } from './tokenUsage';
import { type AgentSession, type Agents } from './agents';
import type { AgentKind } from './config';
import type { AgentStatus } from '../shared/agentStatus';
import { git } from './git';
import { conflictMarkerFiles } from './conflictMarkers';
import { changedEntries, diff as gitDiff, diffStat, mergeUnlocked } from './gitOps';
import { repoKey, withRepoLock } from './repoMutex';
import { resolveBilling, settleCost, type Billing, type TaskConfig } from './taskConfig';
import type { TaskStore } from './taskStore';
import { WorkspaceError, type Workspaces } from './workspaces';

export { CONFLICT_RESOLUTION };

const VERIFY_TAIL = 4000;
const VERIFY_TIMEOUT_MS = 10 * 60_000;

interface DiffStats {
  filesChanged: number | null;
  linesAdded: number | null;
  linesDeleted: number | null;
}

/** 題名に使えない制御文字（C0・DEL・C1・行/段落区切り）。改行も含む */
const CONTROL_CHARS = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029]');

export class TaskError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    /** 応答本文に足すフィールド（競合時の status・resolution など） */
    readonly extra?: Record<string, unknown>,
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
  /** 未承認の Agent 定義なら拒否の理由 */
  unapprovedAgent?: (id: string) => string | undefined;
  config: () => TaskConfig;
  /** Workspaceの PTY（エージェント・端末）を止めて終了を待つ。未指定ならエージェントだけを止める */
  killWorkspace?: (workspaceId: string) => Promise<void>;
  /** Claude Code の jsonl を探すホーム（テスト用。未指定は実ホーム） */
  homeDir?: string;
  /** installId を置く設定フォルダ（テスト用。未指定は既定の設定フォルダ） */
  installIdDir?: string;
  /** git config 読み取り時の追加環境変数（テスト用） */
  gitEnv?: Record<string, string>;
}

function gitConfigValue(cwd: string, key: string, env?: Record<string, string>): Promise<string> {
  return new Promise((resolve) => {
    execFile('git', ['config', '--get', key], { cwd, env: { ...process.env, ...env } }, (err, stdout) => resolve(err ? '' : stdout.trim()));
  });
}

/** FR-1: git の user.name / user.email から author を作る。メール本体は保持せず SHA-256 先頭 16 桁のみ */
async function readAuthor(cwd: string, env?: Record<string, string>): Promise<Task['author']> {
  const [name, email] = await Promise.all([gitConfigValue(cwd, 'user.name', env), gitConfigValue(cwd, 'user.email', env)]);
  if (!name || !email) return undefined;
  return { name, emailHash: createHash('sha256').update(email).digest('hex').slice(0, 16) };
}

/**
 * タスクのセッション: 起動記録（agentSessionId）に合うものを優先し、無ければ（過去のタスク）
 * タスクの Agent 種別で最後に起動したもの。Workspace で最後に起動した別の Agent にはすり替えない
 */
export function taskSession<S extends { id: string; kindId: string }>(list: S[], task: { agentKind: string; agentSessionId?: string; launchedAtMs?: number }): S | undefined {
  const exact = task.agentSessionId ? list.find((s) => s.id === task.agentSessionId) : undefined;
  if (exact) return exact;
  // Lineup が起動した記録（launchedAtMs）があるのに見つからない（Lineup の再起動など）ときは、別の Agent にすり替えず「無い」を返す
  if (task.agentSessionId && task.launchedAtMs !== undefined) return undefined;
  const same = list.filter((s) => s.kindId === task.agentKind);
  return same[same.length - 1];
}

function latestSession(agents: Agents, task: Pick<Task, 'workspaceId' | 'agentKind' | 'agentSessionId' | 'launchedAtMs'>): AgentSession | undefined {
  return taskSession(agents.list(task.workspaceId), task);
}

export class TaskManager {
  /** 実行中の検証・完了・やめるの排他（同じタスクで同時に走らせない） */
  private readonly busy = new Map<string, 'verify' | 'close'>();

  constructor(private readonly d: TaskManagerDeps) {}

  private claim(id: string, kind: 'verify' | 'close'): void {
    const cur = this.busy.get(id);
    if (cur) throw new TaskError(cur === 'verify' ? '検証を実行中のため操作できない' : '完了またはやめる処理の最中のため操作できない', 409);
    this.busy.set(id, kind);
  }

  /** 種別が導入済みか（未導入・不明は理由つきで返す） */
  installStatus(agentKind: string): { installed: boolean; reason?: string } {
    const un = this.d.unapprovedAgent?.(agentKind);
    if (un) return { installed: false, reason: un };
    const k = this.d.kinds().find((x) => x.id === agentKind);
    if (!k) return { installed: false, reason: `不明なエージェント種別: ${agentKind}` };
    if (!k.installed) return { installed: false, reason: `${k.command} コマンドが見つかりません` };
    return { installed: true };
  }

  isInstalled(agentKind: string): boolean {
    return this.installStatus(agentKind).installed;
  }

  /** 上限に数えるタスク数: 完了・やめる・止まった（エージェント終了／不在）以外 */
  /** 同時実行の数と内訳。数（countConcurrent の定義）と内訳は同じ関数 concurrencySnapshot・同じ状態から作る */
  concurrency(): { running: number; breakdown: ConcurrencyBreakdown } {
    return concurrencySnapshot(this.d.store.list().map((t) => {
      const s = latestSession(this.d.agents, t);
      // 見本（LINEUP_DEMO）は生きた Agent が無いので、demoState が作業中・入力待ち・要対応なら生きているとみなす
      return { status: t.status, running: isTaskRunning(s?.status, t), state: deriveTaskState(s?.status, t) };
    }));
  }

  activeCount(): number {
    return this.concurrency().running;
  }

  async create(input: CreateTaskInput): Promise<Task> {
    const cfg = this.d.config();
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : '';
    if (!title) throw new TaskError('題名が必要');
    if (!prompt) throw new TaskError('指示文が必要');
    if (!cfg.taskKinds.includes(input.kind)) throw new TaskError(`不明なタスク種類: ${input.kind}`);
    const cliDefault = input.model === '' || input.model === undefined;
    const mc = checkTaskModel(input.agentKind, input.model);
    if (!mc.ok) throw new TaskError(mc.reason);
    if (typeof input.baseBranch !== 'string' || !input.baseBranch || input.baseBranch.startsWith('-')) throw new TaskError('元ブランチが不正');
    const listed = cliDefault || effectiveModels(cfg.models).some((m) => m.agentKind === input.agentKind && m.model === input.model);
    if (!listed && !cfg.allowCustomModel) throw new TaskError(`一覧に無いモデルは指定できない: ${input.model}`);
    // 省略時は承認済み verifyCommands[0]（画面と同じ）。検証なしは "" を明示したときだけ。MCP task_create もこの経路を通る
    const verifyCommand = input.verifyCommand === undefined ? (cfg.verifyCommands[0] ?? '') : input.verifyCommand;
    if (verifyCommand !== '' && !cfg.verifyCommands.includes(verifyCommand))
      throw new TaskError('検証コマンドが承認済み設定に無い');
    const inst = this.installStatus(input.agentKind);
    if (!inst.installed) throw new TaskError(inst.reason!, 409);
    const kind = this.d.kinds().find((k) => k.id === input.agentKind)!;
    const author = await readAuthor(this.d.repo, this.d.gitEnv);
    let installId: string | undefined;
    try {
      installId = getInstallId(this.d.installIdDir);
    } catch {
      installId = undefined; // 保存できなくてもタスク作成は止めない
    }

    return withRepoLock(await repoKey(this.d.repo), async () => {
      const active = this.activeCount();
      if (atConcurrencyLimit(active, cfg.maxConcurrentTasks))
        throw new TaskError(`同時に動かせるタスクの上限（${cfg.maxConcurrentTasks}）に達しています（現在 ${active} 件）`, 409);
      const id = randomUUID();
      const now = new Date().toISOString(); // 作成時刻はエージェント起動前に確定する（起動直後の使用量を集計に入れるため）
      const ws = await this.d.workspaces.createNumberedUnlocked(`task/${id.slice(0, 8)}`, input.baseBranch);
      const sessionId = input.agentKind === 'claude' ? randomUUID() : undefined;
      const launchedAtMs = Date.now();
      let agentPid: number | undefined;
      let agentSessionId: string | undefined;
      try {
        const started = this.d.agents.start(kind, ws.id, ws.path, prompt, ws.branch, cliDefault ? undefined : input.model, sessionId);
        agentPid = started.pid;
        agentSessionId = started.id;
      } catch (e) {
        await this.d.workspaces.removeUnlocked(ws.id).catch(() => undefined); // 起動失敗: 作ったWorkspaceを戻す
        throw new TaskError(`エージェントを起動できない: ${(e as Error).message}`, 500);
      }
      const task: Task = {
        id,
        title,
        prompt,
        kind: input.kind,
        agentKind: input.agentKind,
        model: cliDefault ? '' : input.model,
        ...(input.effort ? { effort: input.effort } : {}),
        baseBranch: input.baseBranch,
        workspaceId: ws.id,
        ...(author ? { author } : {}),
        ...(installId ? { installId } : {}),
        ...(sessionId ? { sessionId } : {}),
        ...(agentPid ? { agentPid } : {}),
        ...(agentSessionId ? { agentSessionId } : {}),
        launchedAtMs,
        launchRecord: { taskId: id, agentKind: input.agentKind, launchedAtMs, workdir: ws.path },
        ...(verifyCommand ? { verifyCommand } : {}),
        status: 'active',
        createdAt: now,
        updatedAt: now,
        stateHistory: [{ state: 'working', at: now }],
      };
      this.d.store.save(task);
      return task;
    });
  }

  /**
   * 止まった Agent を、タスクのモデル・Agent 種別で起動し直す（新規セッション）。
   * 起動し直したセッションの ID を保存し、以後の指示・状態はそのセッションで決める
   */
  async restart(id: string): Promise<Task> {
    const task = this.d.store.get(id);
    if (!task) throw new TaskError('タスクが見つからない', 404);
    if (task.status !== 'active' && task.status !== 'conflict') throw new TaskError('終了したタスクは起動し直せない', 409);
    const cur = latestSession(this.d.agents, task);
    if (cur && cur.status !== 'exited') throw new TaskError('Agent は動いています', 409);
    const inst = this.installStatus(task.agentKind);
    if (!inst.installed) throw new TaskError(inst.reason!, 409);
    const kind = this.d.kinds().find((k) => k.id === task.agentKind)!;
    const ws = await this.d.workspaces.get(task.workspaceId);
    const sessionId = task.agentKind === 'claude' ? randomUUID() : undefined;
    const launchedAtMs = Date.now();
    let started: AgentSession;
    try {
      started = this.d.agents.start(kind, ws.id, ws.path, task.prompt, ws.branch, task.model ? task.model : undefined, sessionId);
    } catch (e) {
      throw new TaskError(`エージェントを起動できない: ${(e as Error).message}`, 500);
    }
    const at = new Date().toISOString();
    const next = this.d.store.update(id, (t) => {
      const { exitCode: _c, lastOutput: _o, stoppedBy: _s, ...rest } = t;
      // 前のセッションの使用量を消さない。Codex・Gemini は新しいファイルを起動時刻で結び付け直す
      const prevIds = [...(t.sessionIds ?? []), ...(sessionId && t.sessionId ? [t.sessionId] : [])];
      const prevFiles = [...(t.usageSessions ?? []), ...(t.usageSession ? [t.usageSession] : [])];
      const { usageSession: _u, ...keep } = rest;
      const isClaude = !!sessionId;
      return {
        ...(isClaude ? rest : keep),
        ...(prevIds.length ? { sessionIds: prevIds } : {}),
        ...(!isClaude && prevFiles.length ? { usageSessions: prevFiles } : {}),
        ...(!isClaude ? { launchRecord: { taskId: id, agentKind: t.agentKind, launchedAtMs, workdir: ws.path } } : {}),
        ...(sessionId ? { sessionId } : {}),
        ...(started.pid ? { agentPid: started.pid } : {}),
        agentSessionId: started.id,
        launchedAtMs,
        updatedAt: at,
        stateHistory: [...(t.stateHistory ?? []), { state: 'working' as const, at }],
      };
    });
    return next ?? task;
  }

  /** Agent の状態が変わったとき、作業中タスクの stateHistory に追記する（同じ状態は重ねない。旧データは履歴を新規に作る） */
  recordAgentState(workspaceId: string, state: AgentStatus, exit?: { exitCode: number | null; lastOutput: string; stoppedBy?: 'user' }, agentId?: string): void {
    // 競合中も Workspace と Agent が残る（「Agent に直させる」の作業を作業時間に入れる）
    const task = this.d.store.list().find((t) => t.workspaceId === workspaceId && (t.status === 'active' || t.status === 'conflict'));
    if (!task) return;
    // Discard の最中に Lineup が止めた Agent の終了は、落ちたこととして記録しない
    if (this.busy.get(task.id) === 'close') exit = undefined;
    // タスクの Agent 以外（同じ Workspace で後から起動した別の Agent）の状態は、タスクの状態にしない
    if (agentId) {
      const own = latestSession(this.d.agents, task);
      if (own && own.id !== agentId) return;
    }
    const name = state === 'running' ? 'working' : state === 'idle' ? 'waiting' : state === 'needs-attention' ? 'attention' : 'stopped';
    const hist = task.stateHistory ?? [];
    const at = new Date().toISOString();
    // 終了のたびに前回の exit 情報を置き換え、終了以外の状態では消す（古い停止理由を残さない）
    const withExit = (t: Task): Task => {
      const { exitCode: _c, lastOutput: _o, stoppedBy: _s, ...rest } = t;
      if (state !== 'exited' || !exit) return rest;
      return { ...rest, ...(typeof exit.exitCode === 'number' ? { exitCode: exit.exitCode } : {}), ...(exit.stoppedBy ? { stoppedBy: exit.stoppedBy } : {}), lastOutput: exit.lastOutput.split('\n').map(lastOutputLine).filter(Boolean).slice(-10) };
    };
    if (hist.length > 0 && hist[hist.length - 1].state === name) {
      if (name === 'stopped' && exit) this.d.store.update(task.id, withExit);
      return;
    }
    this.d.store.update(task.id, (t) => ({ ...withExit(t), stateHistory: [...(t.stateHistory ?? []), { state: name, at }] }));
  }

  /** 題名を更新する。空・200 文字超・制御文字（改行含む）は 400、無ければ 404 */
  rename(id: string, title: unknown): Task {
    const t = typeof title === 'string' ? title.trim() : '';
    if (!t) throw new TaskError('題名が空');
    if ([...t].length > 200) throw new TaskError('題名は 200 文字までです');
    if (CONTROL_CHARS.test(t)) throw new TaskError('題名に制御文字は使えません');
    /*  ]/.test(t)) throw new TaskError('題名に制御文字は使えません');
    */
    const next = this.d.store.update(id, (cur) => ({ ...cur, title: t, updatedAt: new Date().toISOString() }));
    if (!next) throw new TaskError('タスクが見つからない', 404);
    return next;
  }

  /** 追加の指示を、既存の指示渡し（agents.input）で動作中のエージェントへ送る */
  async send(id: string, message: string): Promise<void> {
    const task = this.d.store.get(id);
    if (!task) throw new TaskError('タスクが見つからない', 404);
    // 競合で止まったタスクも Workspace とエージェントが残るので、「Agent に直させる」の指示を送れる
    if (task.status !== 'active' && task.status !== 'conflict') throw new TaskError('終了したタスクには送れない', 409);
    if (typeof message !== 'string' || !message.trim()) throw new TaskError('指示が空');
    const s = latestSession(this.d.agents, task);
    if (!s || s.status === 'exited') throw new TaskError('エージェントが止まっている', 409);
    this.d.agents.input(s.id, message + '\r');
    this.d.store.update(id, (t) => ({ ...t, extraPrompts: (t.extraPrompts ?? 0) + 1, updatedAt: new Date().toISOString() }));
  }

  /** Terminal でユーザーが Enter で送った空でない行を 1 回として数える（自動入力・起動時の指示は通らない） */
  countTerminalPrompt(workspaceId: string, agentId: string): void {
    const task = this.d.store.list().find((t) => t.workspaceId === workspaceId && (t.status === 'active' || t.status === 'conflict') && latestSession(this.d.agents, t)?.id === agentId);
    if (!task) return;
    this.d.store.update(task.id, (t) => ({ ...t, extraPrompts: (t.extraPrompts ?? 0) + 1, updatedAt: new Date().toISOString() }));
  }

  /**
   * 競合の修復準備: タスクの Workspace で Base 最新を merge 試行して競合状態にし（中止しない）、
   * 競合ファイル名と、Agent へ渡す指示文を返す。Base の取り込み自体に失敗したら 409（指示は作らない）
   */
  async prepareConflictFix(id: string): Promise<{ files: string[]; baseBranch: string; verifyCommand?: string; instruction: string }> {
    const task = this.open(id);
    if (task.status !== 'conflict') throw new TaskError('競合していないタスクです', 409);
    if (!task.baseBranch || task.baseBranch.startsWith('-')) throw new TaskError(`Base branch ${task.baseBranch} の取り込みに失敗: 不正なブランチ名`, 409);
    this.claim(id, 'close');
    try {
      const ws = await this.d.workspaces.get(task.workspaceId);
      const unmerged = async () =>
        (await git(ws.path, ['diff', '--name-only', '--diff-filter=U', '-z']).catch(() => '')).split('\0').filter(Boolean);
      const merging = await git(ws.path, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']).then(() => true, () => false);
      if (!merging) {
        try {
          await git(ws.path, ['merge', '--no-edit', task.baseBranch]);
        } catch (e) {
          if ((await unmerged()).length === 0) {
            if (await git(ws.path, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']).then(() => true, () => false)) await git(ws.path, ['merge', '--abort']).catch(() => {});
            throw new TaskError(`Base branch ${task.baseBranch} の取り込みに失敗: ${(e as Error).message}`, 409);
          }
        }
      }
      const files = await unmerged();
      this.d.store.update(id, (t) => ({ ...t, conflictFiles: t.conflictFiles?.length ? t.conflictFiles : files, conflictFixing: true, updatedAt: new Date().toISOString() }));
      const lines = [
        `Base branch「${task.baseBranch}」の最新を取り込んだところ、競合しました。`,
        files.length ? `競合しているファイル: ${files.join(', ')}` : '競合は残っていません。',
        '手順: 各ファイルの競合マーカー（<<<<<<< ======= >>>>>>>）を解消し、git add してコミットしてください。',
        task.verifyCommand ? `その後、検証コマンド「${task.verifyCommand}」を実行して通ることを確認してください。` : '',
      ].filter(Boolean);
      return { files, baseBranch: task.baseBranch, ...(task.verifyCommand ? { verifyCommand: task.verifyCommand } : {}), instruction: lines.join('\n') };
    } finally {
      this.busy.delete(id);
    }
  }

  /** 「Agent に直させる」: 準備のあと、指示を既存の send 経路（自動 Yes を送らない）で渡す */
  async fixConflictByAgent(id: string) {
    const r = await this.prepareConflictFix(id);
    await this.send(id, r.instruction);
    return r;
  }

  /** Merge・Discard の対象: 作業中か、競合で止まっている（Workspace が残っている）タスク */
  private open(id: string): Task {
    const task = this.d.store.get(id);
    if (!task) throw new TaskError('タスクが見つからない', 404);
    if (task.status !== 'active' && task.status !== 'conflict') throw new TaskError('終了したタスクには実行できない', 409);
    return task;
  }

  /** 承認済み設定に書かれた検証コマンドだけをWorkspaceで実行し、結果を保存する */
  async verify(id: string): Promise<VerifyResult> {
    const task = this.open(id);
    const cmd = task.verifyCommand;
    if (!cmd) throw new TaskError('このタスクには検証コマンドが無い');
    if (!this.d.config().verifyCommands.includes(cmd)) throw new TaskError('検証コマンドが承認済み設定に無いため実行しない');
    this.claim(id, 'verify');
    try {
      return await this.runVerify(id, task, cmd);
    } finally {
      this.busy.delete(id);
    }
  }

  /** 検証 API の形: 結果に stale（実行後のコードと結果が食い違う＝古い）を足す。ok は結果の真偽のまま */
  async verifyWithFreshness(id: string): Promise<VerifyResult & { stale: boolean }> {
    const result = await this.verify(id);
    const task = this.d.store.get(id);
    return { ...result, stale: task ? (await this.freshnessOf(task)) === 'stale' : true };
  }

  private async runVerify(id: string, task: Task, cmd: string): Promise<VerifyResult> {
    const ws = await this.d.workspaces.get(task.workspaceId);
    // 検証を始める前の HEAD と作業ツリー（未追跡を含む）。実行中にコードが変わると、記録がこの時点のままなので終了時の状態と食い違い stale になる
    const before = await worktreeState(ws.path).catch(() => undefined);
    const result = await new Promise<VerifyResult>((resolve) => {
      execFile('sh', ['-c', cmd], { cwd: ws.path, timeout: VERIFY_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
        const out = verifyTail(stdout + stderr + (err && !stdout && !stderr ? err.message : ''), VERIFY_TAIL);
        const exitCode = err ? (typeof err.code === 'number' ? err.code : undefined) : 0;
        resolve({ ok: !err, output: out, ...(exitCode !== undefined ? { exitCode } : {}), at: new Date().toISOString(), workspaceId: task.workspaceId, taskId: id });
      });
    });
    if (before) {
      result.verifiedHead = before.head;
      result.verifiedTreeHash = before.treeHash;
    }
    // 完了・やめる済みのタスクには結果を書かない（実行中は claim で閉じられないが念のため）
    this.d.store.update(id, (t) => (t.status === 'active' || t.status === 'conflict' ? { ...t, verifyResult: result, verifyRuns: (t.verifyRuns ?? 0) + 1, updatedAt: new Date().toISOString() } : t));
    return result;
  }

  /** 検証が今のコードのものか（Workspace が取れなければ stale） */
  async freshnessOf(task: Task): Promise<VerifyFreshness> {
    const v = verifyOf(task);
    if (!v) return 'none';
    try {
      const ws = await this.d.workspaces.get(task.workspaceId);
      return verifyFreshness(v, await worktreeState(ws.path));
    } catch {
      return 'stale';
    }
  }

  /** 変更を commit し、元ブランチ（メインWorkspace）へ取り込む。失敗時は状態を変えず原因を返す */
  async mergeTask(id: string, opts: { acknowledgeUnverified?: boolean; refuseWhileWorking?: boolean; mode?: 'ff' | 'merge' } = {}): Promise<Task> {
    const task = this.open(id);
    // 競合マーカーが残る・Workspace が merge の途中（MERGE_HEAD）のままでは取り込めない。acknowledgeUnverified でも越えられない
    if (task.status === 'conflict') {
      const ws = await this.d.workspaces.get(task.workspaceId).catch(() => undefined);
      if (ws) {
        const files = task.conflictFiles ?? [];
        const marked = conflictMarkerFiles(ws.path, files);
        const merging = await git(ws.path, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']).then(() => true, () => false);
        if (marked.length) throw new TaskError(`競合マーカーが残っています（${marked.join(', ')}）`, 409, { conflictMarkers: true });
        if (merging) throw new TaskError('merge の途中です。Commit して確定してから Merge します', 409, { conflictMarkers: false });
      }
    }
    // 要対応（確認画面で止まっている）・作業中のコードは取り込めない。画面の無効化だけにせずサーバーで強制する
    // 公開ルート（タスク・Workspace）は refuseWhileWorking を必ず付ける。内部の complete() は従来どおり
    if (opts.refuseWhileWorking && task.status === 'active') {
      const last = latestSession(this.d.agents, task);
      const st = last?.status ?? (last ? undefined : task.demoState === 'attention' ? 'needs-attention' : task.demoState === 'working' ? 'running' : undefined);
      if (st === 'needs-attention') throw new TaskError('Agent が確認画面で止まっているため Merge できない。Terminal で答えてから実行する', 409);
      if (st === 'running') throw new TaskError('Agent の作業中は Merge できない。作業が終わるまで待つ', 409);
    }
    if (task.verifyCommand && !opts.acknowledgeUnverified) {
      const v = verifyOf(task);
      const fresh = await this.freshnessOf(task);
      if (!v) throw new TaskError('検証が未実行のため Merge できない（了承する場合は acknowledgeUnverified を指定）', 409);
      if (fresh === 'stale') throw new TaskError('検証が古い（コードが変わった）ため Merge できない。検証を再実行するか acknowledgeUnverified を指定', 409);
      if (!v.ok) throw new TaskError('検証が不合格のため Merge できない（了承する場合は acknowledgeUnverified を指定）', 409);
    }
    this.claim(id, 'close');
    try {
      return await this.completeLocked(id, task, opts.mode ?? 'merge');
    } finally {
      this.busy.delete(id);
    }
  }

  /** 互換の別名。Merge の実体は mergeTask */
  complete(id: string, opts: { acknowledgeUnverified?: boolean } = {}): Promise<Task> {
    return this.mergeTask(id, opts);
  }

  private async completeLocked(id: string, task: Task, mode: 'ff' | 'merge'): Promise<Task> {
    return withRepoLock(await repoKey(this.d.repo), async () => {
      const ws = await this.d.workspaces.get(task.workspaceId);
      const main = (await this.d.workspaces.list()).find((w) => w.isMain);
      if (!main) throw new TaskError('メインWorkspaceが見つからない', 404);
      if (main.detached || main.branch !== task.baseBranch)
        throw new TaskError(`メインWorkspaceの現在ブランチ ${main.detached ? '(detached HEAD)' : main.branch} が元ブランチ ${task.baseBranch} と違うため取り込めない`, 409);
      const fresh = await this.freshnessOf(task); // commit で HEAD が動く前に測る
      await git(ws.path, ['add', '-A']);
      if ((await git(ws.path, ['diff', '--cached', '--name-only'])).trim()) await git(ws.path, ['commit', '-q', '-m', task.title]);
      // 取り込み前に Base との差分を測って保存する（取り込み後は差が消える。以後の応答はこの保存値を返す）
      const stats = await this.diffStats(task, ws.path, ws.branch);
      const finalDiff = { ...stats, ...(await this.diffFiles(task, ws.path)) };
      this.d.store.update(id, (t) => ({ ...t, finalDiff }));
      const res = await mergeUnlocked(main.path, ws.branch, mode);
      if (!res.ok) {
        if (res.conflicts.length === 0) throw new TaskError(`取り込みに失敗: ${res.reason}`, 409);
        // 競合: Workspace・ブランチ・エージェントは何も消さず、状態だけを conflict にする
        const at = new Date().toISOString();
        const saved = this.d.store.update(id, (t) => ({ ...t, status: 'conflict', conflictFiles: res.conflicts, conflictFixing: false, updatedAt: at, stateHistory: [...(t.stateHistory ?? []), { state: 'conflict', at }] }));
        throw new TaskError(`取り込みに失敗: ${res.reason}`, 409, {
          status: 'conflict',
          conflicts: res.conflicts,
          conflictMarkers: false, // Merge は中止済みで、Workspace のファイルに印は無い
          resolution: CONFLICT_RESOLUTION,
          ...(saved ? { task: saved } : {}),
        });
      }
      const now = new Date().toISOString();
      const metrics = await this.buildMetrics(task, ws.path, stats, 'done', now, fresh);
      this.d.store.update(id, (t) => {
        const { conflictFiles: _resolved, conflictFixing: _fixing, ...rest } = t; // 完了後に競合の印を残さない
        const done = { ...rest, status: 'completed' as const, updatedAt: now, finishedAt: now, mergedAt: now, metrics, finalDiff };
        const workMs = taskWorkMs(done, Date.parse(now));
        return {
          ...done,
          stateHistory: [...(t.stateHistory ?? []), { state: 'done', at: now }],
          ...(workMs !== null ? { workMs } : {}),
          ...(taskLeadTimeMs(done) !== null ? { leadTimeMs: taskLeadTimeMs(done)! } : {}),
          ...(stats.filesChanged === 0 ? { noChanges: true } : {}),
        };
      });
      // 後始末は Discard と同じ順序・安全検査（削除可否 → 停止 → worktree 削除 → ブランチ削除）。失敗しても完了のまま残存物を返す
      const leftovers = await this.cleanup(ws.id, ws.branch, task.baseBranch);
      return this.d.store.update(id, (t) => (leftovers.length ? { ...t, cleanupLeftovers: leftovers } : t))!;
    });
  }

  /** Merge 済みタスクの後始末。消せなかったものを列挙して返す（例外は投げない） */
  private async cleanup(workspaceId: string, branch: string, baseBranch: string): Promise<string[]> {
    const left: string[] = [];
    const all = (why: string) => [`agent: ${why}`, `worktree: ${why}`, `branch ${branch}: ${why}`];
    if (!branch || branch.startsWith('-') || branch === baseBranch) return all('ブランチ名が不正または元ブランチと同じため削除しない');
    try {
      await this.d.workspaces.checkRemovable(workspaceId, false); // Discard と同じ安全検査（メイン・未コミット・ロック）
    } catch (e) {
      return all((e as Error).message);
    }
    try {
      await this.stopAgents(workspaceId);
    } catch (e) {
      return [`agent: 停止に失敗（${(e as Error).message}）`, `worktree: エージェントが止まらないため残した`, `branch ${branch}: エージェントが止まらないため残した`];
    }
    try {
      await this.d.workspaces.removeUnlocked(workspaceId, false);
    } catch (e) {
      return [`worktree: 削除に失敗（${(e as Error).message}）`, `branch ${branch}: worktree が残っているため残した`];
    }
    try {
      await git(this.d.repo, ['branch', '-D', branch]);
    } catch (e) {
      left.push(`branch ${branch}: 削除に失敗（${(e as Error).message}）`);
    }
    return left;
  }

  /** エージェントを止め、Workspaceとブランチを破棄する。既存の強制削除と同じ順序（削除可否の確認 → 停止 → 削除） */
  async abort(id: string, opts: { confirmDiscardDirty?: boolean } = {}): Promise<Task> {
    const task = this.open(id);
    this.claim(id, 'close');
    try {
      return await this.abortLocked(id, task, !!opts.confirmDiscardDirty);
    } finally {
      this.busy.delete(id);
    }
  }

  private async abortLocked(id: string, task: Task, discardDirty: boolean): Promise<Task> {
    return withRepoLock(await repoKey(this.d.repo), async () => {
      const ws = await this.d.workspaces.get(task.workspaceId);
      try {
        await this.d.workspaces.checkRemovable(ws.id, discardDirty); // 不可なら何も止めない
      } catch (e) {
        if (e instanceof WorkspaceError) throw new TaskError(e.message, 409);
        throw e;
      }
      const stats = await this.diffStats(task, ws.path, ws.branch);
      const lastDiff = { ...stats, ...(await this.diffFiles(task, ws.path)) }; // 削除前に確定する最後の変更量
      const metrics = await this.buildMetrics(task, ws.path, stats, 'abandoned', new Date().toISOString());
      await this.stopAgents(ws.id);
      await this.d.workspaces.removeUnlocked(ws.id, discardDirty);
      // Workspaceは既に消えているので、ブランチ削除の失敗（既に無い等）でタスクを active のまま残さない
      await git(this.d.repo, ['branch', '-D', ws.branch]).catch(() => undefined);
      const now = new Date().toISOString();
      return this.d.store.update(id, (cur) => {
        const { exitCode: _c, lastOutput: _o, stoppedBy: _s, ...t } = cur; // Lineup が止めた終了コードは失敗ではない
        const workMs = taskWorkMs({ ...t, status: 'discarded', finishedAt: now }, Date.parse(now));
        return {
          ...t,
          status: 'discarded',
          updatedAt: now,
          finishedAt: now,
          discardedAt: now,
          lastDiff,
          finalDiff: lastDiff,
          metrics,
          ...(workMs !== null ? { workMs } : {}),
          stateHistory: [...(t.stateHistory ?? []), { state: 'discarded', at: now }],
        };
      })!;
    });
  }

  /** Base との差分の変更ファイル・札・Diff 本文（確定時に保存する）。取れなければ空 */
  private async diffFiles(task: Task, wsPath: string): Promise<{ files: string[]; statuses: Record<string, string>; text?: string }> {
    if (task.baseBranch.startsWith('-')) return { files: [], statuses: {} };
    try {
      const entries = await changedEntries(wsPath, task.baseBranch);
      const text = (await gitDiff(wsPath, { base: task.baseBranch })).text;
      return { files: entries.map((e) => e.path), statuses: Object.fromEntries(entries.map((e) => [e.path, e.status])), text };
    } catch {
      return { files: [], statuses: {} };
    }
  }

  /** Codex・Gemini のセッションファイルが未保存なら一度だけ特定してタスクへ保存する。特定できなければそのまま返す */
  async bindUsage(task: Task, wsPath: string): Promise<Task> {
    if (task.usageSession) return task;
    const ref = await bindUsageSession(task, { workdir: wsPath, ...(this.d.homeDir ? { homeDir: this.d.homeDir } : {}) });
    if (!ref) return task;
    return this.d.store.update(task.id, (t) => (t.usageSession ? t : { ...t, usageSession: ref })) ?? { ...task, usageSession: ref };
  }

  /** 実績を組み立てる（取れない値は null） */
  private async diffStats(task: Task, wsPath: string, branch: string): Promise<DiffStats> {
    try {
      void branch;
      const d = await diffStat(wsPath, task.baseBranch);
      return { filesChanged: d.files, linesAdded: d.added, linesDeleted: d.deleted };
    } catch {
      return { filesChanged: null, linesAdded: null, linesDeleted: null };
    }
  }

  private async buildMetrics(task: Task, wsPath: string, stats: DiffStats, outcome: TaskMetrics['outcome'], endIso: string, freshness?: VerifyFreshness): Promise<TaskMetrics> {
    const startMs = Date.parse(task.createdAt);
    const endMs = Date.parse(endIso);
    const { filesChanged, linesAdded, linesDeleted } = stats;
    const entry = withDefaultPrice(
      effectiveModels(this.d.config().models).find((m) => m.agentKind === task.agentKind && m.model === task.model) as
        | { price?: ModelPrice; billing?: Billing }
        | undefined,
      task,
    );
    task = await this.bindUsage(task, wsPath);
    const usage = await computeTaskUsage(task, {
      workdir: wsPath,
      startMs,
      endMs,
      launchesMs: this.d.agents.list(task.workspaceId).map((a) => a.startedAt),
      ...(entry?.price ? { price: entry.price } : {}),
      ...(this.d.homeDir ? { homeDir: this.d.homeDir } : {}),
    });
    const limits = await computeTaskLimitHits({
      agentKind: task.agentKind,
      workdir: wsPath,
      startMs,
      endMs,
      ...(this.d.homeDir ? { homeDir: this.d.homeDir } : {}),
    });
    const vr = (freshness ?? (await this.freshnessOf(task))) === 'fresh' ? verifyOf(task) : undefined;
    return {
      durationMs: Number.isFinite(startMs) && Number.isFinite(endMs) ? Math.max(0, endMs - startMs) : null,
      extraPrompts: task.extraPrompts ?? 0,
      verifyResult: vr ? (vr.ok ? 'passed' : 'failed') : 'notRun',
      verifyRuns: task.verifyRuns ?? 0,
      outcome,
      filesChanged,
      linesAdded,
      linesDeleted,
      tokens: usage.tokens,
      limitHits: limits.limitHits,
      limitWaitMs: limits.limitWaitMs,
      ...(isFailedTask(task) ? { failed: true, exitCode: task.exitCode ?? task.demoExitCode } : {}),
      ...settleCost(usage.cost, resolveBilling(entry)),
    };
  }

  private async stopAgents(workspaceId: string): Promise<void> {
    if (this.d.killWorkspace) return this.d.killWorkspace(workspaceId);
    for (const s of this.d.agents.list(workspaceId)) {
      if (s.status === 'exited') continue;
      this.d.agents.stop(s.id);
      await this.d.agents.wait(s.id, 'exited', 5000);
    }
  }
}
