// T8: サイドバーの「Agent n / 上限」は Agent が動いているタスクだけを数える（競合は止まっているので数えない）
import { describe, expect, test } from 'vitest';
import { runningCount } from '../src/web/sidebarState';
import { loadLineupDemo } from '../src/server/lineupDemo';
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const mk = (status: string, state?: string) => ({ status, state }) as never;

describe('runningCount', () => {
  test('競合は数えない', () => {
    expect(runningCount([mk('conflict'), mk('active', 'working'), mk('active', 'waiting')])).toBe(2);
  });
  test('見本データを画面と同じ数え方（status・state）で数えても上限 4 未満', () => {
    const d = loadLineupDemo({ env: { LINEUP_DEMO: '1' }, dev: true, baseDir: realpathSync(mkdtempSync(join(tmpdir(), 'wb-rc-'))) })!;
    const rows = d.tasks.map((t) => ({ status: t.status, state: d.stateOf(t.id) }) as never);
    expect(runningCount(rows)).toBeLessThan(4);
  });
});
