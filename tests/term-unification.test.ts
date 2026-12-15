import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { shellLaunchEnv } from '../src/server/shellEnv';

describe('Terminal の起動環境（demo のときだけプロンプトを短くする）', () => {
  const base = { HOME: '/home/u', PATH: '/bin' };
  const DOLLAR = '$ ';
  it('demo の zsh は ZDOTDIR が空の一時フォルダで PROMPT が $', () => {
    const e = shellLaunchEnv('/bin/zsh', base, true);
    expect(e.PROMPT).toBe(DOLLAR);
    expect(existsSync(e.ZDOTDIR!)).toBe(true);
    expect(readdirSync(e.ZDOTDIR!)).toEqual(['.zshrc']); // 実ユーザーの rc は無く、PROMPT だけを固定する
    expect(readFileSync(join(e.ZDOTDIR!, '.zshrc'), 'utf8')).toBe("PROMPT='$ '\n");
    expect(e.ZDOTDIR).not.toBe(base.HOME);
  });
  it('demo の bash は PS1 が $', () => {
    expect(shellLaunchEnv('/usr/bin/bash', base, true).PS1).toBe(DOLLAR);
  });
  it('demo でないときは実ユーザーの shell 設定を変えない', () => {
    expect(shellLaunchEnv('/bin/zsh', base, false)).toEqual(base);
    expect(shellLaunchEnv('/bin/bash', base, false)).toEqual(base);
  });
});

const OLD = ['作業場', '種別', '元ブランチ', '端末', '準備コマンド'];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|css|html)$/.test(n) ? [p] : [];
  });
}
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((l) => l.replace(/(^|\s)\/\/.*$/, ''))
    .join('\n');
}

describe('用語統一（旧用語が src/web に残らない）', () => {
  it('非コメント行に旧用語がない', () => {
    const hits: string[] = [];
    for (const f of files('src/web')) {
      stripComments(readFileSync(f, 'utf8')).split('\n').forEach((l, i) => {
        for (const w of OLD) if (l.includes(w)) hits.push(`${f}:${i + 1}:${w}`);
      });
    }
    expect(hits).toEqual([]);
  });
});
