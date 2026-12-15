import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

type Env = Record<string, string | undefined>;

/**
 * Terminal を起動するときの環境。見本（demo）のときだけ、ユーザー名・ホスト名の出ないプロンプトにする。
 * zsh は空の一時フォルダを ZDOTDIR にして実ユーザーの rc を読ませず PROMPT を固定、bash は PS1 を固定。
 * demo でなければ env をそのまま返す（実ユーザーの shell 設定は変えない）。
 */
export function shellLaunchEnv(shell: string, env: Env, demo: boolean): Env {
  if (!demo) return env;
  const name = basename(shell);
  if (name === 'zsh') {
    // 実ユーザーの rc は読ませない一時フォルダ。zsh は環境変数の PROMPT を取り込まないため、.zshrc だけ置いて固定する
    const dir = mkdtempSync(join(tmpdir(), 'lineup-zdot-'));
    writeFileSync(join(dir, '.zshrc'), "PROMPT='$ '\n");
    return { ...env, ZDOTDIR: dir, PROMPT: '$ ' };
  }
  if (name === 'bash') return { ...env, PS1: '$ ' };
  return env;
}
