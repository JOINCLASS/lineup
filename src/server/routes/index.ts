// HTTP / WebSocket ルートの定義。Fastify への登録と GET /api の一覧は、ここから生成する。
import { basename } from 'node:path';
import { checkTaskModel, effectiveModels } from '../../shared/models';
import type { WebSocket } from 'ws';
import type { PtyGroup } from '../pty';
import type { Agents } from '../agents';
import type { EventHub } from '../events';
import { AgentError } from '../agents';
import type { AgentKind } from '../config';
import { git } from '../git';
import { conflictFileDetails, conflictMarkerFiles } from '../conflictMarkers';
import { demoAgentDetections } from '../lineupDemo';
import { detectAgents,refreshPathFromLoginShell, searchedPlaces } from '../agentDetect';
import { homedir } from 'node:os';
import { createFile, deleteFile, deleteFolder, folderSummary, listTree, PathError, renameFile, readFileVersioned, readImageDataUrl, writeFile } from '../files';
import { applyReplace, previewReplace, type ReplaceTarget } from '../replace';
import { listFiles, search as searchWorkspace } from '../search';
import { changes, resolveBaseBranch, type Workspaces } from '../workspaces';
import { withRepo } from '../repoMutex';
import type { Terminals } from '../terminals';
import { readSetupCommands } from '../config';
import { applyHunk, changedEntries, commit, diff as gitDiff, diffStat, merge, stage, unstage } from '../gitOps';
import { capabilities, createPr, push } from '../gitRemote';
import { normalizeSetupCommands, type ConfigTrust } from '../configTrust';
import type { SetupRunner } from '../setup';
import { addExtraModel, persistEnabled, setPersistEnabled, writeMaxConcurrentTasks } from '../tokenStore';
import { resolveBilling, type TaskConfig } from '../taskConfig';
import { resolveModelPrice, withDefaultPrice } from '../../shared/defaultPricing';
import { TaskError, taskSession, type TaskManager } from '../taskManager';
import type { TaskStore } from '../taskStore';
import { aggregateOverall, filterByPeriod, statsRowsFor } from '../statsAggregate';
import { computeRecentLimits, computeTaskUsage } from '../tokenUsage';
import { buildExportRows, computeRepoId } from '../stats-export';
import { getInstallId } from '../installId';
import { recommend, recommendSubscription } from '../statsRecommend';
import { compareTasks, deriveTaskState, taskElapsedMs, taskWaitMs, taskWorkMs, verifyOf, type ModelPrice, type Task, type TaskState, type VerifyFreshness } from '../../shared/task';
import { s as d, toJsonSchema, validate, type Def, type JsonSchema } from '../schema';

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status = 400,
    /** エラー本文に足す追加フィールド（例: 409 の running） */
    readonly extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/** JSON 以外の本文を返すルートの戻り値（Content-Type 付き） */
export class RawBody {
  constructor(readonly contentType: string, readonly body: string) {}
}

export interface Services {
  repo: string;
  workspaces: Workspaces;
  agents: Agents;
  events: EventHub;
  /** エージェントと端末の PTY（終了時にまとめて片付ける） */
  ptys: PtyGroup;
  /** Workspaceごとの端末（出力バッファ付き） */
  terminals: Terminals;
  /** タスク管理と保存 */
  tasks: TaskManager;
  taskStore: TaskStore;
  kinds: AgentKind[];
  warnings: string[];
  /** リポジトリ設定の承認（未指定なら承認検査なし） */
  trust?: ConfigTrust;
  /** Workspace作成後の準備コマンド（承認済みのみ実行） */
  setup: SetupRunner;
  /** アプリ設定（settings.json とトークン）の置き場。未指定なら設定 API は 400 */
  settingsDir?: string;
  /** タスク設定（承認済みの models 等＋画面で変えた上限） */
  taskConfig: () => TaskConfig;
  /** 設定ファイルの現状に合わせて kinds を入れ替える */
  refreshKinds: () => void;
  /** リポジトリ設定（baseBranch・setup）を使ってよいか。未承認なら false */
  trusted: () => boolean;
  /** 未承認の Agent 定義なら拒否の理由 */
  unapprovedAgent?: (id: string) => string | undefined;
}

export interface Ctx {
  svc: Services;
  params: Record<string, string>;
  query: Record<string, string | undefined>;
  body: Record<string, unknown>;
}

export interface HttpRoute {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  description: string;
  /** 引数名 → 説明（パス・クエリ・ボディをまとめて記す） */
  params: Record<string, string>;
  /** 入力検証の定義（query・body）。検証と GET /api の JSON Schema は、ここから作る */
  input?: { query?: Def; body?: Def };
  handler: (ctx: Ctx) => Promise<unknown> | unknown;
}

export interface WsRoute {
  method: 'WS';
  path: string;
  description: string;
  params: Record<string, string>;
  handler: (socket: WebSocket, ctx: Ctx) => Promise<void> | void;
}

export type Route = HttpRoute | WsRoute;

const str = (v: unknown, name: string): string => {
  if (typeof v !== 'string' || v === '') throw new HttpError(`${name} が必要`);
  return v;
};

const strings = (v: unknown, name: string): string[] => {
  if (!Array.isArray(v) || v.length === 0 || v.some((x) => typeof x !== 'string')) throw new HttpError(`${name} は文字列の配列が必要`);
  return v as string[];
};

function relay(socket: WebSocket, onInput: (d: string) => void, onResize: (c: number, r: number) => void) {
  socket.on('message', (raw) => {
    try {
      const m = JSON.parse(raw.toString());
      if (m.type === 'input' && typeof m.data === 'string') onInput(m.data);
      else if (m.type === 'resize') onResize(Number(m.cols), Number(m.rows));
    } catch {
      /* 不正なメッセージは無視 */
    }
  });
}

/** Terminal へのユーザー入力から、Enter で確定した空でない行を数える（バックスペースと ESC 列は無視） */
class LineCounter {
  private len = 0;
  constructor(private readonly onLine: () => unknown) {}
  feed(data: string): void {
    // eslint-disable-next-line no-control-regex
    for (const ch of data.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b[O\]]?./g, '')) {
      if (ch === '\r' || ch === '\n') {
        if (this.len > 0) this.onLine();
        this.len = 0;
      } else if (ch === '\x7f' || ch === '\b') this.len = Math.max(0, this.len - 1);
      else if (ch.trim() !== '' && ch >= ' ') this.len++;
    }
  }
}

export function defineRoutes(): Route[] {
  const routes: Route[] = [];
  const get = (path: string, description: string, params: HttpRoute['params'], handler: HttpRoute['handler']) =>
    routes.push({ method: 'GET', path, description, params, handler });
  const send = (method: 'POST' | 'PUT' | 'PATCH' | 'DELETE') => (path: string, description: string, params: HttpRoute['params'], handler: HttpRoute['handler']) =>
    routes.push({ method, path, description, params, handler });
  const post = send('POST');
  const put = send('PUT');
  const patch = send('PATCH');
  const del = send('DELETE');

  get('/api', 'API の一覧（パス・メソッド・引数・説明・引数の JSON Schema）を返す', {}, () => ({
    name: 'Lineup',
    routes: routes.map((r) => {
      if (r.method === 'WS') return { method: r.method, path: r.path, description: r.description, params: r.params, schema: { path: pathSchema(r.path) } };
      const { handler: _h, input, ...rest } = r;
      return { ...rest, schema: schemaOf(r.path, input) };
    }),
  }));
  get('/api/repo', '開いているリポジトリの名前・パス・現在のブランチ・設定の警告', {}, async ({ svc }) => {
    const all = await svc.workspaces.list();
    // 開いたリポジトリ自身のWorkspace（リンク worktree を開いた場合はメインと異なる）のブランチを出す
    const main = all.find((w) => w.path === svc.repo) ?? all[0];
    return { name: basename(svc.repo), path: svc.repo, branch: main.branch, warnings: svc.warnings, setupCommands: readSetupCommands(svc.repo) };
  });
  get('/api/repo/branches', 'ローカルブランチの一覧と現在のブランチ', {}, async ({ svc }) => {
    const out = await git(svc.repo, ['for-each-ref', '--format=%(refname:short)', 'refs/heads']);
    const current = (await git(svc.repo, ['symbolic-ref', '--quiet', '--short', 'HEAD']).catch(() => '')).trim();
    return { branches: out.split('\n').filter(Boolean), current };
  });
  get('/api/workspaces', 'Workspace（worktree）の一覧', {}, ({ svc }) => svc.workspaces.list());
  post(
    '/api/workspaces',
    'Workspaceを作成する（新規または既存ブランチ）。準備コマンドは承認済みの内容だけ作成後に実行し、未承認なら setup.state=pending（承認待ち）を返す',
    {
      branch: 'body: ブランチ名',
      baseBranch: 'body: 元ブランチ（任意。既定はリポジトリの現在ブランチ）',
      autoNumber: 'body: true なら branch を短い名前として、空いている名前（name, name-2, ...）をロック内で採番して作成する（任意）',
      setupCommands: 'body: 準備コマンド（任意。複数行。省略時はリポジトリ設定の値。未承認なら実行しない）',
    },
    async ({ svc, body }) => {
      const base = body.baseBranch === undefined || body.baseBranch === '' ? undefined : str(body.baseBranch, 'baseBranch');
      if (body.setupCommands !== undefined && typeof body.setupCommands !== 'string') throw new HttpError('setupCommands は文字列');
      const commands = typeof body.setupCommands === 'string' ? normalizeSetupCommands(body.setupCommands) : readSetupCommands(svc.repo); // 未承認でも内容は承認画面に出す。実行は SetupRunner が承認を確認する
      const ws = body.autoNumber === true ? await svc.workspaces.createNumbered(str(body.branch, 'branch'), base) : await svc.workspaces.create(str(body.branch, 'branch'), base);
      const setup = svc.setup.submit(ws.id, ws.path, commands);
      await svc.events.sync();
      svc.events.emit({ type: 'workspace-added', data: { id: ws.id } });
      return { ...ws, setup };
    },
  );
  get('/api/workspaces/:id/setup', '準備コマンドの状態・成否・出力', { id: 'path: Workspace ID' }, async ({ svc, params }) => {
    await svc.workspaces.get(params.id);
    return svc.setup.get(params.id);
  });
  post(
    '/api/workspaces/:id/setup/approve',
    '承認待ちの準備コマンドを承認して実行する（hash が承認待ちの内容と違えば 409）',
    { id: 'path: Workspace ID', hash: 'body: GET /setup で見たハッシュ' },
    async ({ svc, params, body }) => {
      const ws = await svc.workspaces.get(params.id);
      const r = typeof body.hash === 'string' ? svc.setup.approve(ws.id, ws.path, body.hash) : null;
      if (!r) throw new HttpError('承認待ちが無いか内容が変わった。再読み込みして確認する', 409);
      return r;
    },
  );
  del(
    '/api/workspaces/:id',
    'Workspaceを削除する（未コミット変更・メインは拒否。稼働中のエージェント・端末があれば 409 で一覧を返し、force=stop で止めてから削除）',
    { id: 'path: Workspace ID', force: 'query: stop で稼働中のエージェント・端末を止めてから削除' },
    async ({ svc, params, query }) => {
    if (query.force !== undefined && query.force !== 'stop') throw new HttpError('force は stop のみ');
    const ws = await svc.workspaces.get(params.id);
    if (ws.isMain) throw new HttpError('メインのWorkspaceは削除できない');
    const agents = svc.agents.list(ws.id).filter((a) => a.status !== 'exited');
    const terminals = svc.ptys.liveOf(ws.id).filter((p) => p.kind === 'terminal');
    if (agents.length || terminals.length) {
      if (query.force !== 'stop') {
        throw new HttpError(`稼働中のエージェント ${agents.length} 件・端末 ${terminals.length} 件がある`, 409, { running: { agents, terminals } });
      }
      // 先に削除可否を確かめる。不可なら端末を止めずにエラーを返す
      await svc.workspaces.checkRemovable(ws.id);
      await svc.ptys.killWorkspace(ws.id);
    }
    await svc.workspaces.remove(params.id);
    await svc.events.sync();
    svc.events.emit({ type: 'workspace-removed', data: { id: params.id } });
    return { ok: true };
    },
  );
  get('/api/workspaces/:id/terminals', 'Workspaceの端末一覧', { id: 'path: Workspace ID' }, async ({ svc, params }) => {
    await svc.workspaces.get(params.id);
    return svc.terminals.list(params.id);
  });
  post('/api/workspaces/:id/terminals', '端末を追加する', { id: 'path: Workspace ID' }, async ({ svc, params }) => {
    const ws = await svc.workspaces.get(params.id);
    return svc.terminals.create(ws.id, ws.path);
  });
  del('/api/workspaces/:id/terminals/:tid', '端末を個別に閉じる', { id: 'path: Workspace ID', tid: 'path: 端末 ID' }, ({ svc, params }) => {
    if (!svc.terminals.close(params.id, params.tid)) throw new HttpError('端末が見つからない', 404);
    return { ok: true };
  });
  get('/api/workspaces/:id/tree', 'ディレクトリ直下の一覧', { id: 'path: Workspace ID', path: 'query: 相対パス（既定はルート）' }, async ({ svc, params, query }) =>
    withIgnored((await svc.workspaces.get(params.id)).path, await listTree((await svc.workspaces.get(params.id)).path, query.path ?? '')),
  );
  get('/api/workspaces/:id/file', 'ファイルを読む', { id: 'path: Workspace ID', path: 'query: 相対パス', encoding: 'query: dataurl なら画像（png・jpg・gif・webp）を data URL の content で返す' }, async ({ svc, params, query }) => {
    const root = (await svc.workspaces.get(params.id)).path;
    const path = str(query.path, 'path');
    if (query.encoding === 'dataurl') return { path, content: await readImageDataUrl(root, path) };
    return { path, ...(await readFileVersioned(root, path)) };
  });
  put('/api/workspaces/:id/file', 'ファイルを書く', { id: 'path: Workspace ID', path: 'body: 相対パス', content: 'body: 内容', baseVersion: 'body: 読んだときの版（違えば 409 で保存しない。省略時は検査しない）' }, async ({ svc, params, body }) => {
    const baseVersion = typeof body.baseVersion === 'string' ? body.baseVersion : undefined;
    const version = await writeFile((await svc.workspaces.get(params.id)).path, str(body.path, 'path'), String(body.content ?? ''), baseVersion);
    return { ok: true, version };
  });
  post('/api/workspaces/:id/file/create', 'ファイルを新規作成する（既存パスは 409）', { id: 'path: Workspace ID', path: 'body: 相対パス', content: 'body: 内容（任意）' }, async ({ svc, params, body }) => {
    const root = (await svc.workspaces.get(params.id)).path;
    const path = str(body.path, 'path');
    await withRepo(root, () => createFile(root, path, String(body.content ?? '')));
    return { ok: true };
  });
  del('/api/workspaces/:id/file', 'ファイルを削除する', { id: 'path: Workspace ID', path: 'query: 相対パス' }, async ({ svc, params, query }) => {
    const root = (await svc.workspaces.get(params.id)).path;
    const path = str(query.path, 'path');
    await withRepo(root, () => deleteFile(root, path));
    return { ok: true };
  });
  post('/api/workspaces/:id/file/rename', 'ファイルの名前を変える（同名が在れば 409）', { id: 'path: Workspace ID', from: 'body: 元の相対パス', to: 'body: 新しい相対パス' }, async ({ svc, params, body }) => {
    const root = (await svc.workspaces.get(params.id)).path;
    const from = str(body.from, 'from');
    const to = str(body.to, 'to');
    await withRepo(root, () => renameFile(root, from, to));
    return { ok: true };
  });
  get('/api/workspaces/:id/folder', 'フォルダの中身の数（再帰的なファイル数・フォルダ数。削除前の確認用）', { id: 'path: Workspace ID', path: 'query: 相対パス' }, async ({ svc, params, query }) =>
    folderSummary((await svc.workspaces.get(params.id)).path, str(query.path, 'path')),
  );
  del('/api/workspaces/:id/folder', 'フォルダを中身ごと削除する', { id: 'path: Workspace ID', path: 'query: 相対パス' }, async ({ svc, params, query }) => {
    const root = (await svc.workspaces.get(params.id)).path;
    const path = str(query.path, 'path');
    await withRepo(root, () => deleteFolder(root, path));
    return { ok: true };
  });
  get('/api/workspaces/:id/search', '全体検索（ripgrep があれば使い、無ければ git grep。最大 500 件）', { id: 'path: Workspace ID', q: 'query: 検索語（固定文字列）', case: 'query: true で大文字小文字を区別（既定 false）' }, async ({ svc, params, query }) =>
    searchWorkspace((await svc.workspaces.get(params.id)).path, str(query.q, 'q'), query.case === 'true'),
  );
  post('/api/workspaces/:id/replace/preview', '一括置換のプレビュー（ファイルは変えない）。置換前後の行と各ファイルの版を返す。検索と同じ上限で、超過時は truncated: true', { id: 'path: Workspace ID', q: 'body: 検索語（固定文字列）', replace: 'body: 置換語', case: 'body: 大文字小文字を区別（既定 false）' }, async ({ svc, params, body }) =>
    previewReplace((await svc.workspaces.get(params.id)).path, str(body.q, 'q'), String(body.replace ?? ''), body.case === true),
  );
  post('/api/workspaces/:id/replace/apply', '一括置換の適用。files は {path, version, lines?}。版が違うファイルは書かず status 409 で個別に返す（全ファイルが 409 のときは HTTP も 409）', { id: 'path: Workspace ID', q: 'body: 検索語', replace: 'body: 置換語', case: 'body: 大文字小文字を区別', files: 'body: [{path, version, lines?: 行番号の配列}]' }, async ({ svc, params, body }) => {
    const root = (await svc.workspaces.get(params.id)).path;
    const targets = body.files as ReplaceTarget[];
    const results = await withRepo(root, () => applyReplace(root, str(body.q, 'q'), String(body.replace ?? ''), body.case === true, targets));
    if (results.length > 0 && results.every((r) => r.status === 409)) throw new HttpError('すべてのファイルの版が一致しない', 409, { results });
    return { results };
  });
  get('/api/workspaces/:id/files', 'ファイル一覧（.git と git 管理外の無視対象を除く）', { id: 'path: Workspace ID' }, async ({ svc, params }) => ({
    files: await listFiles((await svc.workspaces.get(params.id)).path),
  }));
  get('/api/workspaces/:id/changes', '変更ファイル一覧（git status 相当）。base 指定でその merge-base からの変更（commit 済み・未 commit・未追跡。札は A/D/R/M）', { id: 'path: Workspace ID', base: 'query: 比較元ブランチ（任意）' }, async ({ svc, params, query }) => {
    const path = (await svc.workspaces.get(params.id)).path;
    if (query.base === undefined) return changes(path);
    return (await changedEntries(path, query.base)).map((e) => ({ ...e, staged: false }));
  });
  get(
    '/api/workspaces/:id/diff',
    'path 指定: 1ファイルの HEAD と作業ツリーの内容。path 省略: 未コミットを含む unified diff（base 指定でその merge-base からの差分。大きい場合は省略を明示）',
    { id: 'path: Workspace ID', path: 'query: 相対パス（任意）', base: 'query: 比較元ブランチ（任意）', conflict: 'query: 1 なら競合の Diff（path と base 指定時。左 = base の最新、右 = タスクのブランチ）', scope: 'query: staged | unstaged（任意。index 基準の差分）' },
    async ({ svc, params, query }) =>
      query.path !== undefined
        ? svc.workspaces.diff(params.id, str(query.path, 'path'), query.base, query.conflict === '1')
        : gitDiff((await svc.workspaces.get(params.id)).path, {
            base: query.base,
            scope: query.scope === 'staged' || query.scope === 'unstaged' ? query.scope : undefined,
          }),
  );
  post(
    '/api/workspaces/:id/stage',
    '変更ファイルを stage する（リポジトリ内・.git 以外のみ）',
    { id: 'path: Workspace ID', files: 'body: 相対パスの配列' },
    async ({ svc, params, body }) => {
      await stage((await svc.workspaces.get(params.id)).path, strings(body.files, 'files'));
      return { ok: true };
    },
  );
  post('/api/workspaces/:id/unstage', 'stage を取り消す', { id: 'path: Workspace ID', files: 'body: 相対パスの配列' }, async ({ svc, params, body }) => {
    await unstage((await svc.workspaces.get(params.id)).path, strings(body.files, 'files'));
    return { ok: true };
  });
  post(
    '/api/workspaces/:id/hunk',
    '差分の 1 hunk だけを stage / unstage する（git apply --cached。unstage は -R）。patch は diff API の 1 ファイル分のヘッダー + hunk 本文。untracked・バイナリは 400',
    { id: 'path: Workspace ID', path: 'body: 相対パス', patch: 'body: hunk のパッチ本文', op: "body: 'stage' | 'unstage'" },
    async ({ svc, params, body }) => {
      await applyHunk((await svc.workspaces.get(params.id)).path, str(body.path, 'path'), str(body.patch, 'patch'), body.op as 'stage' | 'unstage' | 'discard');
      return { ok: true };
    },
  );
  post(
    '/api/workspaces/:id/commit',
    'stage 済みの変更を commit する（メッセージが空なら 400）',
    { id: 'path: Workspace ID', message: 'body: コミットメッセージ' },
    async ({ svc, params, body }) => {
      await commit((await svc.workspaces.get(params.id)).path, typeof body.message === 'string' ? body.message : '');
      return { ok: true };
    },
  );
  post(
    '/api/workspaces/:id/merge',
    'このWorkspaceのブランチを元ブランチ（メインWorkspace）へ merge する。衝突時は中止して 409 と衝突ファイル一覧を返す',
    { id: 'path: Workspace ID', mode: 'body: ff | merge（既定 ff）', acknowledgeUnverified: 'body: タスクの Workspace で検証が不合格・未実行・古くても Merge する了承（任意）' },
    async ({ svc, params, body }) => {
      const ws = await svc.workspaces.get(params.id);
      if (ws.isMain) throw new HttpError('メインのWorkspaceは merge できない');
      // タスクの Workspace はタスクの Merge（条件・後片付け）をそのまま呼ぶ
      const owner = svc.taskStore.list().find((t) => t.workspaceId === ws.id && (t.status === 'active' || t.status === 'conflict'));
      if (owner) return task(async () => view(svc, await svc.tasks.mergeTask(owner.id, { acknowledgeUnverified: body.acknowledgeUnverified === true, refuseWhileWorking: true, ...(body.mode === 'ff' || body.mode === 'merge' ? { mode: body.mode } : {}) })));
      const main = (await svc.workspaces.list()).find((w) => w.isMain);
      if (!main) throw new HttpError('メインWorkspaceが見つからない', 404);
      const mode = body.mode === undefined ? 'ff' : body.mode;
      if (mode !== 'ff' && mode !== 'merge') throw new HttpError('mode は ff か merge');
      // merge 先（メインWorkspaceの現在ブランチ）がWorkspaceの元ブランチと違うと、意図しないブランチへ取り込んでしまう。
      // baseBranch は記録された元ブランチ。未記録の既存Workspaceは既定ブランチ（設定 → main）で代替されている
      const current = main.detached ? '(detached HEAD)' : main.branch;
      if (main.detached || main.branch !== ws.baseBranch) {
        throw new HttpError(
          `メインWorkspaceの現在ブランチ ${current} が、このWorkspaceの元ブランチ ${ws.baseBranch} と違うため merge できない`,
          409,
          { currentBranch: current, baseBranch: ws.baseBranch },
        );
      }
      const res = await merge(main.path, ws.branch, mode);
      if (!res.ok) throw new HttpError(res.reason, 409, { conflicts: res.conflicts });
      return res;
    },
  );
  get('/api/workspaces/:id/capabilities', 'push・PR が使えるか（remote の有無と gh の有無）', { id: 'path: Workspace ID' }, async ({ svc, params }) =>
    capabilities((await svc.workspaces.get(params.id)).path),
  );
  post(
    '/api/workspaces/:id/push',
    '現在のブランチを push する。confirm: true が必須',
    { id: 'path: Workspace ID', confirm: 'body: true（必須）', remote: 'body: リモート名（既定 origin）' },
    async ({ svc, params, body }) => ({
      output: await push((await svc.workspaces.get(params.id)).path, {
        confirm: body.confirm === true,
        remote: typeof body.remote === 'string' ? body.remote : undefined,
      }),
    }),
  );
  post(
    '/api/workspaces/:id/pr',
    'gh で PR を作成する。confirm: true が必須。base の既定は元ブランチ',
    { id: 'path: Workspace ID', confirm: 'body: true（必須）', title: 'body: タイトル', body: 'body: 本文（任意）', base: 'body: base ブランチ（任意）' },
    async ({ svc, params, body }) => {
      const ws = await svc.workspaces.get(params.id);
      const base = typeof body.base === 'string' ? body.base : await resolveBaseBranch(svc.repo, ws.branch, svc.trusted());
      const url = await withRepo(ws.path, () =>
        createPr(ws.path, {
          confirm: body.confirm === true,
          title: typeof body.title === 'string' ? body.title : '',
          body: typeof body.body === 'string' ? body.body : undefined,
          base,
        }),
      );
      return { url };
    },
  );
  get('/api/agent-kinds', 'エージェント種別の一覧（installed は PATH の有無。未承認の設定の種別は含まない）', {}, ({ svc }) => {
    svc.refreshKinds();
    // 見本（LINEUP_DEMO_AGENTS）では /api/agents/status と同じ検出結果に揃える
    if (process.env.LINEUP_DEMO_AGENTS === '1') {
      const det = demoAgentDetections(svc.kinds);
      return svc.kinds.map((k) => ({ ...k, installed: det.find((x) => x.id === k.id)?.status !== 'not-installed' }));
    }
    return svc.kinds;
  });
  // LINEUP_DEMO の開発モードだけ、検出結果を見本（3種が使える）にする。実データの経路は変えない
  const detect = (kinds: Parameters<typeof detectAgents>[0]) => (process.env.LINEUP_DEMO_AGENTS === '1' ? Promise.resolve(demoAgentDetections(kinds)) : detectAgents(kinds));
  // status と rescan で同じ形。recentLimits は種別ごとの直近 5 時間の最新上限ヒット（取れない種別・ヒット無しは含めない）
  const agentsStatusBody = async (svc: Services) => ({
    agents: await detect(svc.kinds),
    searched: searchedPlaces(process.env.PATH ?? '', process.env.HOME || homedir()),
    recentLimits: await computeRecentLimits({ agentKinds: svc.kinds.map((k) => k.id), workdirs: [svc.repo], nowMs: Date.now() }),
  });
  get('/api/agents/status','各 Agent の場所・版（--version は3秒で打ち切り）・状態（使える／未導入／ログインが必要／不明）・導入コマンド例', {}, async ({ svc }) => {
    svc.refreshKinds();
    return agentsStatusBody(svc);
  });
  post('/api/agents/rescan', 'ログインシェルから PATH を取り直して Agent を再検出する（結果は /api/agents/status と同じ形）', {}, async ({ svc }) => {
    await refreshPathFromLoginShell();
    svc.refreshKinds();
    return agentsStatusBody(svc);
  });
  get('/api/config-trust', 'workbench.config.json の承認状態・内容・SHA-256', {}, ({ svc }) =>
    svc.trust?.status() ?? { required: false, approved: true, hash: null, content: null, agents: [], setupCommands: null, previousContent: null },
  );
  post('/api/config-trust', 'workbench.config.json を承認する（hash が現在の設定と違えば 409）', { hash: 'body: GET で見たハッシュ' }, ({ svc, body }) => {
    if (!svc.trust) throw new HttpError('承認は不要', 400);
    if (typeof body.hash !== 'string' || !svc.trust.approve(body.hash)) throw new HttpError('設定が変わったか承認不要。再読み込みして内容を確認する', 409);
    svc.refreshKinds();
    return svc.trust.status();
  });
  get('/api/settings', 'アプリ設定（トークンを保存するか。トークン自体は返さない）', {}, ({ svc }) => ({
    persistToken: svc.settingsDir ? persistEnabled(svc.settingsDir) : true,
  }));
  put('/api/settings', 'アプリ設定を更新する（persistToken=false で保存済みトークンを削除）', { persistToken: 'body: トークンを保存するか' }, ({ svc, body }) => {
    if (!svc.settingsDir) throw new HttpError('設定の保存先がない', 400);
    setPersistEnabled(svc.settingsDir, body.persistToken as boolean);
    return { persistToken: persistEnabled(svc.settingsDir) };
  });
  get('/api/task-options', 'タスク作成画面の選択肢（承認済み設定の models・taskKinds・verifyCommands・allowCustomModel・同時実行上限。種別ごとの導入状況つき）', {}, ({ svc }) => {
    svc.refreshKinds();
    const c = svc.taskConfig();
    return {
      models: effectiveModels(c.models),
      hiddenModels: c.hiddenModels ?? [],
      taskKinds: c.taskKinds,
      verifyCommands: c.verifyCommands,
      allowCustomModel: c.allowCustomModel,
      maxConcurrentTasks: c.maxConcurrentTasks,
      stats: { minCount: c.stats.minCount, minPassRate: c.stats.minPassRate },
      kinds: svc.kinds.map((k) => ({ id: k.id, label: k.label, installed: k.installed, ...(k.installed ? {} : { reason: `${k.command} コマンドが見つかりません` }) })),
    };
  });
  get('/api/concurrency', '同時実行の現在数と上限（Agent が動いているタスクの数。未解決の競合を含む。数の定義はサーバーの 1 箇所）', {}, ({ svc }) => ({
    ...svc.tasks.concurrency(),
    limit: svc.taskConfig().maxConcurrentTasks,
  }));
  put('/api/task-options', '同時実行上限を更新する（1 以上 100 以下の整数）', { maxConcurrentTasks: 'body: 上限' }, ({ svc, body }) => {
    if (!svc.settingsDir) throw new HttpError('設定の保存先がない', 400);
    const n = body.maxConcurrentTasks;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 100) throw new HttpError('maxConcurrentTasks は 1 以上 100 以下の整数', 400);
    writeMaxConcurrentTasks(svc.settingsDir, n);
    return { maxConcurrentTasks: svc.taskConfig().maxConcurrentTasks };
  });
  post('/api/models', '画面からモデルを追加する（ユーザー設定に保存。リポジトリの設定は変えない）', { agentKind: 'body: 種別 ID', model: 'body: モデル名' }, ({ svc, body }) => {
    if (!svc.settingsDir) throw new HttpError('設定の保存先がない', 400);
    const agentKind = String(body.agentKind ?? '');
    const model = String(body.model ?? '').trim();
    if (!svc.kinds.some((k) => k.id === agentKind)) throw new HttpError(`不明なエージェント種別: ${agentKind}`, 400);
    const chk = checkTaskModel(agentKind, model);
    if (!model || !chk.ok) throw new HttpError(chk.ok ? 'モデル名を入力してください' : chk.reason, 400);
    addExtraModel(svc.settingsDir, agentKind, model);
    return { ok: true, models: effectiveModels(svc.taskConfig().models) };
  });
  get('/api/workspaces/:id/agents', 'Workspaceのエージェント一覧', { id: 'path: Workspace ID' }, ({ svc, params }) => svc.agents.list(params.id));
  post(
    '/api/workspaces/:id/agents',
    'エージェントを起動する（未導入は 4xx）',
    { id: 'path: Workspace ID', kindId: 'body: 種別 ID', prompt: 'body: 最初の指示（任意）', model: 'body: モデル（任意）' },
    async ({ svc, params, body }) => {
      const ws =await svc.workspaces.get(params.id);
      svc.refreshKinds();
      const un = svc.unapprovedAgent?.(String(body.kindId));
      if (un) throw new HttpError(un, 403);
      const kind = svc.kinds.find((k) => k.id === body.kindId);
      if (!kind && svc.trust && svc.trust.status().agents.some((a) => a.id === body.kindId) && !svc.trust.status().approved) {
        throw new HttpError('workbench.config.json が未承認のため、この種別は使えない', 403);
      }
      const model = typeof body.model === 'string' && body.model !== '' ? body.model : undefined;
      if (model !== undefined) {
        const chk = checkTaskModel(String(body.kindId), model);
        if (!chk.ok) throw new HttpError(chk.reason, 400);
      }
      return svc.agents.start(kind, ws.id, ws.path, typeof body.prompt === 'string' ? body.prompt : undefined, ws.branch, model);
    },
  );
  get('/api/agents', '全エージェントの一覧', {}, ({ svc }) => svc.agents.list());
  post('/api/agents/:aid/input', 'エージェントへ入力を送る', { aid: 'path: エージェント ID', data: 'body: 送る文字列' }, ({ svc, params, body }) => {
    const position = svc.agents.input(params.aid, str(body.data, 'data'));
    return { ok: true, position };
  });
  post('/api/agents/:aid/stop', 'エージェントを停止する', { aid: 'path: エージェント ID' }, ({ svc, params }) => {
    svc.agents.stop(params.aid);
    return { ok: true };
  });
  get('/api/agents/:aid/output', 'エージェントの出力の末尾', { aid: 'path: エージェント ID', tail: 'query: 文字数（既定 4000）' }, ({ svc, params, query }) => ({
    output: svc.agents.output(params.aid, query.tail ? Number(query.tail) : undefined, query.plain === '1'),
  }));
  get(
    '/api/agents/:aid/wait',
    'エージェントが idle / exited になるまで待つ。成立で状態を返し、タイムアウトは timedOut: true',
    { aid: 'path: エージェント ID', until: 'query: idle | exited | pattern', re: 'query: until=pattern のときの正規表現', timeout: 'query: 秒（既定 30、最大 600）', since: 'query: now（呼出し以降の出力のみ）| 出力の位置（input 応答の position）。指定時は output・position・truncated を返す' },
    async ({ svc, params, query }) => {
      if (!svc.agents.has(params.aid)) throw new HttpError('エージェントが見つからない', 404);
      if (query.until !== 'idle' && query.until !== 'exited' && query.until !== 'pattern') throw new HttpError('until は idle か exited か pattern');
      let re: RegExp | undefined;
      if (query.until === 'pattern') {
        if (!query.re) throw new HttpError('until=pattern には re が必要');
        try {
          re = new RegExp(query.re);
        } catch {
          throw new HttpError('re が不正な正規表現');
        }
      }
      const sec = query.timeout === undefined ? 30 : Number(query.timeout);
      if (!Number.isFinite(sec) || sec < 0) throw new HttpError('timeout が不正');
      const ms = Math.min(sec, 600) * 1000;
      let since: number | undefined;
      if (query.since !== undefined) {
        since = query.since === 'now' ? svc.agents.position(params.aid) : /^\d+$/.test(query.since) ? Number(query.since) : NaN;
        if (!Number.isSafeInteger(since)) throw new HttpError('since は now か 0 以上の整数');
      }
      const { timedOut, session } =
        query.until === 'pattern' ? await svc.agents.waitPattern(params.aid, re!, ms, since) : await svc.agents.wait(params.aid, query.until, ms);
      return {
        timedOut,
        status: session.status,
        ...(session.status === 'needs-attention' && session.attentionReason ? { attentionReason: session.attentionReason } : {}),
        exitCode: session.exitCode,
        session,
        ...(since === undefined ? {} : svc.agents.outputSince(params.aid, since)),
      };
    },
  );

  routes.push({
    method: 'WS',
    path: '/ws/terminal/:workspaceId',
    description: 'Workspaceの端末（サーバーで保持）へ接続し入出力を中継する。接続時にバッファを再送。送信: {type:"input",data} / {type:"resize",cols,rows}、受信: 出力テキスト',
    params: { workspaceId: 'path: Workspace ID', term: 'query: 端末 ID（省略で最初の端末。無ければ作る）' },
    handler: async (socket, { svc, params, query }) => {
      const ws = await svc.workspaces.get(params.workspaceId);
      const tid = query.term ?? svc.terminals.list(ws.id)[0]?.id ?? svc.terminals.create(ws.id, ws.path).id;
      const send = (d: string) => socket.readyState === socket.OPEN && socket.send(d);
      const conn = svc.terminals.attach(ws.id, tid, send, () => socket.close());
      if (!conn) throw new HttpError('端末が見つからない', 404);
      if (conn.buffer) send(conn.buffer);
      relay(socket, (d) => conn.write(d), (c, r) => c > 0 && r > 0 && conn.resize(c, r));
      socket.on('close', conn.detach);
    },
  });
  routes.push({
    method: 'WS',
    path: '/ws/agent/:aid',
    description: 'エージェントの端末を中継する。接続時に保持済みの出力を送る。メッセージ形式は /ws/terminal と同じ',
    params: { aid: 'path: エージェント ID' },
    handler: (socket, { svc, params }) => {
      const { agents } = svc;
      if (!agents.has(params.aid)) throw new HttpError('エージェントが見つからない', 404);
      socket.send(agents.output(params.aid, 256 * 1024));
      const off = agents.subscribe(params.aid, (d) => socket.readyState === socket.OPEN && socket.send(d));
      const wsId = agents.list().find((a) => a.id === params.aid)?.workspaceId;
      const lines = new LineCounter(() => wsId && svc.tasks.countTerminalPrompt(wsId, params.aid));
      relay(socket, (d) => { agents.input(params.aid, d); lines.feed(d); }, (c, r) => agents.resize(params.aid, c, r));
      socket.on('close', off);
    },
  });
  // タスク（FR-10）。TaskError は HttpError に写して、既存のエラー分類に載せる
  const task = async <T>(fn: () => Promise<T> | T): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof TaskError) throw new HttpError(e.message, e.status, e.extra);
      throw e;
    }
  };
  const view = (svc: Services, t: Task) => {
    const s = taskSession(svc.agents.list(t.workspaceId), t);
    return { ...t, state: deriveTaskState(s?.status, t), agentId: s?.id, ...(!s && t.agentSessionId && t.status === 'active' && !t.demoState ? { agentLost: true } : {}), attentionReason: s?.attentionReason ?? (!s && t.demoState === 'attention' ? '確認画面が出ています。Terminal で答えてください' : null), workEndedAt: t.status === 'active' || t.status === 'conflict' ? null : (t.finishedAt ?? null) };
  };
  post(
    '/api/tasks',
    'タスクを作成する（Workspaceとエージェントを起動し指示を渡す。同時実行数が上限なら拒否）',
    { title: 'body: 題名', prompt: 'body: 指示文', kind: 'body: 種類', agentKind: 'body: エージェント種別 ID', model: 'body: モデル名', baseBranch: 'body: 元ブランチ', effort: 'body: effort（任意）', verifyCommand: 'body: 検証コマンド（承認済み設定の中から。任意）' },
    ({ svc, body }) => task(async () => view(svc, await svc.tasks.create(body as never))),
  );
  /** 変更量と変更ファイル一覧。確定済み（Merge 後・Discard 後）は保存値、作業中は Base との現在の差分。ホームと詳細で同じ関数を使う */
  const taskChanges = async (t: Task, cwd: string | undefined): Promise<{ changes?: { files: number; added: number; deleted: number }; changedFiles: string[]; changedEntries: Array<{ path: string; status: string }> }> => {
    // 競合中は Workspace が生きていて作業が続くので、Merge 前に保存した値ではなく現在の merge-base 差分を出す
    const fixed = t.status === 'conflict' ? undefined : (t.finalDiff ?? t.lastDiff);
    if (fixed) {
      const c = fixed.filesChanged == null ? undefined : { files: fixed.filesChanged, added: fixed.linesAdded ?? 0, deleted: fixed.linesDeleted ?? 0 };
      return { ...(c ? { changes: c } : {}), changedFiles: fixed.files, changedEntries: fixed.files.map((path) => ({ path, status: fixed.statuses?.[path] ?? 'M' })) };
    }
    // baseBranch は利用者入力。先頭が - の値は git のオプションになるので使わない（オプション注入の防止）
    if (!cwd || (t.status !== 'active' && t.status !== 'conflict') || t.baseBranch.startsWith('-')) return { changedFiles: [], changedEntries: [] };
    try {
      const changes = await diffStat(cwd, t.baseBranch);
      const entries = await changedEntries(cwd, t.baseBranch);
      return { changes, changedFiles: entries.map((e) => e.path), changedEntries: entries };
    } catch {
      return { changedFiles: [], changedEntries: [] };
    }
  };
  /** トークンと費用。終了済みは確定値、作業中は現在までの途中値。一覧と詳細で同じ関数を使う */
  const taskUsage = async (svc: Services, t: Task, cwd: string | undefined, now: number) => {
    let tokens = t.metrics?.tokens ?? null;
    let cost = t.metrics?.cost ?? t.demoCost ?? null;
    if (!t.metrics && !t.demoCost && cwd) {
      const entry = withDefaultPrice(effectiveModels(svc.taskConfig().models).find((m) => m.agentKind === t.agentKind && m.model === t.model) as { price?: ModelPrice } | undefined, t);
      try {
        const u = await computeTaskUsage(await svc.tasks.bindUsage(t, cwd), { workdir: cwd, startMs: Date.parse(t.createdAt), endMs: now, launchesMs: svc.agents.list(t.workspaceId).map((a) => a.startedAt), ...(entry?.price ? { price: entry.price } : {}) });
        tokens = u.tokens;
        cost = u.cost;
      } catch { /* 使用ログが読めなければ費用なし */ }
    }
    return { tokens, cost };
  };
  /** 一覧の費用の欄。定額（subscription）の値は費用（cost、実際の支払い）ではなく apiEquivalentCost（API 換算の参考値）に分ける */
  const costFields = async (svc: Services, t: Task, cwd: string | undefined, now: number) => {
    const { cost } = await taskUsage(svc, t, cwd, now);
    const rawEntry = effectiveModels(svc.taskConfig().models).find((m) => m.agentKind === t.agentKind && m.model === t.model) as { price?: ModelPrice; billing?: 'subscription' | 'api' } | undefined;
    const billing = resolveBilling(withDefaultPrice(rawEntry, t));
    const costSource = resolveModelPrice(t, rawEntry).source;
    if (billing !== 'subscription') return { billing, costSource, cost: billing === 'unknown' ? null : cost };
    // 定額は作業中・見本・確定前の旧記録も cost ではなく API 換算に入れる
    const eq = t.metrics ? (t.metrics.apiEquivalentCost ?? t.metrics.cost) : cost;
    return { billing, costSource, cost: null, ...(eq ? { apiEquivalentCost: eq } : {}) };
  };
  /** 検証の鮮度。作業中・競合は今のコードと比べ、完了は Merge 時に古かった検証だけ stale（Workspace が無いので記録から） */
  const freshnessField = async (svc: Services, t: Task): Promise<{ verifyFreshness?: VerifyFreshness }> => {
    if (!verifyOf(t)) return {};
    if (t.status === 'active' || t.status === 'conflict') return { verifyFreshness: await svc.tasks.freshnessOf(t) };
    return t.status === 'completed' && t.metrics?.verifyResult === 'notRun' ? { verifyFreshness: 'stale' } : {};
  };
  get('/api/tasks', 'タスクの一覧（要対応 → 入力待ち → 作業中 → 止まった → 完了、同順位は更新が新しい順）。changes は元ブランチとの差分の変更ファイル数・行数（Merge・Discard 後は確定値）', {}, async ({ svc }) => {
    const paths = new Map((await svc.workspaces.list()).map((w) => [w.id, w.path]));
    const now = Date.now();
    const list = await Promise.all(svc.taskStore.list().map(async (t) => ({
      ...view(svc, t),
      ...(await taskChanges(t, paths.get(t.workspaceId))),
      ...(await freshnessField(svc, t)),
      ...(await resolvedField(svc, t, paths.get(t.workspaceId))),
      ...(await costFields(svc, t, paths.get(t.workspaceId), now)),
      workMs: t.workMs ?? taskWorkMs(t, now),
      waitMs: taskWaitMs(t, now),
    })));
    return list.sort(compareTasks);
  });
  const statsKind = (svc: Services, kind: string | undefined, required: boolean) => {
    if (kind === undefined || kind === '') {
      if (required) throw new HttpError('kind は必須です');
      return undefined;
    }
    if (!svc.taskConfig().taskKinds.includes(kind)) throw new HttpError('kind が不正です: ' + kind);
    return kind;
  };
  get('/api/stats/models', '種類×（種別・モデル）ごとの成績の集計（kind で種類を絞り込める）', { kind: 'query: 種類（任意）', days: 'query: 直近の日数（任意。無ければ全期間）' }, ({ svc, query }) => {
    const kind = statsKind(svc, query.kind, false);
    const days = query.days ? Number(query.days) : null;
    if (days != null && !(Number.isInteger(days) && days > 0)) throw new HttpError('days が不正です: ' + query.days);
    const tasks = filterByPeriod(svc.taskStore.list(), days);
    const models = effectiveModels(svc.taskConfig().models) as Array<{ agentKind: string; model: string; price?: unknown; billing?: 'subscription' | 'api' }>;
    const billingOf = (t: Task) => resolveBilling(withDefaultPrice(models.find((x) => x.agentKind === t.agentKind && x.model === t.model) as never, t));
    const rows = statsRowsFor(tasks, svc.taskConfig().stats.minCount, models);
    // 全体費用（絞り込み後の行の元になったタスクと同じ範囲。合計は各タスク費用の和）。行は配列のままなので各行に同じ値を付ける
    const overall = aggregateOverall(kind ? tasks.filter((t) => t.kind === kind) : tasks, billingOf);
    return (kind ? rows.filter((r) => r.kind === kind) : rows).map((r) => ({
      ...r,
      costSource: resolveModelPrice(r, models.find((x) => x.agentKind === r.agentKind && x.model === r.model) as never).source,
      overall,
    }));
  });
  get('/api/stats/export', '終わったタスクの実績を本文なしの NDJSON（1 件 1 行）で返す。from・to（finishedAt の期間。ISO 8601）で絞れる', { from: 'query: 開始日時（任意）', to: 'query: 終了日時（任意）' }, async ({ svc, query }) => {
    for (const k of ['from', 'to'] as const) if (query[k] && !Number.isFinite(Date.parse(query[k]!))) throw new HttpError(k + ' が不正です: ' + query[k]);
    const models = effectiveModels(svc.taskConfig().models) as Array<{ agentKind: string; model: string; plan?: string; price?: unknown; billing?: 'subscription' | 'api' }>;
    let installId: string | null = null;
    try { installId = getInstallId(svc.settingsDir); } catch { /* 保存できなければ null */ }
    const rows = buildExportRows(svc.taskStore.list(), {
      installId,
      repoId: await computeRepoId(svc.repo),
      ...(query.from ? { from: query.from } : {}),
      ...(query.to ? { to: query.to } : {}),
      billingOf: (t) => {
        const m = models.find((x) => x.agentKind === t.agentKind && x.model === t.model);
        return { billing: resolveBilling(withDefaultPrice(m as never, t)), plan: m?.plan ?? null };
      },
    });
    return new RawBody('application/x-ndjson; charset=utf-8', rows.map((r) => JSON.stringify(r) + '\n').join(''));
  });
  get('/api/stats/recommend', '種類ごとの推奨（種別・モデル・根拠）。無ければ推奨なしと理由', { kind: 'query: 種類', billing: 'query: subscription なら定額の推奨（重み付きトークンと合格率で比べる）。省略は API' }, ({ svc, query }) => {
    const kind = statsKind(svc, query.kind, true)!;
    if (query.billing && query.billing !== 'subscription' && query.billing !== 'api') throw new HttpError('billing が不正です: ' + query.billing);
    const c = svc.taskConfig().stats;
    const models = effectiveModels(svc.taskConfig().models) as Array<{ agentKind: string; model: string; price?: unknown; billing?: 'subscription' | 'api' }>;
    // Stats と同じ集計関数の行を使う。定額の推奨だけ billing で絞る
    const rows = statsRowsFor(svc.taskStore.list(), c.minCount, models);
    if (query.billing === 'subscription') return recommendSubscription(rows, kind, c);
    return recommend(rows, kind, c);
  });
  /** 競合中のタスクの未解消ファイル。Base を取り込み済みで未解消が無ければ []（解消後に画面の競合表示を消す）。測れなければ undefined */
  const unresolvedConflicts = async (t: Task, cwd?: string): Promise<string[] | undefined> => {
    if (t.status !== 'conflict' || !cwd || !t.baseBranch || t.baseBranch.startsWith('-')) return undefined;
    try {
      // merge の途中（MERGE_HEAD）なら conflictFixing に関係なく判定する（見本の競合・外から始めた merge にも効く）
      if (!t.conflictFixing && !(await git(cwd, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']).then(() => true, () => false))) {
        // merge の途中でなければ、Base を取り込んだ commit 済み（確定後）のときだけ解消済みとして扱う
        const merged =
          (await git(cwd, ['rev-parse', '-q', '--verify', 'HEAD^2']).then(() => true, () => false)) &&
          (await git(cwd, ['merge-base', '--is-ancestor', t.baseBranch, 'HEAD']).then(() => true, () => false));
        return merged ? conflictMarkerFiles(cwd, t.conflictFiles ?? []) : undefined;
      }
      const unmerged = (await git(cwd, ['diff', '--name-only', '--diff-filter=U', '-z'])).split('\0').filter(Boolean);
      if (unmerged.length) return unmerged;
      // 修復を始めた後、未解消が無く merge の途中でもなければ解消済み
      const merging = await git(cwd, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']).then(() => true, () => false);
      // Commit 済みでも merge の途中（Stage 済み・未 Commit）でも、ファイルに競合マーカーが残っていれば解消済みとは見なさない
      const marked = conflictMarkerFiles(cwd, t.conflictFiles ?? []);
      if (merging) return marked.length ? marked : undefined;
      return marked;
    } catch {
      return undefined;
    }
  };

  /** 競合を解消して Commit した後（status は conflict のまま「もう一度 Merge」待ち）。表示は競合ではなく Agent の状態にし、解消済みの印を付ける */
  const resolvedField = async (svc: Services, t: Task, cwd?: string): Promise<{ conflictResolved?: true; state?: TaskState }> => {
    if ((await unresolvedConflicts(t, cwd))?.length !== 0 || t.status !== 'conflict') return {};
    return { conflictResolved: true, state: deriveTaskState(taskSession(svc.agents.list(t.workspaceId), t)?.status, { status: 'active', demoState: t.demoState }) };
  };

  get('/api/tasks/:id', 'タスクの詳細（状態つき）', { id: 'path: タスク ID' }, ({ svc, params }) =>
    task(async () => {
      const t = svc.taskStore.get(params.id);
      if (!t) throw new TaskError('タスクが見つからない', 404);
      const now = Date.now();
      const ws = (await svc.workspaces.list()).find((w) => w.id === t.workspaceId);
      // 終了済みは確定した実績、作業中は現在までの途中値
      const { tokens, cost } = await taskUsage(svc, t, ws?.path, now);
      const v = verifyOf(t);
      const conflictFiles = await unresolvedConflicts(t, ws?.path);
      return {
        ...view(svc, t),
        ...(conflictFiles ? { conflictFiles } : {}),
        // マーカーが残っている間は「もう一度 Merge」を押せない
        // 競合中は毎回返す（Workspace を開いた最初の状態でも。印が無ければ false）。merging は merge の途中（MERGE_HEAD あり）
        ...(t.status === 'conflict' && ws?.path
          ? {
              conflictMarkers: conflictMarkerFiles(ws.path, conflictFiles ?? t.conflictFiles ?? []).length > 0,
              // Workspace 内の案内用: 未解決ファイルごとの印の数と塊
              conflictGuide: conflictFileDetails(ws.path, conflictFiles ?? t.conflictFiles ?? []),
              merging: await git(ws.path, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']).then(() => true, () => false),
            }
          : {}),
        ...(await resolvedField(svc, t, ws?.path)),
        ...(await taskChanges(t, ws?.path)),
        // 完了・Discard 済みは確定時に保存した Diff の中身を返す
        ...(t.status !== 'active' && t.status !== 'conflict' && (t.finalDiff ?? t.lastDiff)?.text !== undefined ? { savedDiff: (t.finalDiff ?? t.lastDiff)!.text } : {}),
        elapsedMs: t.workMs ?? taskWorkMs(t, now) ?? taskElapsedMs(t, now),
        workMs: t.workMs ?? taskWorkMs(t, now),
        waitMs: taskWaitMs(t, now),
        tokens,
        ...(await costFields(svc, t, ws?.path, now)),
        // 終了済みは Workspace が無く、コードも動かないので測らない
        ...(await freshnessField(svc, t)),
        verification: v ? { ok: v.ok, output: v.output, at: v.at, atLocal: new Date(v.at).toLocaleString() } : null,
      };
    }),
  );
  patch('/api/tasks/:id', 'タスクの題名を更新する（空・200 文字超・制御文字は 400）', { id: 'path: タスク ID', title: 'body: 新しい題名' }, ({ svc, params, body }) =>
    task(() => view(svc, svc.tasks.rename(params.id, body.title))),
  );
  post('/api/tasks/:id/message','タスクのエージェントへ追加の指示を送る', { id: 'path: タスク ID', message: 'body: 指示' }, ({ svc, params, body }) =>
    task(async () => {
      await svc.tasks.send(params.id, body.message as string);
      return { ok: true };
    }),
  );
  post('/api/tasks/:id/restart', '止まった Agent を、タスクのモデルで新しいセッションとして起動し直す', { id: 'path: タスク ID' }, ({ svc, params }) =>
    task(async () => view(svc, await svc.tasks.restart(params.id))),
  );
  post('/api/tasks/:id/verify', '承認済みの検証コマンドをWorkspaceで実行し、結果を保存する。検証中にコードが変わった古い結果は stale:true（ok だけで合格と見なさない）', { id: 'path: タスク ID' }, ({ svc, params }) => task(() => svc.tasks.verifyWithFreshness(params.id)));
  post('/api/tasks/:id/complete', '変更を commit して元ブランチへ取り込み、完了にする（失敗時は状態を変えない）', { id: 'path: タスク ID', acknowledgeUnverified: 'body: 検証が不合格・未実行でも Merge する了承（任意）', mode: 'body: ff | merge（任意。既定 merge）' }, ({ svc, params, body }) =>
    task(async () => view(svc, await svc.tasks.mergeTask(params.id, { acknowledgeUnverified: body.acknowledgeUnverified === true, refuseWhileWorking: true, ...(body.mode === 'ff' || body.mode === 'merge' ? { mode: body.mode } : {}) }))),
  );
  post('/api/tasks/:id/conflict/prepare', '競合タスクで Base 最新を merge 試行して競合状態にし、競合ファイル名と修復の指示文を返す（指示は送らない）', { id: 'path: タスク ID' }, ({ svc, params }) =>
    task(() => svc.tasks.prepareConflictFix(params.id)),
  );
  post('/api/tasks/:id/conflict/fix', '競合タスクを準備し、指示を追加の指示と同じ経路（自動 Yes なし）で Agent へ渡す', { id: 'path: タスク ID' }, ({ svc, params }) =>
    task(() => svc.tasks.fixConflictByAgent(params.id)),
  );
  post('/api/tasks/:id/abort', 'エージェントを止め、Workspaceとブランチを破棄してやめる', { id: 'path: タスク ID', confirmDiscardDirty: 'body: 未コミットの変更を失ってもやめる了承（任意）' }, ({ svc, params, body }) =>
    task(async () => view(svc, await svc.tasks.abort(params.id, { confirmDiscardDirty: body.confirmDiscardDirty === true }))),
  );
  applyInputs(routes);
  return routes;
}

// ルートごとの入力検証の定義（唯一の定義）。実行時の検証と GET /api の Schema は、これから作る
const files = d.array(d.text(), true);
const INPUTS: Record<string, NonNullable<HttpRoute['input']>> = {
  'POST /api/tasks': {
    body: d.object({ title: d.string(), prompt: d.string(), kind: d.string(), agentKind: d.string(), model: d.optional(d.text()), baseBranch: d.string(), effort: d.optional(d.text()), verifyCommand: d.optional(d.text()) }),
  },
  'GET /api/stats/models': { query: d.object({ kind: d.optional(d.text()), days: d.optional(d.text()) }) },
  'GET /api/stats/export': { query: d.object({ from: d.optional(d.text()), to: d.optional(d.text()) }) },
  'GET /api/stats/recommend': { query: d.object({ kind: d.optional(d.text()), billing: d.optional(d.text()) }) },
  'POST /api/tasks/:id/complete': { body: d.object({ acknowledgeUnverified: d.optional(d.boolean()), mode: d.optional(d.enum('ff', 'merge')) }) },
  'POST /api/tasks/:id/abort': { body: d.object({ confirmDiscardDirty: d.optional(d.boolean()) }) },
  'PATCH /api/tasks/:id': { body: d.object({ title: d.string() }) },
  'POST /api/tasks/:id/message': { body: d.object({ message: d.string() }) },
  'POST /api/workspaces': { body: d.object({ branch: d.string() }) },
  'POST /api/workspaces/:id/setup/approve': { body: d.object({ hash: d.string() }) },
  'GET /api/workspaces/:id/file': { query: d.object({ path: d.string(), encoding: d.optional(d.text()) }) },
  'PUT /api/workspaces/:id/file': { body: d.object({ path: d.string(), content: d.optional(d.text()), baseVersion: d.optional(d.text()) }) },
  'POST /api/workspaces/:id/file/create': { body: d.object({ path: d.string(), content: d.optional(d.text()) }) },
  'DELETE /api/workspaces/:id/file': { query: d.object({ path: d.string() }) },
  'POST /api/workspaces/:id/file/rename': { body: d.object({ from: d.string(), to: d.string() }) },
  'POST /api/workspaces/:id/stage': { body: d.object({ files }) },
  'POST /api/workspaces/:id/unstage': { body: d.object({ files }) },
  'POST /api/workspaces/:id/hunk': { body: d.object({ path: d.string(), patch: d.string(), op: d.enum('stage', 'unstage', 'discard') }) },
  'POST /api/workspaces/:id/commit': { body: d.object({ message: d.optional(d.text()) }) },
  'POST /api/workspaces/:id/merge': { body: d.object({ mode: d.optional(d.enum('ff', 'merge')), acknowledgeUnverified: d.optional(d.boolean()) }) },
  'POST /api/agents/:aid/input': { body: d.object({ data: d.string() }) },
  'POST /api/config-trust': { body: d.object({ hash: d.text() }) },
  'POST /api/models': { body: d.object({ agentKind: d.text(), model: d.text() }) },
  'PUT /api/settings': { body: d.object({ persistToken: d.boolean() }) },
  'GET /api/workspaces/:id/search': { query: d.object({ q: d.string(), case: d.optional(d.text()) }) },
  'POST /api/workspaces/:id/replace/preview': { body: d.object({ q: d.string(), replace: d.optional(d.text()), case: d.optional(d.boolean()) }) },
  'POST /api/workspaces/:id/replace/apply': { body: d.object({ q: d.string(), replace: d.optional(d.text()), case: d.optional(d.boolean()), files: d.array(d.object({ path: d.string(), version: d.text() }), true) }) },
};

function applyInputs(routes: Route[]) {
  for (const r of routes) {
    if (r.method === 'WS') continue;
    const input = INPUTS[`${r.method} ${r.path}`];
    if (!input) continue;
    r.input = input;
    const inner = r.handler;
    r.handler = (ctx) => {
      const reason = (input.query && validate(input.query, ctx.query, 'query')) || (input.body && validate(input.body, ctx.body, 'body'));
      if (reason) throw new HttpError(reason);
      return inner(ctx);
    };
  }
}

function pathSchema(path: string): JsonSchema {
  return toJsonSchema(d.object(Object.fromEntries([...path.matchAll(/:(\w+)/g)].map((m) => [m[1], d.string()]))));
}

function schemaOf(path: string, input: HttpRoute['input']) {
  const empty = { type: 'object', properties: {} };
  return { path: pathSchema(path), query: input?.query ? toJsonSchema(input.query) : empty, body: input?.body ? toJsonSchema(input.body) : empty };
}

// .gitignore 対象に ignored: true を付ける（check-ignore は該当なしで終了コード 1 になるので無視する）
async function withIgnored<T extends { path: string }>(root: string, entries: T[]) {
  let ignored = new Set<string>();
  if (entries.length) {
    const out = await git(root, ['check-ignore', '-z', '--', ...entries.map((e) => e.path)]).catch(() => '');
    ignored = new Set(out.split('\0').filter(Boolean).map((x) => x.replace(/\/$/, '')));
  }
  return entries.map((e) => ({ ...e, ignored: ignored.has(e.path) }));
}

