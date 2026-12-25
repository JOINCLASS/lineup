import type { createApi } from './api';
import { isFailedTask, verifyOf, type Task, type VerifyResult } from '../shared/task';
import { errorMessage, MergeConflictError } from './errors';
import { mergeModeChoices, type MergeMode } from './gitPanelState';

type Api = ReturnType<typeof createApi>;
export type Outcome = { ok: true; href?: string } | { ok: false; cancelled?: boolean; error?: string; runVerify?: boolean };

const fail = (e: unknown): Outcome => ({ ok: false, error: errorMessage(e) });

/** Merge が競合で断られた知らせか（mergeFail の文、または API の文）。競合の帯が同じことを出すので、帯では重ねない */
export const isMergeConflictError = (message: string): boolean => /^Base branch と競合しています|^取り込みに失敗: 衝突しました/.test(message);

/** Merge の失敗。競合は API の文（「取り込みに失敗: 衝突しました: …」）をそのまま出さず、直し方つきの文にする */
const mergeFail = (e: unknown): Outcome =>
  e instanceof MergeConflictError && e.conflicts.length > 0
    ? { ok: false, error: `Base branch と競合しています（${e.conflicts.join(', ')}）。Workspace で競合を直してから Stage・Commit して、もう一度 Merge してください` }
    : fail(e);

/** 追加の指示（空は送らない） */
export async function sendInstruction(api: Api, id: string, text: string): Promise<Outcome> {
  const message = text.trim();
  if (!message) return { ok: false, error: '指示を入力してください' };
  try {
    await api.taskMessage(id, message);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function runVerify(api: Api, id: string): Promise<{ ok: true; result: VerifyResult } | { ok: false; error: string }> {
  try {
    return { ok: true, result: await api.taskVerify(id) };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export { mergeModeChoices };
type ConfirmOpts = { title?: string; confirmLabel?: string; extraLabel?: string; danger?: boolean; choices?: Array<{ value: string; label: string; help?: string }>; choice?: string; onChoice?: (v: string) => void };
type Confirm = (m: string, o?: ConfirmOpts) => boolean | 'extra' | Promise<boolean | 'extra'>;
type Step = string | [string, ConfirmOpts];

async function confirmed(confirm: Confirm, messages: Step[], run: () => Promise<unknown>): Promise<Outcome> {
  for (const m of messages) {
    const [text, opts] = typeof m === 'string' ? [m, undefined] : m;
    const r = await confirm(text, opts);
    if (r === 'extra') return { ok: false, cancelled: true, runVerify: true };
    if (!r) return { ok: false, cancelled: true };
  }
  try {
    await run();
    return { ok: true, href: '/' };
  } catch (e) {
    return mergeFail(e);
  }
}

type VerifyTask = { status?: Task['status'] } & Pick<Task, 'id' | 'workspaceId' | 'verifyCommand' | 'verifyResult' | 'verifyFreshness'> & { changes?: { files: number }; exitCode?: number; demoExitCode?: number };

/** 検証が要るのに不合格・未実行のときの Merge 確認の理由（要らない・合格なら null） */
export function unverifiedReason(task?: VerifyTask): string | null {
  if (!task?.verifyCommand) return null;
  const v = verifyOf(task);
  if (!v) return '検証は未実行。';
  if (task.verifyFreshness === 'stale') return '検証が古い（コードが変わった）。';
  return v.ok ? null : '検証が不合格です。';
}

/** 確認の後に commit・取り込み。検証が不合格・未実行なら理由つきの確認を重ね、了承したときだけ了承フラグを送る */
export function completeTask(api: Api, id: string, confirm: Confirm, task?: VerifyTask, call?: (ack?: boolean) => Promise<unknown>) {
  const reason = unverifiedReason(task);
  const run = call ?? ((ack?: boolean) => api.taskComplete(id, ack));
  return confirmed(confirm, mergeSteps(task, reason), () => run(reason ? true : undefined));
}

/** タスク画面の Merge: 確認に方式の選択（Workspace と同じ選択肢）を付け、選んだ方式で API を呼ぶ。確認が出ない（検証合格済み）ときも方式だけの確認を出す */
export function completeWithMode(api: Api, id: string, confirm: Confirm, task: VerifyTask | undefined) {
  const reason = unverifiedReason(task);
  let mode: MergeMode = 'merge';
  const withMode = (o: ConfirmOpts = {}): ConfirmOpts => ({ ...o, choices: mergeModeChoices(), choice: mode, onChoice: (v) => { mode = v as MergeMode; } });
  const steps = mergeSteps(task, reason);
  const base: Step[] = steps.length === 0 ? [['変更を Commit して取り込みます。', { title: 'Merge しますか', confirmLabel: 'Merge する' }]] : steps;
  const all = base.map((st): Step => {
    const [text, o] = typeof st === 'string' ? [st, undefined] : st;
    return [text, task?.changes?.files === 0 ? (o ?? {}) : withMode(o)]; // 変更なしの完了は取り込みが無いので方式は聞かない
  });
  return confirmed(confirm, all, () => api.taskComplete(id, reason ? true : undefined, mode));
}

/** completeTask が確認ダイアログを出すか（合格済みで検証コマンドがあるときは出さない） */
export const mergeAsksConfirm = (task?: VerifyTask): boolean => mergeSteps(task, unverifiedReason(task)).length > 0;

/** Merge の確認。Agent が落ちた（終了コード ≠ 0）タスクは、確認の文で失敗に触れる（実績も失敗のまま残る） */
function mergeSteps(task: VerifyTask | undefined, reason: string | null): Step[] {
  const steps = mergeStepsBase(task, reason);
  const code = task?.exitCode ?? task?.demoExitCode;
  if (!task || !isFailedTask(task)) return steps;
  const note = `Agent は終了コード ${code} で失敗して止まっています。完了にしても実績は失敗のまま残ります。`;
  if (steps.length === 0) return [[note, { title: '失敗したタスクを完了にしますか', confirmLabel: '完了にする' }]];
  return steps.map((st, i): Step => {
    if (i > 0) return st;
    const [text, o] = typeof st === 'string' ? [st, undefined] : st;
    return [`${note}${text}`, { ...o, title: `失敗したタスクを${o?.title ?? '完了にしますか'}` }];
  });
}

/** Merge の確認（設計 7.15 の表）。1回だけ出す。合格済みは確認なし */
function mergeStepsBase(task: VerifyTask | undefined, reason: string | null): Step[] {
  const files = task?.changes?.files;
  if (files === 0) return [['Workspace に変更がありません。完了にすると Workspace を削除します。', { title: '変更なしで完了にしますか', confirmLabel: '完了にする' }]];
  const cmd = task?.verifyCommand;
  const into = `Merge すると、${files ?? 0} ファイルの変更が main に入ります。`;
  if (!reason && task?.status === 'conflict') return [['Base branch との競合は解消済みです。解消した内容を含めて Commit し、Merge します。', { title: 'もう一度 Merge しますか', confirmLabel: 'Merge する' }]];
  if (!reason) return cmd ? [] : [['変更を Commit して Merge します。', { title: 'Merge しますか', confirmLabel: 'Merge する' }]];
  const v = task ? verifyOf(task) : undefined;
  if (!v) return [[`検証コマンド ${cmd} はまだ実行していません。${into}`, { title: '検証を実行せずに Merge しますか', confirmLabel: 'Merge する', extraLabel: '検証を実行' }]];
  if (task?.verifyFreshness === 'stale') return [[`検証コマンド ${cmd} の結果は、コードが変わる前のもので古い状態です（再実行が必要）。${into}`, { title: '検証が古いまま Merge しますか', confirmLabel: 'Merge する', extraLabel: '検証を実行' }]];
  const ago = relativeTime(v.at, Date.now());
  const when = ago === 'たった今' ? 'たった今失敗しました' : `${ago}に失敗しました`;
  return [[`${cmd} が ${when}。Merge すると、失敗したままの変更が main に入ります。`, { title: '検証が失敗したまま Merge しますか', confirmLabel: '失敗のまま Merge する', extraLabel: '検証を実行', danger: true }]];
}

/** 確認の後にエージェントを止め、作業場とブランチを破棄する。未コミットの変更があれば失われる旨を示して了承を得る */
export function abortTask(api: Api, id: string, confirm: Confirm, opts: { dirty?: boolean; name?: string; branch?: string; files?: number } = {}) {
  // 16 進の Workspace ID は利用者に意味が無い。ブランチ名を出す（取れなければ名前を付けない）
  const target = opts.branch ? `Workspace（ブランチ ${opts.branch}）` : 'Workspace';
  const message = `${target}と、まだ Merge していない変更（${opts.files ?? 0} ファイル）を削除します。元に戻せません。`;
  const ask: Step = [message, { title: 'このタスクを Discard しますか', confirmLabel: 'Discard する', danger: true }];
  return confirmed(confirm, [ask], () => api.taskAbort(id, opts.dirty ? true : undefined));
}

/** 競合の帯「Agent に直させる」で追加の指示として送る固定文（利用者入力は連結しない） */
export const CONFLICT_FIX_PROMPT =
  'Base branch との競合で Merge できませんでした。競合しているファイルを確認して解消し、コミットしてください。';

/** 「Agent に直させる」: サーバーが Base を取り込み、競合ファイル名つきの指示を送る。失敗時はエラー（指示は送られない） */
export async function fixByAgent(api: Api, id: string): Promise<Outcome> {
  try {
    await api.taskConflictFix(id);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** 「Workspace で直す」: 同じ準備の後、競合ファイルを開く href を返す */
export async function fixInWorkspace(api: Api, id: string, workspaceId: string, knownFiles: string[] = []): Promise<Outcome> {
  try {
    const r = await api.taskConflictPrepare(id);
    const base = `/workspaces/${encodeURIComponent(workspaceId)}`;
    const first = r.files[0] ?? knownFiles[0];
    return { ok: true, href: first ? `${base}?file=${encodeURIComponent(first)}` : base };
  } catch (e) {
    return fail(e);
  }
}

/** Diff に最初に開くファイル。選択が有効ならそれ、無ければ先頭 */
export function firstFile(changes: Array<{ path: string }>, selected: string | null): string | null {
  if (selected && changes.some((c) => c.path === selected)) return selected;
  return changes[0]?.path ?? null;
}

/** 保存した unified diff（複数ファイル）から 1 ファイル分の hunk 本文（@@ 以降）を取り出す。無ければ null */
export function savedFileDiff(text: string, path: string): string | null {
  for (const section of text.split(/^(?=diff --git )/m)) {
    const head = section.split('\n', 1)[0];
    if (!head.endsWith(` b/${path}`)) continue;
    const at = section.search(/^@@ /m);
    return at < 0 ? '' : section.slice(at).replace(/\n+$/, '');
  }
  return null;
}

/** 見本モード専用: 見本タスクの変更ファイル（通常のタスクは空） */
export function demoChanges(t: Pick<Task, 'demoDiff'>): Array<{ path: string; status: string }> {
  return Object.keys(t.demoDiff ?? {}).map((path) => ({ path, status: 'A' })); // 見本の worktree ではどれも main に無い新規。Workspace の表記と合わせる
}

/** 見本モード専用: ファイルの擬似差分。無ければ null */
export function demoDiffText(t: Pick<Task, 'demoDiff'>, path: string): string | null {
  return t.demoDiff?.[path] ?? null;
}

/** 見本モード専用: 擬似の Terminal 出力。無ければ null */
export function demoOutputText(t: Pick<Task, 'demoOutput'>): string | null {
  return t.demoOutput && t.demoOutput.length > 0 ? t.demoOutput.join('\n') : null;
}

/** 「3分前」形式の相対時刻 */
export function relativeTime(iso: string, now: number): string {
  const ms = now - Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return 'たった今';
  if (s < 3600) return `${Math.floor(s / 60)}分前`;
  if (s < 86400) return `${Math.floor(s / 3600)}時間前`;
  return `${Math.floor(s / 86400)}日前`;
}

/** ホバーで出す現地時刻（2026年12月13日 14:02） */
export function localTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** パンくずの題名の確定。空は拒否、変わらなければ API を呼ばない */
export async function renameTask(api: Api, id: string, input: string, current: string): Promise<{ ok: true; title: string; unchanged?: true } | { ok: false; error: string }> {
  const title = input.trim();
  if (!title) return { ok: false, error: '題名を入力してください' };
  if (title === current) return { ok: true, title, unchanged: true };
  try {
    const t = await api.taskRename(id, title);
    return { ok: true, title: t.title ?? title };
  } catch (e) {
    return { ok: false, error: errorMessage(e) };
  }
}

export type MergeGateInput = { state: string; verify: 'none' | 'failed' | 'passed' | 'unneeded' };
export interface MergeGate { allowed: boolean; reason?: string; needsConfirm: boolean; primary: boolean }

/** Merge の可否。作業中・検証中は不可、未実行・失敗は確認つき、primary は合格のときだけ */
export function mergeGate({ state, verify }: MergeGateInput): MergeGate {
  if (state === 'attention') return { allowed: false, reason: 'Agent が確認画面で止まっています。Terminal で答えてから Merge します', needsConfirm: false, primary: false };
  if (state === 'working') return { allowed: false, reason: 'Agent の作業中は Merge できません。作業が終わるまで待ちます', needsConfirm: false, primary: false };
  if (state === 'verifying') return { allowed: false, reason: '検証の実行中は Merge できません。終わるまで待ちます', needsConfirm: false, primary: false };
  return { allowed: true, needsConfirm: verify === 'none' || verify === 'failed', primary: verify === 'passed' };
}

/** Agent を止めるときの確認の本文。見出し（「Agent を停止しますか」）をなぞらず、何が止まり何が残るかを述べる */
export const STOP_AGENT_MESSAGE = '実行中の作業は途中で止まります。Workspace とここまでの変更は残るので、あとで Agent を起動し直せます。';

/** 「…」メニューの項目（状態ごと）。Workspace が残る状態だけ「Workspace を開く」、Agent が動く状態だけ「Agent を停止」を出す（設計 9.3.3） */
export const MORE_MENU_TABLE = {
  attention: ['rename', 'branch', 'stats', 'duplicate', 'workspace', 'stop'],
  waiting: ['rename', 'branch', 'stats', 'duplicate', 'workspace', 'stop'],
  working: ['rename', 'branch', 'stats', 'duplicate', 'workspace', 'stop'],
  stopped: ['rename', 'branch', 'stats', 'duplicate', 'workspace'],
  conflict: ['rename', 'branch', 'stats', 'duplicate', 'workspace'],
  done: ['rename', 'branch', 'stats', 'duplicate'],
  discarded: ['rename', 'branch', 'stats', 'duplicate'],
} as const;
export type MoreMenuItem = 'rename' | 'branch' | 'stats' | 'duplicate' | 'workspace' | 'stop';
export const moreMenuItems = (state: keyof typeof MORE_MENU_TABLE): readonly MoreMenuItem[] => MORE_MENU_TABLE[state];
