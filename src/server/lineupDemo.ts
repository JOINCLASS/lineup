// LINEUP_DEMO 見本データ。開発モードで LINEUP_DEMO=1 のときだけ、一時ディレクトリに架空の git リポジトリ（Workspace）と
// 架空タスク約10件を展開する。実リポジトリ・実設定（ユーザー設定フォルダ）には書き込まない。
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { DiffSummary, Task, TaskMetrics, TaskState } from '../shared/task';
import type { AgentDetection } from './agentDetect';
import { ConfigTrust } from './configTrust';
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
  /** 作成を now の何分前にするか（省略時は既定の並び）。定額 Agent の見本で直近 5 時間を再現するのに使う */
  agoMin?: number;
  /** 上限（rate limit）で止まった回数と待ち時間（分）。作業開始から hitAtMin 分後にヒットする */
  limit?: { hits: number; waitMin: number; hitAtMin: number };
}

/** 見本の定額（subscription）Agent。見本の設定で billing: subscription を明示する */
export const DEMO_SUBSCRIPTION_AGENT = { agentKind: 'claude', model: 'claude-max' } as const;

/** 見本のモデルと見本の単価（100万トークンあたり）。見本の設定（demo-repo の workbench.config.json）にだけ置き、実設定の既定値には足さない */
export const DEMO_MODELS = [
  { agentKind: 'claude', model: 'opus', label: 'opus', price: { input: 15, output: 75, currency: 'USD' } },
  { agentKind: 'claude', model: 'sonnet', label: 'sonnet', price: { input: 3, output: 15, currency: 'USD' } },
  { agentKind: 'claude', model: 'haiku', label: 'haiku', price: { input: 1, output: 5, currency: 'USD' } },
  { ...DEMO_SUBSCRIPTION_AGENT, label: DEMO_SUBSCRIPTION_AGENT.model, billing: 'subscription', plan: 'Max' },
  { agentKind: 'codex', model: 'gpt-5', label: 'gpt-5', price: { input: 1.25, output: 10, currency: 'USD' } },
  { agentKind: 'codex', model: 'gpt-5-codex', label: 'gpt-5-codex', price: { input: 1.25, output: 10, currency: 'USD' } },
  { agentKind: 'gemini', model: 'gemini-2.5-pro', label: 'gemini-2.5-pro', price: { input: 1.25, output: 10, currency: 'USD' } },
  { agentKind: 'gemini', model: 'gemini-2.5-flash', label: 'gemini-2.5-flash', price: { input: 0.3, output: 2.5, currency: 'USD' } },
];

const SPECS: Spec[] = [
  { title: 'ルーティングの見直し', kind: 'リファクタ', agentKind: 'claude', model: 'sonnet', state: 'conflict', cost: 0.46, files: ['src/router.ts', 'src/app.ts'], workMin: 35 },
  { title: '設定画面の保存ボタンが反応しない', kind: '不具合修正', agentKind: 'claude', model: 'sonnet', state: 'attention', cost: 0.18, files: ['src/settings.ts', 'tests/settings.test.ts'], workMin: 12 },
  { title: '検索結果のページ送りを追加', kind: '機能追加', agentKind: 'codex', model: 'gpt-5', state: 'waiting', cost: 0.31, files: ['src/search.ts'], workMin: 25 },
  { title: 'API クライアントのリトライ処理を整理', kind: 'リファクタ', agentKind: 'claude', model: 'opus', state: 'working', cost: 0.52, files: ['src/api/client.ts', 'src/api/retry.ts'], workMin: 40 },
  { title: 'README の導入手順を更新', kind: '調査', agentKind: 'gemini', model: 'gemini-2.5-pro', state: 'stopped', cost: 0.07, workMin: 8 },
  { title: 'ログイン画面の不具合を直す', kind: '不具合修正', agentKind: 'claude', model: 'sonnet', state: 'done', cost: 0.42, verify: 'passed', files: ['src/login.ts', 'tests/login.test.ts'], workMin: 18 },
  { title: '通知メールの文面を見直す', kind: '不具合修正', agentKind: 'claude', model: 'sonnet', state: 'done', cost: 0.85, verify: 'passed', files: ['src/mail.ts'], workMin: 30 },
  { title: '古い設定項目の削除', kind: 'リファクタ', agentKind: 'claude', model: 'opus', state: 'done', cost: 1.9, verify: 'failed', files: ['src/config.ts', 'src/legacy.ts', 'docs/config.md'], workMin: 55 },
  { title: '依存パッケージの更新調査', kind: '不具合修正', agentKind: 'claude', model: 'sonnet', state: 'done', cost: 0.12, verify: 'passed', files: ['package.json'], workMin: 6 },
  { title: '一括エクスポート機能（方針転換）', kind: '機能追加', agentKind: 'claude', model: 'sonnet', state: 'discarded', cost: 0.64, files: ['src/export.ts'], workMin: 22 },
];

/** 履歴（完了・Discard）の生成元: 種類×Agent×モデルごとの件数・平均費用。組合せで合格率と費用に差をつけ、種類ごとの推奨を変える */
const HISTORY_GROUPS: Array<{ kind: string; agentKind: string; model: string; pass: number; fail: number; discard: number; cost: number }> = [
  { kind: '不具合修正', agentKind: 'claude', model: 'sonnet', pass: 3, fail: 0, discard: 0, cost: 0.4 },
  { kind: '不具合修正', agentKind: 'claude', model: 'opus', pass: 4, fail: 0, discard: 0, cost: 1.6 },
  { kind: '不具合修正', agentKind: 'codex', model: 'gpt-5', pass: 3, fail: 1, discard: 0, cost: 0.9 },
  { kind: '不具合修正', agentKind: 'gemini', model: 'gemini-2.5-pro', pass: 2, fail: 1, discard: 1, cost: 0.3 },
  { kind: '機能追加', agentKind: 'claude', model: 'sonnet', pass: 2, fail: 2, discard: 0, cost: 0.6 },
  { kind: '機能追加', agentKind: 'claude', model: 'opus', pass: 4, fail: 0, discard: 0, cost: 2.1 },
  { kind: '機能追加', agentKind: 'codex', model: 'gpt-5', pass: 4, fail: 0, discard: 0, cost: 0.9 },
  { kind: '機能追加', agentKind: 'gemini', model: 'gemini-2.5-pro', pass: 3, fail: 1, discard: 0, cost: 0.7 },
  { kind: 'リファクタ', agentKind: 'claude', model: 'sonnet', pass: 2, fail: 2, discard: 0, cost: 0.8 },
  { kind: 'リファクタ', agentKind: 'claude', model: 'opus', pass: 4, fail: 0, discard: 0, cost: 2.0 },
  { kind: 'リファクタ', agentKind: 'codex', model: 'gpt-5', pass: 3, fail: 1, discard: 0, cost: 1.1 },
  { kind: 'リファクタ', agentKind: 'gemini', model: 'gemini-2.5-pro', pass: 4, fail: 0, discard: 0, cost: 0.5 },
];

const HISTORY_TITLES: Record<string, string[]> = {
  不具合修正: [
    'フォームの二重送信を防ぐ', '日付表示のずれを直す', 'ログアウト後の画面残りを直す', 'CSV 出力の文字化けを直す', '検索の空入力で落ちる不具合', 'タイムアウト時の再試行を直す',
    'プロフィール画像が更新されない', '一覧のソート順が戻る不具合', '長い題名がはみ出す表示崩れ', '通貨の丸め誤差を直す', 'セッション切れ後の無限読み込み', 'タイムゾーン違いで日付が前日になる',
    'パスワード再設定メールが届かない', '空のリストで集計が NaN になる', 'ファイル名の大文字小文字で保存に失敗', 'スクロール位置が復元されない',
  ],
  機能追加: [
    'ダークモードの切替を追加', 'CSV インポートを追加', '通知の既読管理を追加', 'ショートカット一覧を追加', 'エクスポート形式の選択を追加', '最近開いた項目の表示を追加',
    '一覧の絞り込み条件を保存', 'ドラッグでの並べ替えを追加', '多言語対応の下準備', 'タグ付け機能を追加', '変更履歴の表示を追加', '入力内容の下書き保存を追加',
    'コマンドパレットを追加', 'お気に入り登録を追加', '印刷用レイアウトを追加', '一括削除の取り消しを追加',
  ],
  リファクタ: [
    'ユーティリティ関数の整理', '型定義の重複を解消', 'ストアの分割', 'エラー処理の共通化', 'テストヘルパの切り出し', '設定読み込みの整理',
    'API 層の命名をそろえる', '未使用の export を削除', '日付処理を1か所に集約', 'ログ出力の形式を統一', 'フォーム検証の共通化', 'コンポーネントの props 整理',
    '定数ファイルの再編', '非同期処理を async/await に統一', 'ルート定義の分割', 'キャッシュ層の責務を整理',
  ],
};

function historySpecs(): Spec[] {
  const out: Spec[] = [];
  const seq: Record<string, number> = {};
  for (const g of HISTORY_GROUPS) {
    const outcomes: Array<'passed' | 'failed' | 'discard'> = [...Array<'passed'>(g.pass).fill('passed'), ...Array<'failed'>(g.fail).fill('failed'), ...Array<'discard'>(g.discard).fill('discard')];
    outcomes.forEach((o, j) => {
      const n = (seq[g.kind] = (seq[g.kind] ?? 0) + 1);
      const titles = HISTORY_TITLES[g.kind];
      // 費用は組合せの平均の ±15% に振る
      const cost = Math.round(g.cost * (j % 2 === 0 ? 1.15 : 0.85) * 100) / 100;
      out.push({
        title: titles[(n - 1) % titles.length],
        kind: g.kind,
        agentKind: g.agentKind,
        model: g.model,
        state: o === 'discard' ? 'discarded' : 'done',
        cost,
        verify: o === 'discard' ? 'notRun' : o,
        files: [`src/${g.kind === 'リファクタ' ? 'core' : 'features'}/item${n}.ts`],
        workMin: 8 + ((n * 7 + j * 3) % 40),
      });
    });
  }
  return out;
}

/** 定額 Agent の見本（既存の並びの末尾に足す）。2 件目は直近 5 時間内に上限へ当たった */
const SUBSCRIPTION_SPECS: Spec[] = [
  { title: 'ログ出力のレベル設定を追加', kind: '機能追加', ...DEMO_SUBSCRIPTION_AGENT, state: 'done', cost: 0.2, verify: 'passed', files: ['src/logger.ts'], workMin: 20, agoMin: 600 },
  { title: '一覧画面の並び替えを直す', kind: '不具合修正', ...DEMO_SUBSCRIPTION_AGENT, state: 'done', cost: 0.35, verify: 'passed', files: ['src/list.ts'], workMin: 50, agoMin: 180, limit: { hits: 1, waitMin: 42, hitAtMin: 30 } },
];

const ALL_SPECS: Spec[] = [...SPECS, ...historySpecs(), ...SUBSCRIPTION_SPECS];

/** 見本の擬似差分（実在しそうな 2 ファイルの小さな差分）。ファイル名に対応する内容が無ければ汎用の差分 */
const DEMO_DIFFS: Record<string, string> = {
  'src/settings.ts': "@@ -12,7 +12,9 @@ export function saveSettings(s: Settings) {\n   const next = normalize(s);\n-  store.set(next);\n+  if (!validate(next)) return false;\n+  store.set(next);\n+  notifyChanged(next);\n   return true;\n }",
  'tests/settings.test.ts': "@@ -4,3 +4,8 @@ describe('saveSettings', () => {\n   test('保存できる', () => {\n     expect(saveSettings(valid)).toBe(true);\n   });\n+  test('不正な値は保存しない', () => {\n+    expect(saveSettings(invalid)).toBe(false);\n+  });\n });",
  'src/search.ts': "@@ -20,6 +20,10 @@ export function search(q: string, page = 1) {\n-  return index.query(q);\n+  const all = index.query(q);\n+  const start = (page - 1) * PAGE_SIZE;\n+  return { items: all.slice(start, start + PAGE_SIZE), total: all.length };\n }",
  'src/api/client.ts': "@@ -30,8 +30,6 @@ export async function request(url: string) {\n-  for (let i = 0; i < 3; i++) {\n-    try { return await fetch(url); } catch { await sleep(200 * i); }\n-  }\n+  return withRetry(() => fetch(url));\n }",
  'src/api/retry.ts': "@@ -0,0 +1,8 @@\n+export async function withRetry<T>(fn: () => Promise<T>, times = 3): Promise<T> {\n+  let last: unknown;\n+  for (let i = 0; i < times; i++) {\n+    try { return await fn(); } catch (e) { last = e; await sleep(200 * i); }\n+  }\n+  throw last;\n+}",
};
/** 1 ファイルあたりの見本の変更行数。一覧の「+48 −12」（2 ファイル）はこの本文の実際の +/− 行数と一致させる */
export const DEMO_ADDED_PER_FILE = 24;
export const DEMO_DELETED_PER_FILE = 6;
/** 本文の + / − が見本の行数ちょうどになるよう、足りない分を同じ hunk の末尾の行で補う */
function fitDemoDiff(f: string, text: string): string {
  const lines = text.split('\n');
  const count = (c: string) => lines.filter((l) => l.startsWith(c)).length;
  const dels = Array.from({ length: Math.max(0, DEMO_DELETED_PER_FILE - count('-')) }, (_, i) => `-// ${f} 旧メモ ${i + 1}`);
  const adds = Array.from({ length: Math.max(0, DEMO_ADDED_PER_FILE - count('+')) }, (_, i) => `+// ${f} 追記 ${i + 1}`);
  return [...lines, ...dels, ...adds].join('\n');
}
const demoDiffOf = (files: string[]): Record<string, string> =>
  Object.fromEntries(files.map((f) => [f, fitDemoDiff(f, DEMO_DIFFS[f] ?? `@@ -1,3 +1,4 @@\n // ${f}\n export {};`)]));

const OUTPUT: Record<'attention' | 'waiting' | 'working', string[]> = {
  attention: ['> {title}', 'src/settings.ts を読み込みました', 'src/settings.ts を編集します。よろしいですか？ (y/n)'],
  waiting: ['> {title}', 'src/search.ts にページ送りを追加しました', '次の指示を待っています'],
  working: ['> {title}', 'src/api/client.ts を読み込みました', 'リトライ処理を共通化しています…'],
};

const demoCostOf = (s: Spec): { amount: number; currency: string } => ({ amount: s.cost ?? 0.1, currency: 'USD' });

function diffOf(files: string[]): DiffSummary {
  const bodies = demoDiffOf(files);
  const text = files.map((f) => `diff --git a/${f} b/${f}\n--- a/${f}\n+++ b/${f}\n${bodies[f]}\n`).join('');
  const count = (c: string) => files.reduce((n, f) => n + bodies[f].split('\n').filter((l) => l.startsWith(c)).length, 0);
  return { filesChanged: files.length, linesAdded: count('+'), linesDeleted: count('-'), files, statuses: Object.fromEntries(files.map((f) => [f, 'A'])), text }; // 見本の worktree では、どのファイルも main に無い新規
}

const demoIdOf = (i: number) => `demo-${String(i + 1).padStart(2, '0')}`;

/** 停止タスクの終了コードと最後の出力（見本） */
const STOPPED_EXIT = { code: 1, lastOutput: ['> README の導入手順を更新', 'npm install を実行しています…', 'npm ERR! code ENOTFOUND', 'Agent が終了コード 1 で終了しました'] };

function buildTasks(wsIds: string[], baseBranch: string, now: number): Task[] {
  return ALL_SPECS.map((s, i) => {
    const wsId = wsIds[i];
    // 先頭の見本タスク（SPECS）は直近、履歴は 2 時間おきに遡る
    const created = s.agoMin !== undefined ? now - s.agoMin * 60_000 : i < SPECS.length ? now - (SPECS.length - i) * 3_600_000 : now - (SPECS.length + (i - SPECS.length) * 2) * 3_600_000;
    const finished = created + s.workMin * 60_000;
    const iso = (ms: number) => new Date(ms).toISOString();
    const base: Task = {
      id: demoIdOf(i),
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
        // 定額は費用を持たず、単価から出した API 換算（参考）だけを持つ
        ...(s.agentKind === DEMO_SUBSCRIPTION_AGENT.agentKind && s.model === DEMO_SUBSCRIPTION_AGENT.model
          ? { cost: null, apiEquivalentCost: { amount: s.cost ?? 0, currency: 'USD' } }
          : { cost: { amount: s.cost ?? 0, currency: 'USD' } }),
        ...(s.limit ? { limitHits: s.limit.hits, limitWaitMs: s.limit.waitMin * 60_000 } : {}),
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
    if (s.state === 'discarded') {
      const diff = diffOf(s.files ?? []);
      const metrics: TaskMetrics = {
        durationMs: s.workMin * 60_000,
        extraPrompts: i % 3,
        verifyResult: 'notRun',
        verifyRuns: 0,
        outcome: 'abandoned',
        filesChanged: diff.filesChanged,
        linesAdded: diff.linesAdded,
        linesDeleted: diff.linesDeleted,
        tokens: { input: 12_000 + i * 1_000, output: 3_000, cacheRead: 40_000, cacheWrite: 5_000 },
        cost: { amount: s.cost ?? 0, currency: 'USD' },
      };
      return { ...base, status: 'discarded', finishedAt: iso(finished), discardedAt: iso(finished), lastDiff: diff, metrics };
    }
    if (s.state === 'conflict') return { ...base, status: 'conflict', conflictFiles: s.files ?? [], finalDiff: diffOf(s.files ?? []), demoCost: demoCostOf(s) };
    if (s.state === 'attention' || s.state === 'waiting' || s.state === 'working') {
      return { ...base, demoState: s.state, demoOutput: OUTPUT[s.state].map((l) => l.replace('{title}', s.title)), demoDiff: demoDiffOf(s.files ?? []), demoCost: demoCostOf(s), lastDiff: diffOf(s.files ?? []) };
    }
    return { ...base, demoCost: demoCostOf(s), ...(s.state === 'stopped' ? { demoExitCode: STOPPED_EXIT.code, demoLastOutput: STOPPED_EXIT.lastOutput } : {}) };
  });
}

export interface DemoLimitHit { agentKind: string; model: string; taskId: string; hitAt: string; resetsAt: string }

/** 上限ヒットのあるタスクから、直近 5 時間のヒット時刻と resetsAt を now 基準で再現する */
function demoLimitHits(now: number): DemoLimitHit[] {
  const out: DemoLimitHit[] = [];
  ALL_SPECS.forEach((s, i) => {
    if (!s.limit || s.agoMin === undefined) return;
    const hit = now - s.agoMin * 60_000 + s.limit.hitAtMin * 60_000;
    out.push({ agentKind: s.agentKind, model: s.model, taskId: demoIdOf(i), hitAt: new Date(hit).toISOString(), resetsAt: new Date(hit + s.limit.waitMin * 60_000).toISOString() });
  });
  return out.filter((h) => now - Date.parse(h.hitAt) <= 5 * 3_600_000);
}

export interface LineupDemo {
  repo: string;
  /** 定額 Agent の上限ヒットの見本（now 基準の相対時刻。loadLineupDemo の now で固定できる） */
  limitHits: DemoLimitHit[];
  /** タスクを保存した一時のユーザー設定フォルダ（WORKBENCH_CONFIG_DIR に使う） */
  configDir: string;
  tasks: Task[];
  /** 見本としての状態。要対応・入力待ち・作業中は生きたエージェントが要るため、demoState に保存し、生きたエージェントが無いときの一覧の状態に使う */
  stateOf(id: string): DemoState;
  /** Terminal に渡す環境。ホスト名・ユーザー名を出さないプロンプト */
  terminalEnv: { PS1: string };
  /** タスク id → 一時フォルダ上の worktree（実在する Workspace） */
  workspaces: Record<string, { id: string; path: string }>;
}

export function loadLineupDemo(o: { env?: Record<string, string | undefined>; dev: boolean; baseDir?: string; now?: number }): LineupDemo | null {
  if (!demoEnabled(o.env ?? process.env, o.dev)) return null;
  const root = realpathSync(mkdtempSync(join(o.baseDir ?? tmpdir(), 'lineup-demo-')));
  const repo = join(root, 'demo-repo');
  const configDir = join(root, 'config');
  mkdirSync(repo);
  mkdirSync(configDir);
  const git = (...a: string[]) => execFileSync('git', ['-c', 'user.email=demo@example.com', '-c', 'user.name=demo', ...a], { cwd: repo, stdio: 'ignore' });
  git('init', '-q', '-b', 'main');
  writeFileSync(join(repo, 'README.md'), '# Lineup 見本\n');
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ models: DEMO_MODELS, maxConcurrentTasks: 6 }, null, 2) + '\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'init');
  // 見本の設定は見本の configDir の承認記録に入れて承認済みにする（実設定のユーザー設定フォルダには書かない）
  const trust = new ConfigTrust(repo, configDir);
  trust.approve(trust.status().hash ?? '');
  // タスクごとの worktree（一時フォルダ内。リポジトリ本体の作業ツリーは変えない）
  const wsRoot = join(root, 'worktrees');
  mkdirSync(wsRoot);
  const workspaces: LineupDemo['workspaces'] = {};
  const wsIds = ALL_SPECS.map((s, i) => {
    const id = demoIdOf(i);
    const path = join(wsRoot, id);
    // 履歴（完了・Discard）は 30 件超で git の状態取得が遅くなるため、git worktree にせず同じ配置の通常フォルダにする
    if (s.state === 'done' || s.state === 'discarded') {
      mkdirSync(path);
      writeFileSync(join(path, 'README.md'), '# Lineup 見本\n');
    } else git('worktree', 'add', '-q', '-b', `demo/${id}`, path);
    for (const f of s.files ?? []) {
      const file = join(path, f);
      mkdirSync(dirname(file), { recursive: true });
      // 競合のタスクも、まずはタスク側の変更を普通に commit する（競合の印は下で本物の merge が付ける）
      writeFileSync(file, s.state === 'conflict' ? `// ${s.title} の変更（タスク側）\n` : `// ${f}\n// ${s.title}\nexport {};\n`);
    }
    // worktree には変更を commit しておく（作業ツリーは clean。Base との差分として見える）
    if (s.state !== 'done' && s.state !== 'discarded' && s.files?.length) {
      const wgit = (...a: string[]) => execFileSync('git', ['-c', 'user.email=demo@example.com', '-c', 'user.name=demo', ...a], { cwd: path, stdio: 'ignore' });
      wgit('add', '-A');
      wgit('commit', '-q', '-m', s.title);
    }
    workspaces[id] = { id: workspaceId(path), path };
    return workspaces[id].id;
  });
  // 競合のタスク: main 側に同じファイルを別の内容で commit し、タスクの worktree で本物の git merge を競合のまま止める
  // （HEAD＝タスク側、main＝base 側。MERGE_HEAD があるので、Workspace で直して Stage・Commit すると Merge を確定できる）
  // main の作業ツリーは変えないため、base 側の変更は一時の worktree・一時のブランチで作り、取り込み後に片付ける
  ALL_SPECS.forEach((s, i) => {
    if (s.state !== 'conflict' || !s.files?.length) return;
    const id = demoIdOf(i);
    const wsPath = workspaces[id].path;
    const tmpBase = join(wsRoot, `base-${id}`);
    const branch = `demo-base/${id}`;
    git('worktree', 'add', '-q', '-b', branch, tmpBase, 'main');
    const bgit = (...a: string[]) => execFileSync('git', ['-c', 'user.email=demo@example.com', '-c', 'user.name=demo', ...a], { cwd: tmpBase, stdio: 'ignore' });
    for (const f of s.files) {
      mkdirSync(dirname(join(tmpBase, f)), { recursive: true });
      writeFileSync(join(tmpBase, f), `// base 側の ${f}\n`);
    }
    bgit('add', '-A');
    bgit('commit', '-q', '-m', `base: ${s.title}`);
    git('worktree', 'remove', '--force', tmpBase);
    try {
      execFileSync('git', ['-c', 'user.email=demo@example.com', '-c', 'user.name=demo', 'merge', '--no-edit', branch], { cwd: wsPath, stdio: 'ignore' });
    } catch {
      /* 競合で止まるのが目的（MERGE_HEAD と印が残る） */
    }
    git('branch', '-D', branch);
    // 印の札は、取り込む側の名前（main）にそろえる
    for (const f of s.files) {
      const file = join(wsPath, f);
      writeFileSync(file, readFileSync(file, 'utf8').replace(`>>>>>>> ${branch}`, '>>>>>>> main'));
    }
  });
  const now = o.now ?? Date.now();
  const tasks = buildTasks(wsIds, 'main', now);
  const store = new TaskStore(repo, configDir);
  for (const t of tasks) store.save(t);
  const states = new Map(ALL_SPECS.map((s, i) => [tasks[i].id, s.state]));
  return { repo, configDir, tasks, limitHits: demoLimitHits(now), terminalEnv: { PS1: '$ ' }, workspaces, stateOf: (id) => states.get(id) ?? 'stopped' };
}

/** 見本データの Agents 検出結果。Claude Code・Codex CLI・Gemini CLI を「使える」にする（実機の PATH に依らない） */
const DEMO_AVAILABLE = new Set(['claude', 'codex', 'gemini']);
export function demoAgentDetections(kinds: Array<{ id: string; label: string; command: string }>): AgentDetection[] {
  return kinds.map((k) => {
    const ok = DEMO_AVAILABLE.has(k.id);
    return {
      id: k.id, label: k.label, command: k.command,
      path: ok ? `/usr/local/bin/${k.command}` : null,
      version: ok ? '1.0.0' : null,
      status: ok ? 'available' : 'not-installed',
      statusLabel: ok ? '使える' : '未導入',
      installCommand: null,
    };
  });
}
