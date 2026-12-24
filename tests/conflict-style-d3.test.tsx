// T5: 競合の色・札・間（r12 D3 / N168・N172・N173）
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { GitPanel } from '../src/web/components/GitPanel';

const css = readFileSync('src/web/styles.css', 'utf8');
const monaco = readFileSync('src/web/components/MonacoPanes.tsx', 'utf8');
const themeVars = (sel: RegExp) => [...css.matchAll(/^(:root|\[data-theme="light"\]) \{([\s\S]*?)^\}/gm)].filter((m) => sel.test(m[1])).map((m) => m[2]).join('\n');

describe('色: 2 か所で共通のトークン', () => {
  test('--conflict-task-bg・--conflict-main-bg がダーク・ライト両方にある', () => {
    for (const t of [themeVars(/:root/), themeVars(/light/)]) {
      expect(t).toMatch(/--conflict-task-bg:/);
      expect(t).toMatch(/--conflict-main-bg:/);
    }
  });
  test('Editor と右の欄が同じトークンを使う', () => {
    for (const side of ['task', 'main']) {
      expect(css).toMatch(new RegExp(`\\.conflict-${side}\\s*\\{[^}]*var\\(--conflict-${side}-bg\\)`));
      expect(css).toMatch(new RegExp(`\\.conflict-side\\.${side}\\s*\\{[^}]*var\\(--conflict-${side}-bg\\)`));
    }
  });
  test('`=======` の行はどちらにも塗らない', () => {
    expect(monaco).toContain('conflict-sep');
    expect(css).toMatch(/\.conflict-sep\s*\{[^}]*background:\s*transparent/);
  });
});

describe('札', () => {
  test('右の欄の塊の頭に「タスク側」「main 側」の札', () => {
    const html = renderToStaticMarkup(createElement(GitPanel, {
      changes: [], message: '', mergeMode: 'ff', conflicts: ['a.ts'], conflictFiles: ['a.ts'], caps: { remote: false, gh: false },
      conflictGuide: [{ path: 'a.ts', marks: 1, blocks: [{ line: 3, task: ['t'], main: ['m'] }] }],
      onToggle() {}, onMessage() {}, onCommit() {}, onMergeMode() {}, onMerge() {}, onPush() {}, onPr() {},
    } as never));
    expect(html).toMatch(/class="conflict-badge task"[^>]*>タスク側</);
    expect(html).toMatch(/class="conflict-badge main"[^>]*>main 側</);
  });
  test('Editor の <<<<<<< ・>>>>>>> の行の右に札（after の装飾）', () => {
    expect(monaco).toContain('conflict-mark-task');
    expect(monaco).toContain('conflict-mark-main');
    expect(css).toMatch(/\.conflict-mark-task::after\s*\{[^}]*content:\s*"タスク側（このブランチ）"/);
    expect(css).toMatch(/\.conflict-mark-main::after\s*\{[^}]*content:\s*"main 側"/);
  });
});

describe('間', () => {
  test('ボタンの間 4px・view zone 32px', () => {
    expect(css).toMatch(/\.conflict-actions\s*\{[^}]*gap:\s*4px/);
    expect(monaco).toMatch(/heightInPx:\s*32/);
  });
  test('ボタンは view zone の縦の中ほど', () => {
    expect(css).toMatch(/\.conflict-actions\s*\{[^}]*height:\s*32px/);
    expect(css).toMatch(/\.conflict-actions\s*\{[^}]*align-items:\s*center/);
  });
});
