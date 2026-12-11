import { tmpdir } from 'node:os';
import { describe, expect, it as baseIt } from 'vitest';
import { PtyGroup } from '../src/server/pty';

// PTY を確保できない環境（OS サンドボックス等）では PTY 依存のテストだけを skip する
const ptyAvailable = (() => {
  try {
    new PtyGroup().spawn('/bin/sh', ['-c', 'true'], tmpdir()).kill();
    return true;
  } catch {
    return false;
  }
})();
const it = baseIt.skipIf(!ptyAvailable);

describe('PtyGroup.closeAll', () => {
  it('複数の PTY をすべて終わらせ、時間内に返る', async () => {
    const group = new PtyGroup();
    const exits: number[] = [];
    const procs = [0, 1, 2].map((i) => {
      const p = group.spawn('/bin/sh', ['-c', 'sleep 30'], tmpdir());
      p.onExit(() => exits.push(i));
      return p;
    });
    // 終了の通知を受けても例外を投げないハンドラ（後始末後は呼ばれない）
    let handled = 0;
    for (const p of procs) {
      group.onData(p, () => {
        throw new Error('握りつぶされるはず');
      });
      group.onExit(p, () => handled++);
    }
    expect(group.size).toBe(3);
    const started = Date.now();
    await group.closeAll(2500);
    expect(Date.now() - started).toBeLessThan(3500);
    expect(group.size).toBe(0);
    expect(exits.sort()).toEqual([0, 1, 2]);
    expect(handled).toBe(0);
  });

  it('SIGHUP を無視する PTY も、上限を過ぎたら SIGKILL で終わらせる', async () => {
    const group = new PtyGroup();
    group.spawn('/bin/sh', ['-c', "trap '' HUP TERM INT; while :; do sleep 1; done"], tmpdir());
    await new Promise((r) => setTimeout(r, 300));
    const started = Date.now();
    await group.closeAll(500);
    expect(group.size).toBe(0);
    expect(Date.now() - started).toBeLessThan(3000);
  });

  baseIt('PTY が無くても返る', async () => {
    await new PtyGroup().closeAll();
  });
});
