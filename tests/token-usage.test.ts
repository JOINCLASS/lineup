// T2: Claude Code トークン集計と費用計算
import { createHash } from 'node:crypto';
import { computeCodexUsage, computeGeminiUsage } from '../src/server/tokenUsageAdapters';
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { claudeProjectDirName, computeLimitHits, computeTokenUsage } from '../src/server/tokenUsage';

const T0 = Date.parse('2026-01-01T00:10:00Z');
const T1 = Date.parse('2026-01-01T00:20:00Z');
const line = (ts: string, i: number, o: number, extra: object = {}) =>
  JSON.stringify({ timestamp: ts, message: { usage: { input_tokens: i, output_tokens: o, ...extra } } });

function setup() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'wb-tok-')));
  const work = '/tmp/some/work.space';
  const dir = join(home, '.claude', 'projects', claudeProjectDirName(work));
  mkdirSync(dir, { recursive: true });
  return { home, work, dir };
}
const base = (s: ReturnType<typeof setup>) => ({ agentKind: 'claude', workdir: s.work, startMs: T0, endMs: T1, homeDir: s.home });

describe('トークン集計', () => {
  test('範囲外・壊れた行・usage 無しを除いて合計する', async () => {
    const s = setup();
    writeFileSync(
      join(s.dir, 'a.jsonl'),
      [
        line('2026-01-01T00:05:00Z', 1000, 1000),
        line('2026-01-01T00:11:00Z', 10, 5, { cache_read_input_tokens: 100, cache_creation_input_tokens: 1 }),
        '{broken',
        JSON.stringify({ timestamp: '2026-01-01T00:12:00Z', message: { content: 'x' } }),
        line('2026-01-01T00:15:00Z', 20, 7),
        line('2026-01-01T00:25:00Z', 5000, 5000),
      ].join('\n'),
    );
    const r = await computeTokenUsage(base(s));
    expect(r.tokens).toEqual({ input: 30, output: 12, cacheRead: 100, cacheWrite: 1 });
    expect(r.cost).toBeNull();
  });

  test('対応外ディレクトリと外へ出るシンボリックリンクは読まれない', async () => {
    const s = setup();
    const other = join(s.home, '.claude', 'projects', 'other');
    mkdirSync(other, { recursive: true });
    writeFileSync(join(other, 'x.jsonl'), line('2026-01-01T00:11:00Z', 999, 999));
    const outside = join(s.home, 'secret.jsonl');
    writeFileSync(outside, line('2026-01-01T00:11:00Z', 888, 888));
    symlinkSync(outside, join(s.dir, 'link.jsonl'));
    writeFileSync(join(s.dir, 'ok.jsonl'), line('2026-01-01T00:11:00Z', 1, 2));
    const r = await computeTokenUsage(base(s));
    expect(r.tokens).toEqual({ input: 1, output: 2, cacheRead: 0, cacheWrite: 0 });
  });

  test('Claude Code 以外は tokens が null', async () => {
    const s = setup();
    writeFileSync(join(s.dir, 'a.jsonl'), line('2026-01-01T00:11:00Z', 1, 2));
    const r = await computeTokenUsage({ ...base(s), agentKind: 'codex' });
    expect(r).toEqual({ tokens: null, cost: null });
  });

  test('price があれば費用、無ければ null', async () => {
    const s = setup();
    writeFileSync(join(s.dir, 'a.jsonl'), line('2026-01-01T00:11:00Z', 1_000_000, 500_000));
    const r = await computeTokenUsage({ ...base(s), price: { input: 3, output: 15, currency: 'USD' } });
    expect(r.cost).toEqual({ amount: 10.5, currency: 'USD' });
    expect((await computeTokenUsage(base(s))).cost).toBeNull();
  });

  test('作業場パスがシンボリックリンクを含んでも、実パスのディレクトリから読む', async () => {
    const home = realpathSync(mkdtempSync(join(tmpdir(), 'wb-tok-')));
    const real = join(home, 'real-work');
    mkdirSync(real);
    const link = join(home, 'link-work');
    symlinkSync(real, link);
    const dir = join(home, '.claude', 'projects', claudeProjectDirName(real));
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'a.jsonl'), line('2026-01-01T00:11:00Z', 3, 4));
    const r = await computeTokenUsage({ agentKind: 'claude', workdir: link, startMs: T0, endMs: T1, homeDir: home });
    expect(r.tokens).toEqual({ input: 3, output: 4, cacheRead: 0, cacheWrite: 0 });
  });

  test('cacheRead・cacheWrite に明示単価があればそれで費用を計算する', async () => {
    const s = setup();
    writeFileSync(join(s.dir, 'a.jsonl'), line('2026-01-01T00:11:00Z', 0, 0, { cache_read_input_tokens: 1_000_000, cache_creation_input_tokens: 1_000_000 }));
    const r = await computeTokenUsage({ ...base(s), price: { input: 3, output: 15, cacheRead: 0.5, cacheWrite: 4, currency: 'USD' } });
    expect(r.cost).toEqual({ amount: 4.5, currency: 'USD' });
  });

  test('単価が無ければ入力単価の 0.1 倍・1.25 倍で計算する', async () => {
    const s = setup();
    writeFileSync(join(s.dir, 'a.jsonl'), line('2026-01-01T00:11:00Z', 0, 0, { cache_read_input_tokens: 1_000_000, cache_creation_input_tokens: 1_000_000 }));
    const r = await computeTokenUsage({ ...base(s), price: { input: 10, output: 15, currency: 'USD' } });
    expect(r.cost!.amount).toBeCloseTo(1 + 12.5);
  });

  test('ディレクトリが無ければ null（0 にしない）', async () => {
    const s = setup();
    const r = await computeTokenUsage({ ...base(s), workdir: '/nonexistent/dir' });
    expect(r).toEqual({ tokens: null, cost: null });
  });
});

// T4: Gemini / Codex アダプタ
describe('Gemini / Codex 使用量アダプタ', () => {
  const mk = () => realpathSync(mkdtempSync(join(tmpdir(), 'wb-tok4-')));
  const work = '/tmp/gem/work';
  const geminiDir = (home: string, w = work) => {
    const d = join(home, '.gemini', 'tmp', createHash('sha256').update(w).digest('hex'), 'chats');
    mkdirSync(d, { recursive: true });
    return d;
  };
  const gm = (ts: string, tokens?: object) => ({ id: ts, timestamp: ts, type: 'gemini', content: 'x', ...(tokens ? { tokens } : {}) });
  const opts = (home: string, w = work) => ({ workdir: w, startMs: T0, endMs: T1, homeDir: home });

  test('Gemini: 入力・出力・キャッシュを集計し、範囲外は除く', async () => {
    const home = mk();
    const d = geminiDir(home);
    writeFileSync(
      join(d, 'session-1.json'),
      JSON.stringify({
        sessionId: 's',
        messages: [
          { type: 'user', timestamp: '2026-01-01T00:11:00Z', content: 'hi' },
          gm('2026-01-01T00:05:00Z', { input: 9999, output: 9999, cached: 0, total: 0 }),
          gm('2026-01-01T00:11:00Z', { input: 100, output: 20, cached: 40, thoughts: 5, total: 125 }),
          gm('2026-01-01T00:15:00Z', { input: 50, output: 10, cached: 0, total: 60 }),
          gm('2026-01-01T00:30:00Z', { input: 7777, output: 7777, cached: 0, total: 0 }),
        ],
      }),
    );
    const r = await computeGeminiUsage(opts(home));
    expect(r).toEqual({ kind: 'usage', tokens: { input: 110, output: 30, cacheRead: 40, cacheWrite: 0 } });
  });

  test('Gemini: トークン欄が無い版は不明＋理由（推測しない）', async () => {
    const home = mk();
    const d = geminiDir(home);
    writeFileSync(join(d, 'old.json'), JSON.stringify({ messages: [gm('2026-01-01T00:11:00Z'), gm('2026-01-01T00:12:00Z')] }));
    const r = await computeGeminiUsage(opts(home));
    expect(r.kind).toBe('unknown');
    expect((r as { reason: string }).reason).toMatch(/tokens/);
  });

  test('Gemini: 別の作業ディレクトリの記録は集計されない', async () => {
    const home = mk();
    const d = geminiDir(home, '/tmp/other');
    writeFileSync(join(d, 'a.json'), JSON.stringify({ messages: [gm('2026-01-01T00:11:00Z', { input: 5, output: 5, cached: 0 })] }));
    expect((await computeGeminiUsage(opts(home))).kind).toBe('unknown');
  });

  const tc = (ts: string, last: object | null) =>
    JSON.stringify({ timestamp: ts, type: 'event_msg', payload: { type: 'token_count', info: last && { last_token_usage: last, total_token_usage: last } } });
  const meta = (cwd: string) => JSON.stringify({ timestamp: '2026-01-01T00:00:00Z', type: 'session_meta', payload: { cwd } });
  const codexFile = (home: string, name: string, lines: string[]) => {
    const d = join(home, '.codex', 'sessions', '2026', '01', '01');
    mkdirSync(d, { recursive: true });
    writeFileSync(join(d, name), lines.join('\n'));
  };

  test('Codex: token_count を集計（cached は入力から分離）、範囲外・別 cwd は除く', async () => {
    const home = mk();
    codexFile(home, 'rollout-a.jsonl', [
      meta(work),
      tc('2026-01-01T00:05:00Z', { input_tokens: 9999, cached_input_tokens: 0, output_tokens: 9999 }),
      tc('2026-01-01T00:11:00Z', { input_tokens: 100, cached_input_tokens: 30, output_tokens: 20, reasoning_output_tokens: 5 }),
      tc('2026-01-01T00:12:00Z', null),
      '{broken',
      tc('2026-01-01T00:15:00Z', { input_tokens: 10, cached_input_tokens: 0, output_tokens: 2 }),
      tc('2026-01-01T00:40:00Z', { input_tokens: 8888, cached_input_tokens: 0, output_tokens: 8888 }),
    ]);
    codexFile(home, 'rollout-b.jsonl', [meta('/tmp/else'), tc('2026-01-01T00:11:00Z', { input_tokens: 777, cached_input_tokens: 0, output_tokens: 777 })]);
    const r = await computeCodexUsage(opts(home));
    expect(r).toEqual({ kind: 'usage', tokens: { input: 80, output: 22, cacheRead: 30, cacheWrite: 0 } });
  });

  test('Codex: token_count に使用量欄が無い版は不明＋理由', async () => {
    const home = mk();
    codexFile(home, 'old.jsonl', [meta(work), JSON.stringify({ timestamp: '2026-01-01T00:11:00Z', type: 'event_msg', payload: { type: 'token_count' } })]);
    expect((await computeCodexUsage(opts(home))).kind).toBe('unknown');
  });

  test('Codex: 記録ディレクトリが無ければ不明', async () => {
    expect((await computeCodexUsage(opts(mk()))).kind).toBe('unknown');
  });

  describe('完了時の費用（computeTokenUsage 経由）', () => {
    const price = { input: 10, output: 20, currency: 'USD' };
    test('Codex のフィクスチャ使用ログで費用が付く', async () => {
      const home = mk();
      codexFile(home, 'r.jsonl', [meta(work), tc('2026-01-01T00:11:00Z', { input_tokens: 1_000_000, cached_input_tokens: 0, output_tokens: 500_000 })]);
      const r = await computeTokenUsage({ agentKind: 'codex', workdir: work, startMs: T0, endMs: T1, homeDir: home, price });
      expect(r.tokens).toEqual({ input: 1_000_000, output: 500_000, cacheRead: 0, cacheWrite: 0 });
      expect(r.cost).toEqual({ amount: 20, currency: 'USD' });
    });
    test('Gemini のフィクスチャ使用ログで費用が付く', async () => {
      const home = mk();
      writeFileSync(join(geminiDir(home), 's.json'), JSON.stringify({ messages: [gm('2026-01-01T00:11:00Z', { input: 1_000_000, output: 500_000, cached: 0 })] }));
      const r = await computeTokenUsage({ agentKind: 'gemini', workdir: work, startMs: T0, endMs: T1, homeDir: home, price });
      expect(r.cost).toEqual({ amount: 20, currency: 'USD' });
    });
    test('使用量が不明なら tokens・cost とも null', async () => {
      const r = await computeTokenUsage({ agentKind: 'gemini', workdir: work, startMs: T0, endMs: T1, homeDir: mk(), price });
      expect(r).toEqual({ tokens: null, cost: null });
    });
  });

  test('読み取りは指定ディレクトリ外に及ばない（外向きシンボリックリンクを辿らない）', async () => {
    const home = mk();
    const secret = join(home, 'secret.jsonl');
    writeFileSync(secret, [meta(work), tc('2026-01-01T00:11:00Z', { input_tokens: 555, cached_input_tokens: 0, output_tokens: 555 })].join('\n'));
    const d = join(home, '.codex', 'sessions');
    mkdirSync(d, { recursive: true });
    symlinkSync(secret, join(d, 'link.jsonl'));
    expect((await computeCodexUsage(opts(home))).kind).toBe('unknown');
    const g = geminiDir(home);
    const gsecret = join(home, 'g.json');
    writeFileSync(gsecret, JSON.stringify({ messages: [gm('2026-01-01T00:11:00Z', { input: 5, output: 5, cached: 0 })] }));
    symlinkSync(gsecret, join(g, 'l.json'));
    expect((await computeGeminiUsage(opts(home))).kind).toBe('unknown');
  });
});

describe('上限ヒットの抽出', () => {
  const fx = (n: string) => join(__dirname, 'fixtures', n);
  const range = { startMs: T0, endMs: T1 };
  const ZERO = { limitHits: 0, limitWaitMs: 0 };
  const hit = (ts: string, resetsAt: string) =>
    JSON.stringify({ timestamp: ts, rate_limit_info: { status: 'rejected', resetsAt } });

  test('ヒット 1 回', async () => {
    expect(await computeLimitHits({ file: fx('limit-hit-one.jsonl'), ...range })).toEqual({ limitHits: 1, limitWaitMs: 180000 });
  });
  test('複数回（重複除外・Unix 秒・rate_limit_error・期間外除外）', async () => {
    expect(await computeLimitHits({ file: fx('limit-hit-multi.jsonl'), ...range })).toEqual({ limitHits: 3, limitWaitMs: 360000 });
  });
  test('上限情報なしは 0 / 0', async () => {
    expect(await computeLimitHits({ file: fx('limit-none.jsonl'), ...range })).toEqual(ZERO);
  });
  test('壊れた行・存在しないファイルは 0', async () => {
    const s = setup();
    const f = join(s.dir, 'broken.jsonl');
    writeFileSync(f, '{broken\n');
    expect(await computeLimitHits({ file: f, ...range })).toEqual(ZERO);
    expect(await computeLimitHits({ file: join(s.dir, 'none.jsonl'), ...range })).toEqual(ZERO);
  });
  test('resetsAt が過去なら待ち 0（ヒットは数える）', async () => {
    const s = setup();
    const f = join(s.dir, 'past.jsonl');
    writeFileSync(f, hit('2026-01-01T00:12:00Z', '2026-01-01T00:11:00Z'));
    expect(await computeLimitHits({ file: f, ...range })).toEqual({ limitHits: 1, limitWaitMs: 0 });
  });
  test('待ちはタスク終了時刻で打ち切る', async () => {
    const s = setup();
    const f = join(s.dir, 'cap.jsonl');
    writeFileSync(f, hit('2026-01-01T00:18:00Z', '2026-01-01T01:00:00Z'));
    expect(await computeLimitHits({ file: f, ...range })).toEqual({ limitHits: 1, limitWaitMs: 120000 });
  });
});
