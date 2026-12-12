import type { createApi } from './api';

type Api = ReturnType<typeof createApi>;

export interface CreateForm {
  branch: string;
  baseBranch: string;
  setupCommands: string;
}

/** 承認待ちの準備コマンド（作業場は作成済みで、承認されるまで実行されない） */
export interface PendingSetup {
  workspaceId: string;
  hash: string;
  commands: string;
}

/** ブランチ一覧（既定は現在ブランチ）と、リポジトリ設定の準備コマンドを初期値として読む */
export async function loadCreateOptions(api: Api): Promise<{ branches: string[]; baseBranch: string; setupCommands: string }> {
  const [b, repo] = await Promise.all([api.branches(), api.repo().catch(() => null)]);
  return { branches: b.branches, baseBranch: b.current ?? b.branches[0] ?? '', setupCommands: repo?.setupCommands ?? '' };
}

export async function submitCreate(api: Api, form: CreateForm) {
  const ws = await api.createWorkspace(form.branch, {
    baseBranch: form.baseBranch || undefined,
    setupCommands: form.setupCommands.trim() ? form.setupCommands : undefined,
  });
  const s = ws.setup;
  // 同じ内容（同じハッシュ）の承認はサーバーがリポジトリごとに記録し、2 回目は承認待ちにせず実行へ進める。
  // 画面は承認待ちが返ったときだけ聞く（自動で承認を送らない）
  const pending: PendingSetup | undefined = s?.state === 'pending' && s.hash ? { workspaceId: ws.id, hash: s.hash, commands: s.commands } : undefined;
  return { workspace: ws, pending };
}

export function approveSetup(api: Api, p: PendingSetup) {
  return api.approveSetup(p.workspaceId, p.hash);
}
