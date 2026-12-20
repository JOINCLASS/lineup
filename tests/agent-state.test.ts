// FR-5〜7, FR-14: idlePattern・wait API・plain 出力・ログ置き場
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { buildApp } from '../src/server/app';
import { spawnPty } from '../src/server/pty';
import { withDefaults } from './helpers';

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

function makeRepo(agents: unknown[], idleSeconds = 60): string {
  const repo = join(realpathSync(mkdtempSync(join(tmpdir(), 'wb-as-'))), 'repo');
  mkdirSync(repo);
  const git = (...a: string[]) => execFileSync('git', a, { cwd: repo, stdio: 'ignore' });
  git('init', '-b', 'main');
  git('config', 'user.email', 't@example.com');
  git('config', 'user.name', 't');
  writeFileSync(join(repo, 'README.md'), 'hello\n');
  writeFileSync(join(repo, 'workbench.config.json'), JSON.stringify({ idleSeconds, agents }));
  git('add', '.');
  git('commit', '-m', 'init');
  return repo;
}

const sh = (id: string, script: string, idlePattern?: string) => ({ id, label: id, command: 'sh', args: ['-c', script], idlePattern });

async function start(agents: unknown[], idleSeconds = 60) {
  const repo = makeRepo(agents, idleSeconds);
  const app = withDefaults(await buildApp({ repo }));
  cleanups.push(() => app.close());
  const ws = (await app.inject({ method: 'GET', url: '/api/workspaces' })).json()[0];
  const run = async (kindId: string) => {
    const r = await app.inject({ method: 'POST', url: `/api/workspaces/${ws.id}/agents`, payload: { kindId } });
    expect(r.statusCode).toBe(200);
    return r.json().id as string;
  };
  return { app, repo, ws, run };
}

const wait = (app: Awaited<ReturnType<typeof start>>['app'], id: string, q: string) =>
  app.inject({ method: 'GET', url: `/api/agents/${id}/wait?${q}` });

describe('FR-14 wait since / input position', () => {
  const cat = () => start([sh('cat', 'exec cat')], 0.3);
  const input = (app: Awaited<ReturnType<typeof start>>['app'], id: string, data: string) =>
    app.inject({ method: 'POST', url: `/api/agents/${id}/input`, payload: { data } });

  ptyTest('since なしは従来どおり、input 応答に位置が含まれる', async () => {
    const { app, run } = await cat();
    const id = await run('cat');
    const r = await input(app, id, 'one\r');
    expect(r.statusCode).toBe(200);
    expect(r.json().ok).toBe(true);
    expect(Number.isInteger(r.json().position)).toBe(true);
    const w = (await wait(app, id, `until=pattern&re=one&timeout=10`)).json();
    expect(w.timedOut).toBe(false);
    expect(w.output).toBeUndefined();
  });

  ptyTest('since=now は呼出し前の出力を返さない', async () => {
    const { app, run } = await cat();
    const id = await run('cat');
    await input(app, id, 'before\r');
    await wait(app, id, 'until=pattern&re=before&timeout=10');
    await new Promise((r) => setTimeout(r, 400)); // echo の後続出力が落ち着くのを待つ
    const p = wait(app, id, 'until=pattern&re=after&since=now&timeout=10');
    await new Promise((r) => setTimeout(r, 200));
    await input(app, id, 'after\r');
    const w = (await p).json();
    expect(w.timedOut).toBe(false);
    expect(w.output).toContain('after');
    expect(w.output).not.toContain('before');
    expect(w.truncated).toBe(false);
  });

  ptyTest('input 応答の位置を since に渡すと入力後の出力のみ得られる', async () => {
    const { app, run } = await cat();
    const id = await run('cat');
    await input(app, id, 'first\r');
    await wait(app, id, 'until=pattern&re=first&timeout=10');
    await new Promise((r) => setTimeout(r, 800)); // first の echo と cat 出力が出切るのを待つ
    const { position } = (await input(app, id, 'second\r')).json();
    const w = (await wait(app, id, `until=pattern&re=second&since=${position}&timeout=10`)).json();
    expect(w.output).toContain('second');
    expect(w.output).not.toContain('first');
    expect(w.position).toBeGreaterThan(position);
  });

  ptyTest('since=<位置> はその位置以降のみ返し、不正値は 400', async () => {
    const { app, run } = await cat();
    const id = await run('cat');
    const { position: p0 } = (await input(app, id, 'aaa\r')).json();
    await wait(app, id, 'until=pattern&re=aaa&timeout=10');
    await new Promise((r) => setTimeout(r, 400));
    const { position } = (await input(app, id, 'bbb\r')).json();
    await wait(app, id, 'until=pattern&re=bbb&timeout=10');
    const w = (await wait(app, id, `until=idle&since=${position}&timeout=10`)).json();
    expect(w.output).not.toContain('aaa');
    expect(p0).toBeLessThanOrEqual(position);
    expect((await wait(app, id, 'until=idle&since=abc')).statusCode).toBe(400);
  });

  test('位置が古すぎる場合は最古から返し truncated になる', async () => {
    const { Agents } = await import('../src/server/agents');
    const a = new Agents(60_000) as any;
    const s = { buffer: 'x'.repeat(10), total: 300_000 + 10, listeners: new Set(), info: { id: 'i', status: 'running', exitCode: null } };
    a.sessions.set('i', s);
    const r = a.outputSince('i', 0);
    expect(r.truncated).toBe(true);
    expect(r.output).toBe('x'.repeat(10));
    expect(r.position).toBe(300_010);
    expect(a.outputSince('i', 300_005)).toMatchObject({ output: 'xxxxx', truncated: false });
  });
});

describe('idlePattern / wait / plain / logs', () => {
  ptyTest('idlePattern に一致する出力で idle になる', async () => {
    const { app, run } = await start([sh('fake', 'echo busy; sleep 0.3; printf "READY> "; sleep 30', 'READY> $')]);
    const id = await run('fake');
    const r = await wait(app, id, 'until=idle&timeout=10');
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ timedOut: false, status: 'idle' });
  });

  ptyTest('idlePattern 付きはパターン不一致なら無出力が続いても idle にならない', async () => {
    const { app, run } = await start([sh('nomatch', 'echo working; sleep 30', 'NEVER_MATCHES$')], 0.2);
    const id = await run('nomatch');
    const r = await wait(app, id, 'until=idle&timeout=1');
    expect(r.json()).toMatchObject({ timedOut: true, status: 'running' });
  });

  ptyTest('idlePattern 無しは従来の無出力秒数で idle になる', async () => {
    const { app, run } = await start([sh('plain', 'echo hi; sleep 30')], 0.3);
    const id = await run('plain');
    const r = await wait(app, id, 'until=idle&timeout=10');
    expect(r.json()).toMatchObject({ timedOut: false, status: 'idle' });
  });

  ptyTest('wait until=pattern&re= は一致する出力で返る', async () => {
    const { app, run } = await start([sh('pat', 'echo start; sleep 0.3; echo DONE-42; sleep 30')]);
    const id = await run('pat');
    const r = await wait(app, id, `until=pattern&re=${encodeURIComponent('DONE-\\d+')}&timeout=10`);
    expect(r.statusCode).toBe(200);
    expect(r.json().timedOut).toBe(false);
  });

  ptyTest('wait until=pattern は不一致なら timedOut', async () => {
    const { app, run } = await start([sh('pat2', 'echo start; sleep 30')]);
    const id = await run('pat2');
    const r = await wait(app, id, 'until=pattern&re=ZZZ&timeout=1');
    expect(r.json().timedOut).toBe(true);
  });

  ptyTest('wait until=pattern: 不正な正規表現・re 欠落は 400、既存の until は従来どおり', async () => {
    const { app, run } = await start([sh('pat3', 'sleep 30')]);
    const id = await run('pat3');
    expect((await wait(app, id, `until=pattern&re=${encodeURIComponent('([')}`)).statusCode).toBe(400);
    expect((await wait(app, id, 'until=pattern')).statusCode).toBe(400);
    expect((await wait(app, id, 'until=idle&timeout=0')).statusCode).toBe(200);
  });

  ptyTest('不正な正規表現でも落ちず秒数判定になる', async () => {
    const { app, run } = await start([sh('bad', 'printf "READY> "; sleep 30', '([')]);
    const id = await run('bad');
    await new Promise((r) => setTimeout(r, 600));
    const r = await wait(app, id, 'until=idle&timeout=1');
    expect(r.json().timedOut).toBe(true); // idleSeconds=60 なので idle にならない
    expect(r.json().status).toBe('running');
  });

  ptyTest('wait は exited で状態を返す', async () => {
    const { app, run } = await start([sh('quick', 'echo bye')]);
    const id = await run('quick');
    const r = await wait(app, id, 'until=exited&timeout=10');
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ timedOut: false, status: 'exited' });
  });

  ptyTest('wait はタイムアウトで timedOut:true', async () => {
    const { app, run } = await start([sh('slow', 'sleep 30')]);
    const id = await run('slow');
    const r = await wait(app, id, 'until=exited&timeout=1');
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ timedOut: true, status: 'running' });
  });

  test('wait: 不明 id は 404', async () => {
    const { app } = await start([sh('x', 'true')]);
    expect((await wait(app, 'nope', 'until=idle')).statusCode).toBe(404);
    expect((await wait(app, 'nope', 'until=bogus')).statusCode).toBe(404);
  });

  ptyTest('wait: until 不正は 400', async () => {
    const { app, run } = await start([sh('slow', 'sleep 30')]);
    const id = await run('slow');
    expect((await wait(app, id, 'until=bogus')).statusCode).toBe(400);
    expect((await wait(app, id, 'timeout=1')).statusCode).toBe(400);
  });

  ptyTest('plain=1 は ANSI 制御文字を除き、なしは従来どおり', async () => {
    const script = String.raw`printf '\033[31mred\033[0m \033[2J\033[1;1H\033]0;title\007done\n'; sleep 30`;
    const { app, run } = await start([sh('ansi', script, 'done')]);
    const id = await run('ansi');
    await wait(app, id, 'until=idle&timeout=10');
    const raw = (await app.inject({ method: 'GET', url: `/api/agents/${id}/output` })).json().output as string;
    expect(raw).toContain('\x1b[31m');
    const plain = (await app.inject({ method: 'GET', url: `/api/agents/${id}/output?plain=1` })).json().output as string;
    expect(plain).not.toMatch(/[\x00-\x08\x0b-\x1f\x7f]/);
    expect(plain).toContain('red');
    expect(plain).toContain('done');
    expect(plain).not.toContain('title');
  });

  ptyTest('ログは git-common-dir 配下にあり作業ツリーに .workbench を作らない', async () => {
    const { app, repo, ws, run } = await start([sh('log', 'echo logged')]);
    const id = await run('log');
    await wait(app, id, 'until=exited&timeout=10');
    await new Promise((r) => setTimeout(r, 300));
    const common = realpathSync(join(repo, execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: repo }).toString().trim()));
    expect(existsSync(join(repo, '.workbench'))).toBe(false);
    expect(existsSync(join(ws.path, '.workbench'))).toBe(false);
    const dir = join(common, 'workbench', 'logs');
    expect(existsSync(dir)).toBe(true);
    expect(readdirSync(dir, { recursive: true }).some((f) => String(f).endsWith('.log'))).toBe(true);
  });
});

// T3: 判定関数による状態遷移（偽の PTY とフェイクタイマー）
describe('T3 状態遷移（needs-attention・静穏判定）', () => {
  const fixture = (n: string) => readFileSync(join(__dirname, 'fixtures', n), 'utf8');
  async function setup(kindId: 'claude' | 'gemini', prompt?: string, over: Record<string, unknown> = {}) {
    vi.useFakeTimers();
    const { Agents } = await import('../src/server/agents');
    const { AGENT_KIND_DEFAULTS } = await import('../src/server/agentKinds');
    let emit: (d: string) => void = () => undefined;
    const writes: string[] = [];
    const proc = { write: (d: string) => void writes.push(d), kill() {}, resize() {} };
    const ptys = { spawn: () => proc, onData: (_p: unknown, f: (d: string) => void) => void (emit = f), onExit() {}, closeAll: async () => undefined };
    const agents = new Agents(60_000, undefined, ptys as never);
    const base = AGENT_KIND_DEFAULTS.find((k) => k.id === kindId)!;
    const kind = { ...base, promptMode: prompt ? 'ready' : base.promptMode, installed: true, ...over } as never;
    const s = agents.start(kind, 'w', '/tmp', prompt);
    return { agents, s, emit: (d: string) => emit(d), writes };
  }
  afterEach(() => {
    vi.useRealTimers();
  });

  test('確認画面で needs-attention になり attentionReason が付き、PTY には何も書かれない', async () => {
    const { s, emit, writes } = await setup('claude');
    emit(fixture('real-claude-trust-dialog.ansi'));
    expect(s.status).toBe('needs-attention');
    expect(s.attentionReason).toBeTruthy();
    vi.advanceTimersByTime(10_000);
    expect(s.status).toBe('needs-attention');
    expect(writes).toEqual([]);
  });

  test('ツール実行の許可確認は needs-attention になり、PTY へ何も送られない', async () => {
    for (const [id, f] of [['claude', 'fake-claude-permission.txt'], ['gemini', 'fake-gemini-permission.txt']] as const) {
      const { s, emit, writes } = await setup(id);
      emit(fixture(f));
      expect(s.status).toBe('needs-attention');
      expect(s.attentionReason).toContain('ツール実行の許可待ち');
      vi.advanceTimersByTime(10_000);
      expect(s.status).toBe('needs-attention');
      expect(writes).toEqual([]);
    }
  });

  test('ready モードの初期指示は needs-attention の間は書き込まれない', async () => {
    const { s, emit, writes } = await setup('claude', '指示', { readyPattern: 'Quick|trust' });
    emit(fixture('real-claude-trust-dialog.ansi'));
    expect(s.status).toBe('needs-attention');
    expect(writes).toEqual([]);
  });

  test('確認画面が消え通常画面が続くと静穏秒数の後に idle へ戻る（利用者の入力後）', async () => {
    const { agents, s, emit } = await setup('claude');
    emit(fixture('real-claude-trust-dialog.ansi'));
    expect(s.status).toBe('needs-attention');
    agents.input(s.id, '\r');
    emit('\x1b[2J' + 'x'.repeat(2500) + '\n> ');
    expect(s.status).toBe('running');
    expect(s.attentionReason).toBeUndefined();
    vi.advanceTimersByTime(2100);
    expect(s.status).toBe('idle');
    expect(s.attentionReason).toBeUndefined();
  });

  test('claude は ? for shortcuts が無くても静穏秒数で idle になる', async () => {
    const { s, emit } = await setup('claude');
    emit(fixture('real-claude-arg-idle.ansi'));
    vi.advanceTimersByTime(2100);
    expect(s.status).toBe('idle');
  });

  test('busyPattern が末尾にある間は静穏秒数が経っても idle にならない', async () => {
    const { s, emit } = await setup('claude');
    emit('working... esc to interrupt');
    vi.advanceTimersByTime(30_000);
    expect(s.status).toBe('running');
    emit('\n' + 'done '.repeat(40) + '\n> ');
    vi.advanceTimersByTime(2100);
    expect(s.status).toBe('idle');
  });

  test('wait は needs-attention で即返り理由を含む', async () => {
    const { agents, s, emit } = await setup('claude');
    const p = agents.wait(s.id, 'idle', 60_000);
    emit(fixture('real-claude-trust-dialog.ansi'));
    const r = await p;
    expect(r.timedOut).toBe(false);
    expect(r.session.status).toBe('needs-attention');
    expect(r.session.attentionReason).toBeTruthy();
  });

  // T1: 要対応の状態機械（確認 → 入力 → 消滅／新出力）
  test('確認文検出後、入力が無い間は出力が続いても要対応が続く', async () => {
    const { s, emit, writes } = await setup('claude');
    emit(fixture('real-claude-trust-dialog.ansi'));
    expect(s.status).toBe('needs-attention');
    emit(fixture('real-claude-arg-idle.ansi'));
    vi.advanceTimersByTime(60_000);
    expect(s.status).toBe('needs-attention');
    expect(writes).toEqual([]);
  });

  test('確認 → Enter 1回 → 作業継続で要対応から作業中に戻る', async () => {
    const { agents, s, emit, writes } = await setup('claude');
    emit(fixture('real-claude-trust-dialog.ansi'));
    expect(s.status).toBe('needs-attention');
    agents.input(s.id, '\r');
    expect(s.status).toBe('needs-attention'); // 入力しただけでは解除しない
    emit('\x1b[2J⏺ 作業を続けます\nesc to interrupt');
    expect(s.status).toBe('running');
    expect(s.attentionReason).toBeUndefined();
    expect(writes).toEqual(['\r']); // 送ったのは利用者の Enter だけ（自動 Yes なし）
  });

  test('入力後も確認文が画面に残り新しい出力も無ければ要対応のまま', async () => {
    const { agents, s, emit } = await setup('claude');
    emit(fixture('real-claude-trust-dialog.ansi'));
    agents.input(s.id, '\r');
    vi.advanceTimersByTime(60_000);
    expect(s.status).toBe('needs-attention');
    emit(fixture('real-claude-trust-dialog.ansi')); // 同じ確認画面の再描画は解除しない
    expect(s.status).toBe('needs-attention');
  });

  test('確認文が末尾2000文字より前に流れても入力前なら要対応を維持する', async () => {
    const { agents, s, emit } = await setup('claude');
    emit(fixture('real-claude-trust-dialog.ansi'));
    emit('y'.repeat(5000));
    emit('z'.repeat(5000));
    expect(s.status).toBe('needs-attention');
    vi.advanceTimersByTime(60_000);
    expect(s.status).toBe('needs-attention');
    agents.input(s.id, '\r');
    emit('next screen');
    expect(s.status).toBe('running');
  });

  test('自動で Yes を送る処理が呼ばれない', async () => {
    const { s, emit, writes } = await setup('claude', '指示', { readyPattern: 'Quick|trust' });
    emit(fixture('real-claude-trust-dialog.ansi'));
    emit('more');
    vi.advanceTimersByTime(120_000);
    expect(s.status).toBe('needs-attention');
    expect(writes).toEqual([]);
  });
});

describe('競合 Diff の左右決定（第5版Q Q1）', () => {
  test('帯の文言は左右決定関数と同じ所から生成される', async () => {
    const { conflictSides, conflictNote } = await import('../src/shared/conflictSides');
    const s = conflictSides('main', 'task/x');
    expect(s.left).toEqual({ ref: 'main', label: 'main' });
    expect(s.right).toEqual({ ref: 'HEAD', label: 'task/x' });
    expect(conflictNote('main', true)).toBe(`競合 · 左 ${s.left.label} 側 · 右 タスク側`);
    expect(conflictNote('main', false)).toBe(`競合 · 上 ${s.left.label} 側 · 下 タスク側`);
    const diffLayout = await import('../src/web/diffLayout');
    expect(diffLayout.conflictNote('dev', true)).toBe(conflictNote('dev', true));
  });
});

describe('deriveTaskState の conflict・discarded（第5版E3 T2）', () => {
  test('競合は conflict、Discard 済みは discarded', async () => {
    const { deriveTaskState } = await import('../src/shared/task');
    expect(deriveTaskState('running', { status: 'conflict' })).toBe('conflict');
    expect(deriveTaskState(undefined, { status: 'discarded' })).toBe('discarded');
  });
  test('既存の値は変わらない', async () => {
    const { deriveTaskState } = await import('../src/shared/task');
    expect(deriveTaskState('needs-attention', { status: 'active' })).toBe('attention');
    expect(deriveTaskState('idle', { status: 'active' })).toBe('waiting');
    expect(deriveTaskState('running', { status: 'active' })).toBe('working');
    expect(deriveTaskState('exited', { status: 'active' })).toBe('stopped');
    expect(deriveTaskState('running', { status: 'completed' })).toBe('done');
    expect(deriveTaskState(undefined, { status: 'active', demoState: 'attention' })).toBe('attention');
  });
});
