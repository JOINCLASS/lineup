// 変更一覧・commit・merge・push/PR の画面ロジック（UI から切り離してテストできるようにする）
import type { createApi } from './api';
import { BaseBranchMismatchError, MergeConflictError } from './errors';
import type { Capabilities, Change } from './types';

type Api = ReturnType<typeof createApi>;
export type MergeMode = 'ff' | 'merge';
/** Merge 前の検証の状態。実行中、または結果（ok） */
export type VerifyState = { phase: 'running' } | { phase: 'done'; ok: boolean };
export type MergeOutcome = { ok: true } | { ok: false; reason: string; conflicts: string[] };

/** チェック状態を反転する: stage 済みなら unstage、未 stage なら stage */
/** 重なって走る取得のうち、最後に始めたものの結果だけを反映する（古い応答による上書きを防ぐ） */
export function latestOnly<T>(apply: (v: T) => void): (p: Promise<T>) => Promise<void> {
  let seq = 0;
  return (p) => {
    const mine = ++seq;
    return p.then((v) => {
      if (mine === seq) apply(v);
    });
  };
}

export const toggleStage = (api: Api, id: string, c: Change) => (c.staged ? api.unstage(id, [c.path]) : api.stage(id, [c.path]));

export const canCommit = (message: string, stagedCount: number): boolean => message.trim() !== '' && stagedCount > 0;

export async function runCommit(api: Api, id: string, message: string, stagedCount: number): Promise<void> {
  if (!canCommit(message, stagedCount)) throw new Error('メッセージを入力し、commit するファイルを選んでください');
  await api.commit(id, message.trim());
}

/** merge する。衝突は例外にせず衝突ファイル一覧つきで返す */
export async function runMerge(api: Api, id: string, mode: MergeMode): Promise<MergeOutcome> {
  try {
    await api.merge(id, mode);
    return { ok: true };
  } catch (e) {
    if (e instanceof MergeConflictError) return { ok: false, reason: e.message, conflicts: e.conflicts };
    if (e instanceof BaseBranchMismatchError) return { ok: false, reason: e.message, conflicts: [] };
    throw e;
  }
}

/** push・PR ボタンを出すか。remote と gh の両方がある場合のみ */
export const showRemoteActions = (caps: Capabilities | null): boolean => !!caps && caps.remote && caps.gh;

/** 確認ダイアログで OK のときだけ実行する。キャンセルなら何も呼ばず false */
export async function confirmAndRun<T>(confirm: (message: string) => boolean | Promise<boolean>, message: string, run: () => Promise<T>): Promise<boolean> {
  if (!(await confirm(message))) return false;
  await run();
  return true;
}

/** 件名（1 行目）の推奨上限。超えても Commit は止めない */
export const SUBJECT_LIMIT = 72;
export const subjectLength = (message: string): number => Array.from(message.split('\n')[0]).length;

/** 「下書き」: 題名＝件名、本文＝Stage 済みファイル一覧（`M src/a.ts` 形式）＋元の指示の先頭 200 文字。手元の情報だけで作る */
export function draftMessage(title: string, staged: { path: string; status: string }[], prompt: string): string {
  const files = staged.map((c) => `${c.status === '?' ? 'A' : c.status} ${c.path}`).join('\n');
  const body = [files, prompt.trim().slice(0, 200)].filter(Boolean).join('\n\n');
  return body ? `${title}\n\n${body}` : title;
}

export const COMMIT_PLACEHOLDER = ['件名（1 行目）', '', '本文：何を・なぜ変えたか'].join('\n');
