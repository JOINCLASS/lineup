/** エージェント終了時に SSE（event: run-completed）で流す完了イベントと、候補の使用量の共有型。 */

export type CompletionState = 'exited';

export interface RunCompletedData {
  runId: string;
  workspaceId: string;
  kind: string;
  branch: string;
  /** 終了状態（現状はプロセス終了のみ） */
  state: CompletionState;
  exitCode: number | null;
  /** 開始〜終了のミリ秒 */
  durationMs: number;
}

/** トークン数・費用。CLI 出力から取れない場合は null（0 や推測値にしない） */
export interface CandidateUsage {
  tokens: number | null;
  costUsd: number | null;
}
