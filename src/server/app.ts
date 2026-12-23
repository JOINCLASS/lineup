// Fastify アプリの組み立て。ルート定義（routes/）から HTTP / WS を登録し、認証を配線する。
import { join, resolve } from 'node:path';
import { git } from './git';
import Fastify,{ type FastifyInstance } from 'fastify';
import websocket from '@fastify/websocket';
import { Agents } from './agents';
import { hostAllowed, MUTATING, originAllowed, tokenValid, workbenchHeaderValid } from './auth';
import { loadConfig } from './config';
import { ConfigTrust } from './configTrust';
import { SetupRunner } from './setup';
import { EventHub } from './events';
import { PtyGroup } from './pty';
import { Terminals } from './terminals';
import { classifyError, sanitizePaths } from './errors';

/** 全応答に付ける CSP。script の unsafe-inline は許可しない（style は Monaco のため inline を許可） */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "worker-src 'self' blob:",
  "connect-src 'self' ws://127.0.0.1:*",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
].join('; ');
import { ripgrepAvailable } from './search';
import { defineRoutes, RawBody, type Ctx, type Services } from './routes';
import { Workspaces } from './workspaces';
import { TaskManager } from './taskManager';
import { TaskStore } from './taskStore';
import { loadTaskConfig } from './taskConfig';
import { ollamaModelsCached } from './agentDetect';
import { readExtraModels, readMaxConcurrentTasks } from './tokenStore';
import { watchConfig } from './configWatch';

export interface AppOptions {
  /** dev（Vite）のときだけ true。Vite の inline preamble のため script に unsafe-inline を足す */
  dev?: boolean;
  repo: string;
  /** 未指定ならトークン認証なし */
  token?: string;
  /** PTY の登録先。未指定なら app が作る（close 時に全部終わらせる） */
  ptys?: PtyGroup;
  /** ユーザー設定フォルダ。指定するとリポジトリ設定の承認を必須にする（未指定は承認検査なし＝組み込み用） */
  userConfigDir?: string;
  /** タスクの保存先。未指定なら userConfigDir、それも無ければ既定のユーザー設定フォルダ */
  taskStoreDir?: string;
  /** /api・/ws 以外のリクエストを渡す先（Vite のミドルウェア、静的配信など） */
  fallback?: (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => void;
}

declare module 'fastify' {
  interface FastifyInstance {
    events: EventHub;
  }
}

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const trust = opts.userConfigDir ? new ConfigTrust(opts.repo, opts.userConfigDir) : undefined;
  const trusted = () => (trust ? trust.status().approved : true);
  const effective = () => trust?.effective() ?? { trusted: true, raw: undefined, unapproved: {} as Record<string, string> };
  const config = loadConfig(opts.repo, effective().trusted, effective().raw);
  const ptys = opts.ptys ?? new PtyGroup();
  void ripgrepAvailable(); // 起動時に一度だけ ripgrep の有無を検出してキャッシュする
  const workspaces = new Workspaces(opts.repo, trusted);
  const events = new EventHub(workspaces, (id) => ptys.liveOf(id).length > 0);
  ptys.onLiveChange = () => void events.sync();
  // FR-14: ログは <git-common-dir>/workbench/logs に置く（作業ツリーには作らない）
  const common = (await git(opts.repo, ['rev-parse', '--git-common-dir']).catch(() => '')).trim();
  const logRoot = common ? join(resolve(opts.repo, common), 'workbench', 'logs') : undefined;
  const agents = new Agents(config.idleSeconds * 1000, logRoot, ptys);
  const store = new TaskStore(opts.repo, opts.taskStoreDir ?? opts.userConfigDir);
  const taskConfig = () => {
    const e = effective();
    const c = loadTaskConfig(opts.repo, e.trusted, { ollama: ollamaModelsCached() }, e.raw);
    const m = readMaxConcurrentTasks(opts.userConfigDir);
    // 画面から足したモデル（FR-12）。一覧の末尾に足し、同じ種別・名前は重ねない
    const extra = readExtraModels(opts.userConfigDir).filter((x) => !c.models.some((y) => y.agentKind === x.agentKind && y.model === x.model));
    const withExtra = extra.length ? { ...c, models: [...c.models, ...extra] } : c;
    return m ? { ...withExtra, maxConcurrentTasks: m } : withExtra;
  };
  const svc: Services = {
    repo: opts.repo,
    workspaces,
    events,
    agents,
    ptys,
    terminals: new Terminals(ptys),
    kinds: config.kinds,
    warnings: config.warnings,
    trust,
    setup: new SetupRunner(trust),
    settingsDir: opts.userConfigDir,
    taskConfig,
    trusted,
    unapprovedAgent: (id) => {
      const e = effective();
      return e.blocked ?? e.unapproved[id];
    },
    taskStore: store,
    tasks: undefined as unknown as TaskManager, // 直下で設定（svc.kinds を参照するため）
    refreshKinds: () => {
      // 設定ファイルの変更を反映する（承認はハッシュ一致のときだけ）。配列は共有しているので中身を入れ替える
      if (!trust) return;
      const e = effective();
      svc.kinds.splice(0, svc.kinds.length, ...loadConfig(opts.repo, e.trusted, e.raw).kinds);
    },
  };
  svc.tasks = new TaskManager({
    repo: opts.repo,
    workspaces,
    agents,
    store,
    kinds: () => {
      svc.refreshKinds();
      return svc.kinds;
    },
    config: () => taskConfig(),
    unapprovedAgent: (id) => svc.unapprovedAgent?.(id),
    killWorkspace: (id) => ptys.killWorkspace(id),
  });
  svc.agents.onState = (id, state) => {
    events.emit({ type: 'agent-state', data: { id, state } });
    const ag = svc.agents.list().find((a) => a.id === id);
    if (ag) svc.tasks.recordAgentState(ag.workspaceId, state, state === 'exited' ? { exitCode: ag.exitCode, lastOutput: ag.lastOutput, stoppedBy: ag.stoppedBy } : undefined, ag.id);
  };
  svc.agents.onWarning = (id, message) => events.emit({ type: 'agent-warning', data: { id, message } });
  const app = Fastify();
  app.decorate('events', events);
  // 画面は常に content-type: application/json を付けるが、DELETE にはボディが無い。
  // Fastify の既定は空ボディを 400（FST_ERR_CTP_EMPTY_JSON_BODY）にするため、空は {} として扱う。不正な JSON は従来どおり 400
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    if (body === '') return done(null, {});
    try {
      done(null, JSON.parse(body as string));
    } catch (e) {
      (e as { statusCode?: number }).statusCode = 400;
      done(e as Error, undefined);
    }
  });
  await app.register(websocket);

  // Fastify はルート照合前に %61 などをデコードするため、生の URL とデコード後の両方で判定する（デコード不能なら保護対象）
  const isGuarded = (p: string) => p === '/api' || p.startsWith('/api/') || p.startsWith('/ws/');
  const guarded = (url: string) => {
    const raw = url.split(/[?#]/)[0];
    if (isGuarded(raw)) return true;
    try {
      return isGuarded(decodeURIComponent(raw));
    } catch {
      return true;
    }
  };
  // 全応答（hijack する静的配信・SSE も含む）に CSP とフレーム禁止を付ける。raw にも設定するので hijack 後も残る
  app.addHook('onRequest', async (_req, reply) => {
    reply.raw.setHeader('Content-Security-Policy', opts.dev ? CSP.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'") : CSP);
    reply.raw.setHeader('X-Frame-Options', 'DENY');
  });
  app.addHook('onRequest', async (req, reply) => {
    // 全モード・全パス共通: Host が自分のアドレス以外なら 403（DNS リバインディング対策）
    const addr = app.server.address();
    if (!hostAllowed(req.headers, typeof addr === 'object' && addr ? addr.port : undefined)) {
      return reply.code(403).send({ error: 'Host が不正' });
    }
    if (!guarded(req.url)) return;
    if (MUTATING.has(req.method)) {
      if (!originAllowed(req.headers)) return reply.code(403).send({ error: 'Origin が不正' });
      if (!workbenchHeaderValid(req.headers)) return reply.code(403).send({ error: 'X-Workbench ヘッダーが必要' });
    }
    const isWs = (() => {
      try {
        return decodeURIComponent(req.url.split(/[?#]/)[0]).startsWith('/ws/');
      } catch {
        return true;
      }
    })();
    if (isWs && !originAllowed(req.headers)) return reply.code(403).send({ error: 'Origin が不正' });
    if (!tokenValid(opts.token, req.headers, req.url)) return reply.code(401).send({ error: 'トークンが必要' });
  });

  app.setErrorHandler((err: Error, _req, reply) => {
    const { status, body } = classifyError(err, opts.repo);
    if (status === 500) console.error('Lineup: 内部エラー', err);
    reply.code(status).send(body);
  });

  for (const route of defineRoutes()) {
    const ctxOf = (req: { params: unknown; query: unknown; body: unknown }): Ctx => ({
      svc,
      params: (req.params ?? {}) as Ctx['params'],
      query: (req.query ?? {}) as Ctx['query'],
      body: (req.body ?? {}) as Ctx['body'],
    });
    if (route.method === 'WS') {
      app.get(route.path, { websocket: true }, async (socket, req) => {
        // ハンドラの準備中（Workspaceの解決など）に届いた入力を取りこぼさないよう、溜めて後で流す
        const early: Array<[unknown, boolean]> = [];
        const hold = (data: unknown, isBinary: boolean) => early.push([data, isBinary]);
        socket.on('message', hold);
        try {
          await route.handler(socket, ctxOf(req));
          socket.off('message', hold);
          for (const [data, isBinary] of early) socket.emit('message', data, isBinary);
        } catch (e) {
          socket.close(1011, sanitizePaths((e as Error).message, opts.repo).slice(0, 100));
        }
      });
    } else {
      app.route({ method: route.method, url: route.path, handler: async (req, reply) => {
        const out = await route.handler(ctxOf(req));
        if (out instanceof RawBody) return reply.type(out.contentType).send(out.body);
        return out;
      } });
    }
  }

  app.get('/api/events', (_req, reply) => {
    reply.hijack();
    events.attach(reply.raw);
  });

  app.setNotFoundHandler((req, reply) => {
    if (opts.fallback && !guarded(req.url)) {
      reply.hijack();
      opts.fallback(req.raw, reply.raw);
      return;
    }
    reply.code(404).send({ error: '見つからない' });
  });
  const stopConfigWatch = watchConfig(opts.repo, (e) => events.emit(e));
  app.addHook('onClose', async () => {
    stopConfigWatch();
    events.close();
    await ptys.closeAll();
  });
  await events.sync();
  return app;
}
