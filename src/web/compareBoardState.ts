import type { createApi } from './api';
import type { RunCompareData } from './types';

type Api = ReturnType<typeof createApi>;

/** 検証を実行し、保存された結果を含む比較データを取り直す */
export async function runVerifyAndReload(api: Api, runId: string, command?: string): Promise<RunCompareData> {
  await api.verifyRun(runId, command);
  return api.runCompare(runId);
}
