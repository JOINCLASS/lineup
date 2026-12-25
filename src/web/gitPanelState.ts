// 変更一覧・commit・merge・push/PR の画面ロジック（UI から切り離してテストできるようにする）
import type { createApi } from './api';
import { BaseBranchMismatchError, MergeConflictError } from './errors';
import { humanizeGitOutput } from './gitOutput';
import type { Capabilities, Change } from './types';

type Api = ReturnType<typeof createApi>;
export type MergeMode = 'ff' | 'merge';
/** Merge の方式の選択肢（値・名前・説明）。Workspace とタスク画面が同じ表を使う */
export const MODES: readonly (readonly [MergeMode, string, string])[] = [
  ['ff', '早送り', '履歴を一直線にする（早送りできないときは中止）'],
  ['merge', 'マージコミット', 'マージコミットを作って取り込む'],
];
/** 確認ダイアログの方式の選択肢（confirm の choices にそのまま渡す） */
export const mergeModeChoices = () => MODES.map(([value, label, help]) => ({ value, label, help }));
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

/** merge の途中（merging）は、Stage 0 件でも「Merge を確定する」Commit ができる */
export const canCommit = (message: string, stagedCount: number, merging = false): boolean => message.trim() !== '' && (stagedCount > 0 || merging);

export async function runCommit(api: Api, id: string, message: string, stagedCount: number, merging = false): Promise<void> {
  if (!canCommit(message, stagedCount, merging)) throw new Error('メッセージを入力し、commit するファイルを選んでください');
  await api.commit(id, message.trim());
}

/** merge する。衝突は例外にせず衝突ファイル一覧つきで返す */
export async function runMerge(api: Api, id: string, mode: MergeMode): Promise<MergeOutcome> {
  try {
    await api.merge(id, mode);
    return { ok: true };
  } catch (e) {
    if (e instanceof MergeConflictError) return { ok: false, reason: humanizeGitOutput(e.message), conflicts: e.conflicts };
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
/** 表示幅で数える（全角・日本語は 2、半角は 1） */
export const charWidth = (ch: string): number => {
  const c = ch.codePointAt(0) ?? 0;
  return (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe6f) || (c >= 0xff00 && c <= 0xff60) || (c >= 0xffe0 && c <= 0xffe6) || (c >= 0x1f300 && c <= 0x1faff) || (c >= 0x20000 && c <= 0x3fffd) ? 2 : 1;
};
export const subjectLength = (message: string): number => Array.from(message.split('\n')[0]).reduce((n, ch) => n + charWidth(ch), 0);

/** Commit の書きかけを Workspace ごとにブラウザへ保存する */
const draftKey = (id: string) => `wb.commit.draft:${id}`;
export function loadCommitDraft(id: string): string {
  try { return localStorage.getItem(draftKey(id)) ?? ''; } catch { return ''; }
}
export function saveCommitDraft(id: string, msg: string): void {
  try { if (msg) localStorage.setItem(draftKey(id), msg); else localStorage.removeItem(draftKey(id)); } catch { /* 保存できなくても入力は続けられる */ }
}

/** Merge の途中は main 側から入ったファイルも Stage 済みに並ぶ。下書きにはタスク自身の変更（own）にあるものだけを使う */
export function ownChangedFiles<T extends { path: string }>(staged: T[], own: { path: string }[] | undefined | null): T[] {
  if (!own) return staged;
  const set = new Set(own.map((c) => c.path));
  return staged.filter((c) => set.has(c.path));
}

/** 「下書き」: 題名＝件名、本文＝Stage 済みファイル一覧（`M src/a.ts` 形式）＋元の指示の先頭 200 文字。手元の情報だけで作る */
export function draftMessage(title: string, staged: { path: string; status: string }[]): string {
  // 指示（prompt）の写しは入れない。題名と変えたファイルだけにする
  const files = staged.map((c) => `- ${c.path}`).join('\n');
  return files ? `${title}\n\n変えたファイル:\n${files}` : title;
}

export const COMMIT_PLACEHOLDER = ['件名（1 行目）', '', '本文：何を・なぜ変えたか'].join('\n');
