// T2: Claude Code トークン集計と費用計算
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { claudeProjectDirName, computeTokenUsage } from '../src/server/tokenUsage';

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
