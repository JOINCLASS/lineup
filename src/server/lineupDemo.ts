// LINEUP_DEMO 見本データ。開発モードで LINEUP_DEMO=1 のときだけ、一時ディレクトリに架空の git リポジトリ（Workspace）と
// 架空タスク約10件を展開する。実リポジトリ・実設定（ユーザー設定フォルダ）には書き込まない。
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DiffSummary, Task, TaskMetrics, TaskState } from '../shared/task';
import { TaskStore } from './taskStore';
import { workspaceId } from './workspaces';

export type DemoState = TaskState | 'discarded' | 'conflict';

export function demoEnabled(env: Record<string, string | undefined>, dev: boolean): boolean {
  return dev && env.LINEUP_DEMO === '1';
}

interface Spec {
  title: string;
  kind: string;
  agentKind: string;
  model: string;
  state: DemoState;
  /** 費用（USD）・トークン・変更量（終了済みのみ） */
  cost?: number;
  verify?: 'passed' | 'failed' | 'notRun';
  files?: string[];
  workMin: number;
}

const SPECS: Spec[] = [
  { title: '設定画面の保存ボタンが反応しない', kind: '不具合修正', agentKind: 'claude', model: 'sonnet', state: 'attention', files: ['src/settings.ts', 'tests/settings.test.ts'], workMin: 12 },
  { title: '検索結果のページ送りを追加', kind: '機能追加', agentKind: 'codex', model: 'gpt-5', state: 'waiting', files: ['src/search.ts'], workMin: 25 },
  { title: 'API クライアントのリトライ処理を整理', kind: 'リファクタ', agentKind: 'claude', model: 'opus', state: 'working', files: ['src/api/client.ts', 'src/api/retry.ts'], workMin: 40 },
  { title: 'README の導入手順を更新', kind: '調査', agentKind: 'gemini', model: 'gemini-2.5-pro', state: 'stopped', workMin: 8 },
  { title: 'ログイン画面の不具合を直す', kind: '不具合修正', agentKind: 'claude', model: 'sonnet', state: 'done', cost: 0.42, verify: 'passed', files: ['src/login.ts', 'tests/login.test.ts'], workMin: 18 },
  { title: '通知メールの文面を見直す', kind: '不具合修正', agentKind: 'claude', model: 'sonnet', state: 'done', cost: 0.85, verify: 'passed', files: ['src/mail.ts'], workMin: 30 },
  { title: '古い設定項目の削除', kind: 'リファクタ', agentKind: 'claude', model: 'opus', state: 'done', cost: 1.9, verify: 'failed', files: ['src/config.ts', 'src/legacy.ts', 'docs/config.md'], workMin: 55 },
  { title: '依存パッケージの更新調査', kind: '不具合修正', agentKind: 'claude', model: 'sonnet', state: 'done', cost: 0.12, verify: 'passed', files: ['package.json'], workMin: 6 },
  { title: '一括エクスポート機能（方針転換）', kind: '機能追加', agentKind: 'claude', model: 'sonnet', state: 'discarded', files: ['src/export.ts'], workMin: 22 },
  { title: 'ルーティングの見直し', kind: 'リファクタ', agentKind: 'claude', model: 'sonnet', state: 'conflict', files: ['src/router.ts', 'src/app.ts'], workMin: 35 },
];

const OUTPUT: Record<'attention' | 'waiting' | 'working', string[]> = {
  attention: ['> {title}', 'src/settings.ts を読み込みました', 'src/settings.ts を編集します。よろしいですか？ (y/n)'],
  waiting: ['> {title}', 'src/search.ts にページ送りを追加しました', '次の指示を待っています'],
  working: ['> {title}', 'src/api/client.ts を読み込みました', 'リトライ処理を共通化しています…'],
};

function diffOf(files: string[]): DiffSummary {
  return { filesChanged: files.length, linesAdded: files.length * 24, linesDeleted: files.length * 6, files };
}

function buildTasks(wsId: string, baseBranch: string, now: number): Task[] {
  return SPECS.map((s, i) => {
    const created = now - (SPECS.length - i) * 3_600_000;
    const finished = created + s.workMin * 60_000;
    const iso = (ms: number) => new Date(ms).toISOString();
    const base: Task = {
      id: `demo-${String(i + 1).padStart(2, '0')}`,
      title: s.title,
      prompt: `${s.title}。関連するテストも確認してください。`,
      kind: s.kind,
      agentKind: s.agentKind,
      model: s.model,
      baseBranch,
      workspaceId: wsId,
      verifyCommand: 'npm test',
      status: 'active',
      createdAt: iso(created),
      updatedAt: iso(now - i * 60_000),
    };
    if (s.state === 'done') {
      const diff = diffOf(s.files ?? []);
      const metrics: TaskMetrics = {
        durationMs: s.workMin * 60_000,
        extraPrompts: i % 3,
        verifyResult: s.verify ?? 'notRun',
        verifyRuns: s.verify === 'notRun' ? 0 : 1,
        outcome: 'done',
        filesChanged: diff.filesChanged,
        linesAdded: diff.linesAdded,
        linesDeleted: diff.linesDeleted,
        tokens: { input: 20_000 + i * 3_000, output: 6_000 + i * 500, cacheRead: 80_000, cacheWrite: 10_000 },
        cost: { amount: s.cost ?? 0, currency: 'USD' },
      };
      return {
        ...base,
        status: 'completed',
        finishedAt: iso(finished),
        mergedAt: iso(finished),
        metrics,
        finalDiff: diff,
        noChanges: diff.files.length === 0,
        workMs: s.workMin * 60_000,
        leadTimeMs: finished - created,
        stateHistory: [
          { state: 'working', at: base.createdAt },
          { state: 'done', at: iso(finished) },
        ],
        verifyResult: s.verify && s.verify !== 'notRun' ? { ok: s.verify === 'passed', output: 'demo', at: iso(finished), workspaceId: wsId, taskId: base.id } : undefined,
      };
    }
    if (s.state === 'discarded') return { ...base, status: 'discarded', finishedAt: iso(finished), discardedAt: iso(finished), lastDiff: diffOf(s.files ?? []) };
    if (s.state === 'conflict') return { ...base, status: 'conflict', conflictFiles: s.files ?? [], finalDiff: diffOf(s.files ?? []) };
    if (s.state === 'attention' || s.state === 'waiting' || s.state === 'working') {
      return { ...base, demoState: s.state, demoOutput: OUTPUT[s.state].map((l) => l.replace('{title}', s.title)), lastDiff: diffOf(s.files ?? []) };
    }
    return base;
  });
}

export interface LineupDemo {
  repo: string;
  /** タスクを保存した一時のユーザー設定フォルダ（WORKBENCH_CONFIG_DIR に使う） */
  configDir: string;
  tasks: Task[];
  /** 見本としての状態。要対応・入力待ち・作業中は生きたエージェントが要るため、demoState に保存し、生きたエージェントが無いときの一覧の状態に使う */
  stateOf(id: string): DemoState;
  /** Terminal に渡す環境。ホスト名・ユーザー名を出さないプロンプト */
  terminalEnv: { PS1: string };
}

export function loadLineupDemo(o: { env?: Record<string, string | undefined>; dev: boolean; baseDir?: string }): LineupDemo | null {
  if (!demoEnabled(o.env ?? process.env, o.dev)) return null;
  const root = realpathSync(mkdtempSync(join(o.baseDir ?? tmpdir(), 'lineup-demo-')));
  const repo = join(root, 'demo-repo');
  const configDir = join(root, 'config');
  mkdirSync(repo);
  mkdirSync(configDir);
  const git = (...a: string[]) => execFileSync('git', ['-c', 'user.email=demo@example.com', '-c', 'user.name=demo', ...a], { cwd: repo, stdio: 'ignore' });
  git('init', '-q', '-b', 'main');
  writeFileSync(join(repo, 'README.md'), '# Lineup 見本\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'init');
  const tasks = buildTasks(workspaceId(repo), 'main', Date.now());
  const store = new TaskStore(repo, configDir);
  for (const t of tasks) store.save(t);
  const states = new Map(SPECS.map((s, i) => [tasks[i].id, s.state]));
  return { repo, configDir, tasks, terminalEnv: { PS1: '$ ' }, stateOf: (id) => states.get(id) ?? 'stopped' };
}
