// T5: Merge の知らせと方式選択を Workspace とタスク画面で揃える
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { MergeConflictError } from '../src/web/errors';
import { MODES } from '../src/web/components/GitPanel';
import { completeTask, completeWithMode, mergeAsksConfirm, mergeModeChoices } from '../src/web/taskViewState';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

type Req = { m: string; choices?: Array<{ value: string; label: string }>; onChoice?: (v: string) => void };

const fakeApi = (calls: unknown[][], failWith?: unknown) =>
  ({ taskComplete: async (...a: unknown[]) => { calls.push(a); if (failWith) throw failWith; return {}; } }) as never;

describe('T5: Merge の知らせと方式選択', () => {
  test('競合中の Merge 拒否の知らせが「競合を直してから」になる', async () => {
    const api = fakeApi([], new MergeConflictError('取り込みに失敗: 衝突しました: a.ts', ['a.ts']));
    const r = await completeTask(api, 't1', () => true, undefined);
    expect(r.ok).toBe(false);
    expect((r as { error: string }).error).toContain('競合を直してから');
  });

  test('タスク画面の確認に「早送り／マージコミット」の選択が出る', async () => {
    const reqs: Req[] = [];
    await completeWithMode(fakeApi([]), 't1', ((m: string, o?: object) => (reqs.push({ m, ...o }), true)) as never, undefined);
    expect(reqs[0].choices?.map((c) => c.label)).toEqual(['早送り', 'マージコミット']);
  });

  test('確認が要らない（検証合格済み）ときも、方式だけの確認が出る', async () => {
    const reqs: Req[] = [];
    const passed = { id: 't1', workspaceId: 'w', verifyCommand: 'npm test', verifyResult: { ok: true, output: '', at: new Date().toISOString(), workspaceId: 'w', taskId: 't1' }, verifyFreshness: 'fresh' } as never;
    expect(mergeAsksConfirm(passed)).toBe(false);
    await completeWithMode(fakeApi([]), 't1', ((m: string, o?: object) => (reqs.push({ m, ...o }), true)) as never, passed);
    expect(reqs).toHaveLength(1);
    expect(reqs[0].choices).toBeDefined();
  });

  test('タスク画面と Workspace が同じ部品（MODES）を使う', () => {
    expect(mergeModeChoices().map((c) => c.value)).toEqual(MODES.map(([v]) => v));
    expect(read('src/web/components/WorkspaceView.tsx')).toContain('mergeModeChoices');
    expect(read('src/web/taskViewState.ts')).toContain('mergeModeChoices');
  });

  test('選んだ方式で Merge の API が呼ばれる', async () => {
    const calls: unknown[][] = [];
    await completeWithMode(fakeApi(calls),'t1', ((m: string, o?: Req) => { o?.onChoice?.('ff'); return true; }) as never, undefined);
    expect(calls[0][2]).toBe('ff');
    const calls2: unknown[][] = [];
    await completeWithMode(fakeApi(calls2),'t1', ((m: string, o?: Req) => { o?.onChoice?.('merge'); return true; }) as never, undefined);
    expect(calls2[0][2]).toBe('merge');
  });

  test('サーバーが方式を受け取って取り込みに渡す', () => {
    expect(read('src/server/taskManager.ts')).toMatch(/mergeUnlocked\(main\.path, ws\.branch, mode\)/);
    expect(read('src/server/routes/index.ts')).toMatch(/mode: body\.mode/);
  });
});
