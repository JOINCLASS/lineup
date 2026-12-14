// FR-4/FR-5: ready モードの待機とタイムアウト警告、immediate の即時書き込み
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, test } from 'vitest';
import { Agents, READY_TIMEOUT_MS } from '../src/server/agents';
import { spawnPty } from '../src/server/pty';

const ptyAvailable = (() => {
  try {
    spawnPty('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const ptyTest = test.skipIf(!ptyAvailable);

const made: Agents[] = [];
afterEach(async () => {
  while (made.length) await made.pop()!.stopAll();
});

const kind = (script: string, over: Record<string, unknown> = {}) =>
  ({ id: 'x', label: 'x', command: 'sh', args: ['-c', script], promptMode: 'ready', readyPattern: 'READY>', installed: true, ...over }) as never;
const mk = (timeout?: number) => {
  const a = new Agents(60_000);
  if (timeout !== undefined) a.readyTimeoutMs = timeout;
  made.push(a);
  return a;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// 端末のエコーで書き込みを観測する。cat が入力を返すのでなく、tty のエコーで見える
const delayedBanner = (delay: number) => `sleep ${delay}; echo READY\\>; cat`;

describe('prompt delivery', () => {
  test('タイムアウトは既定 15 秒の定数で、変更可能', () => {
    expect(READY_TIMEOUT_MS).toBe(15_000);
    const a = new Agents(1000);
    expect(a.readyTimeoutMs).toBe(15_000);
    a.readyTimeoutMs = 5;
    expect(a.readyTimeoutMs).toBe(5);
  });

  ptyTest('ready: readyPattern の出力後に書き込まれる', async () => {
    const a = mk(10_000);
    const warnings: string[] = [];
    a.onWarning = (_i, m) => warnings.push(m);
    const s = a.start(kind(delayedBanner(0.6)), 'w1', tmpdir(), 'PROMPT-A');
    await sleep(200);
    expect(a.output(s.id, 4000, true)).not.toContain('PROMPT-A');
    const r = await a.waitPattern(s.id, /PROMPT-A/, 5000);
    expect(r.timedOut).toBe(false);
    expect(warnings).toEqual([]);
  });

  ptyTest('ready: 出力が無ければタイムアウト後に書き込まれ警告が出る', async () => {
    const a = mk(400);
    const warnings: string[] = [];
    a.onWarning = (_i, m) => warnings.push(m);
    const s = a.start(kind('cat'), 'w1', tmpdir(), 'PROMPT-B');
    await sleep(100);
    expect(a.output(s.id, 4000, true)).not.toContain('PROMPT-B');
    expect(warnings).toEqual([]);
    const r = await a.waitPattern(s.id, /PROMPT-B/, 5000);
    expect(r.timedOut).toBe(false);
    expect(warnings).toHaveLength(1);
  });

  ptyTest('immediate: 起動直後に書き込まれる', async () => {
    const a = mk(10_000);
    const s = a.start(kind('cat', { promptMode: 'immediate' }), 'w1', tmpdir(), 'PROMPT-C');
    const r = await a.waitPattern(s.id, /PROMPT-C/, 3000);
    expect(r.timedOut).toBe(false);
  });

  ptyTest('ready 待機中も start は即座に返り、他の操作をブロックしない', async () => {
    const a = mk(10_000);
    const t0 = Date.now();
    const s = a.start(kind(delayedBanner(2)), 'w1', tmpdir(), 'PROMPT-D');
    expect(Date.now() - t0).toBeLessThan(500);
    expect(a.list('w1')).toHaveLength(1);
    expect(a.position(s.id)).toBeGreaterThanOrEqual(0);
    a.stop(s.id);
    const r = await a.wait(s.id, 'exited', 3000);
    expect(r.timedOut).toBe(false);
  });
});

// T4: needs-attention の間は書き込まず、解消後に配送する。wait は即返る
describe('T4 needs-attention と指示の配送', () => {
  const attn = (script: string) =>
    kind(script, {
      busyPattern: 'esc to interrupt',
      attentionPatterns: [{ pattern: 'Do you trust', reason: '信頼していません。端末で Yes を選んでください' }],
      quietSeconds: 0.3,
    });
  const dialog = 'echo "Do you trust this folder?"; ';

  ptyTest('確認画面の間は ready 指示が書き込まれない', async () => {
    const a = mk(300);
    const s = a.start(attn(`${dialog}cat`), 'w1', tmpdir(), 'PROMPT-E');
    await sleep(900); // readyTimeout を過ぎても書かない
    expect(a.list('w1')[0].status).toBe('needs-attention');
    expect(a.output(s.id, 4000, true)).not.toContain('PROMPT-E');
  });

  ptyTest('確認画面が解消され入力待ちになった時点で書き込まれる', async () => {
    const a = mk(10_000);
    const s = a.start(attn(`${dialog}sleep 0.5; yes 'ordinary screen line' | head -n 200; echo READY\\>; cat`), 'w1', tmpdir(), 'PROMPT-F');
    await sleep(200);
    expect(a.output(s.id, 4000, true)).not.toContain('PROMPT-F');
    a.input(s.id, 'y'); // 利用者が確認に答える（入力後に画面が変わると要対応が解ける）
    const r = await a.waitPattern(s.id, /PROMPT-F/, 5000);
    expect(r.timedOut).toBe(false);
  });

  ptyTest('wait は needs-attention でタイムアウトを待たず理由つきで返る', async () => {
    const a = mk(10_000);
    const s = a.start(attn(`${dialog}cat`), 'w1', tmpdir());
    const t0 = Date.now();
    const r = await a.wait(s.id, 'idle', 8000);
    expect(Date.now() - t0).toBeLessThan(3000);
    expect(r.timedOut).toBe(false);
    expect(r.session.status).toBe('needs-attention');
    expect(r.session.attentionReason).toContain('Yes');
  });

  ptyTest('wait は通常の入力待ちで従来どおり返る', async () => {
    const a = mk(10_000);
    const s = a.start(attn('echo hello; cat'), 'w1', tmpdir());
    const r = await a.wait(s.id, 'idle', 5000);
    expect(r.timedOut).toBe(false);
    expect(r.session.status).toBe('idle');
    expect(r.session.attentionReason).toBeUndefined();
  });
});
