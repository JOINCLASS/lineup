import { describe, expect, test } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { elapsedText } from '../src/shared/format';
import { agentDisplayName } from '../src/shared/agentNames';

const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');

describe('整形の一本化', () => {
  test('18分0秒は「18分」', () => expect(elapsedText(18 * 60_000)).toBe('18分'));
  test('10時間0分は「10時間」', () => expect(elapsedText(10 * 3600_000)).toBe('10時間'));
  test('26時間は「1日 2時間」、0 は「0秒」を出さない', () => {
    expect(elapsedText(26 * 3600_000)).toBe('1日 2時間');
    expect(elapsedText(0)).toBe('なし');
    expect(elapsedText(500)).not.toMatch(/0秒/);
  });
  test('独自の時間整形がソースに残っていない', () => {
    for (const f of [...walk('src/web'), ...walk('src/server')]) {
      const s = stripComments(readFileSync(f, 'utf8'));
      expect(s, f).not.toMatch(/shortElapsed|durationText/);
      expect(s, f).not.toMatch(/\}時間\$\{[^}]*\}分|\}分\$\{[^}]*\}秒/);
    }
  });
  test('Agent 表示名の対応表', () => {
    expect(agentDisplayName('claude')).toBe('Claude Code');
    expect(agentDisplayName('codex')).toBe('Codex CLI');
    expect(agentDisplayName('gemini')).toBe('Gemini CLI');
    expect(agentDisplayName('other')).toBe('other');
  });
  test('src/web/format.ts に formatElapsed / elapsed が無い', () => {
    const s = readFileSync('src/web/format.ts', 'utf8');
    expect(s).not.toMatch(/formatElapsed/);
    expect(s).not.toMatch(/export function elapsed\b/);
  });
  test('web は経過の整形に src/shared/format.ts のみを使う', () => {
    for (const f of walk('src/web')) {
      const s = readFileSync(f, 'utf8');
      expect(s, f).not.toMatch(/import\s*\{[^}]*\belapsed\b[^}]*\}\s*from\s*['"][^'"]*\/format['"]/);
    }
  });
  test('web の表示文言に「端末」「files」が無い', () => {
    for (const f of walk('src/web')) {
      const s = stripComments(readFileSync(f, 'utf8'));
      expect(s, f).not.toMatch(/端末/);
      // 確認ダイアログの本文だけは設計 7.15 の表のとおり「3 files」と書く
      if (f.endsWith('taskViewState.ts')) continue;
      expect(s, f).not.toMatch(/\bfiles<|\} files|<small>files/);
    }
  });
  test('変更数は「N ファイル」表記', () => {
    expect(readFileSync('src/web/components/TaskView.tsx', 'utf8')).toMatch(/ファイル/);
  });
});
