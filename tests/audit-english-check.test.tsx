// 監査 FR-12: 画面に残る英語が 0 件であることの静的検査
//   画面の文言 = src/web 配下の .tsx の JSX テキストと、表示用属性（title / placeholder / aria-label / alt / label）の文字列
//   英単語が許可リストに無ければ失敗する。許可リストの各語には理由を書く。
//   TypeScript 7 は JS の構文木 API を持たないため、正規表現で文言を拾う。
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

/** 許可する英語（小文字で照合）。理由の無い語は置かない。 */
export const ALLOWED_ENGLISH: Record<string, string> = {
  // コマンド名（利用者がそのまま端末に打つ文字列）
  npm: 'コマンド名。端末にそのまま打つため訳さない（接続断の案内・検証コマンドの例）',
  run: 'コマンド `npm run dev` の一部。端末にそのまま打つため訳さない',
  dev: 'コマンド `npm run dev` の引数。端末にそのまま打つため訳さない',
  start: 'コマンド `npm start` の引数。端末にそのまま打つため訳さない',
  test: 'コマンド `npm test` の引数。検証コマンドの例として画面に出す',
  stats: '画面名（見出し）。仕様の画面名 Stats をそのまま使う',
  workspaces: '画面名（見出し）。仕様の画面名 Workspaces をそのまま使う',
  // ファイル名・パス
  workbench: 'ファイル名 `workbench.config.json` の一部、。訳さない',
  config: 'ファイル名 `workbench.config.json` の一部',
  json: 'ファイル名 `workbench.config.json` の拡張子',
  api: '例示するパス `/api/...` の一部。URL の実体のため訳さない',
  repo: 'ブランチ・リポジトリ指定の例示に出るパス片。実体のため訳さない',
  // 製品名・サービス名
  ai: '旧製品名の一部（互換のため残る箇所用）',
  lineup: '製品名「Lineup」。訳さない',
  git: '製品名（バージョン管理ツールの名前）。「Git の欄」として監査の用語表が残している',
  pr: '「PR 作成」のプルリクエストの略称。GitHub の画面と同じ呼び名のため残す',
  // 用語の英語化（FR-1）。Cursor・GitHub・git に慣れた利用者向けに、見慣れた開発用語を表示する
  workspace: 'FR-1 の表示語（作業場→Workspace）',
  new: 'FR-1 の表示語「New workspace」',
  settings: 'FR-8 のサイドバー行き先「Settings」',
  task: 'FR-7 の表示語「New task」',
  agent: 'FR-1 の表示語（種別→Agent）',
  base: 'FR-1 の表示語「Base branch」',
  branch: 'FR-1 の表示語「Base branch」',
  setup: 'FR-1 の表示語「Setup command」',
  command: 'FR-1 の表示語「Setup command」',
  terminal: 'FR-1 の表示語（端末→Terminal）',
  diff: 'FR-1 の表示語（差分→Diff）',
  commit: 'FR-1 の表示語（コミット→Commit）',
  merge: 'FR-1 の表示語（マージ／取り込み→Merge）',
  create: 'FR-1 の表示語「Create PR」',
  discard: 'FR-1 の表示語（やめる→Discard）',
  replace: 'FR-1 の表示語「Replace all」',
  all: 'FR-1 の表示語「Replace all」',
  // キー表記
  esc: 'キー表記。キーボードの刻印と同じ表記を使う',
  p: 'キー表記「⌘P」の P。キーボードの刻印と同じ表記を使う',
  c: '左の欄 New task のキー表記「C」。キーボードの刻印と同じ表記を使う',
  k: '左の欄の検索ボタンの title「⌘K」の K。キーボードの刻印と同じ表記を使う',
  // 用語表で括弧付き・既存仕様で残す語
  push: '「送信（push）」の併記。用語表で push は括弧付きで残す。ボタン名として既存の操作名のまま',
  stage: '「hunk の stage」。第4版の機能名で、ボタン名 Stage / Unstage は既存テストが固定している',
};

const DISPLAY_ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'label'];
// commit / merge は用語の英語化（FR-1）で正式な表示語になったため対象から外した
const FORBIDDEN_TERMS = ['run', 'ff', 'merge-base'];

function tsxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return tsxFiles(p);
    return p.endsWith('.tsx') ? [p] : [];
  });
}

/** ソースから画面の文言を取り出す（行番号付き） */
export function screenTexts(source: string): { text: string; line: number }[] {
  const src = source
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
  const out: { text: string; line: number }[] = [];
  const lineOf = (i: number) => src.slice(0, i).split('\n').length;
  // JSX の子テキスト: `>` と `<` の間（アロー関数の `=>` は除く）
  //   コード（`;` `=` `[` `]` を含む）や型引数の `>` は子テキストではないので除く
  //   `) : x ? (` のような三項演算子・`&&` の途中（要素と要素の間のコード）も除く
  for (const m of src.matchAll(/(?<![=-])>([^<>{};=[\]]+)</g)) {
    const t = m[1].trim();
    if (/^\)|\($|\s\?\s|&&|\|\|/.test(t)) continue;
    out.push({ text: m[1], line: lineOf(m.index ?? 0) });
  }
  // 表示用属性: "..." または {...} の中の文字列
  const attr = new RegExp(`\\b(?:${DISPLAY_ATTRS.join('|')})=(?:"([^"]*)"|\\{([^}]*)\\})`, 'g');
  for (const m of src.matchAll(attr)) {
    const line = lineOf(m.index ?? 0);
    if (m[1] !== undefined) out.push({ text: m[1], line });
    else for (const l of m[2].matchAll(/'([^']*)'|`([^`$]*)/g)) out.push({ text: l[1] ?? l[2] ?? '', line });
  }
  return out.filter((o) => o.text.trim());
}

export function englishWords(text: string): string[] {
  return text.match(/[A-Za-z][A-Za-z'-]*/g) ?? [];
}

export function findDisallowed(source: string, allowed: Record<string, string>, file = 'x.tsx') {
  return screenTexts(source).flatMap(({ text, line }) =>
    englishWords(text)
      .filter((w) => !(w.toLowerCase() in allowed))
      .map((w) => `${file}:${line} ${w}`),
  );
}

const files = tsxFiles('src/web');

describe('画面に残る英語 0 件', () => {
  test('許可リスト外の英単語が画面の文言に 0 件', () => {
    const bad = files.flatMap((f) => findDisallowed(readFileSync(f, 'utf8'), ALLOWED_ENGLISH, f));
    expect(bad).toEqual([]);
  });

  test('許可リストの各語に理由が書かれている', () => {
    for (const [word, reason] of Object.entries(ALLOWED_ENGLISH)) {
      expect(word, word).toBe(word.toLowerCase());
      expect(reason.trim().length, `${word} の理由`).toBeGreaterThanOrEqual(4);
    }
  });

  test('許可リストにない英語が混ざると検査が失敗する（検査自体の検証）', () => {
    const ok = 'export const A = () => <p title="保存">保存します</p>;';
    expect(findDisallowed(ok, {})).toEqual([]);
    const textBad = 'export const A = () => <p>保存 Loading</p>;';
    expect(findDisallowed(textBad, {})).toHaveLength(1);
    const attrBad = 'export const A = () => <input placeholder="Search files" />;';
    expect(findDisallowed(attrBad, {})).toHaveLength(2);
    expect(findDisallowed(textBad, { loading: '検査用の理由' })).toEqual([]);
  });

  test('「使わないもの」の語が画面・テスト名・文言に出ない', () => {
    // コマンド `npm run dev` は端末に打つ文字列なので、用語としての run からは除く
    const joined = files
      .flatMap((f) => screenTexts(readFileSync(f, 'utf8')).map((t) => t.text))
      .join('\n')
      .replace(/npm run/g, 'npm');
    const re = (t: string) => new RegExp(`(^|[^A-Za-z-])${t}([^A-Za-z-]|$)`, 'i');
    for (const t of FORBIDDEN_TERMS) expect(joined, t).not.toMatch(re(t));
    const self = readFileSync('tests/audit-english-check.test.tsx', 'utf8');
    const names = [...self.matchAll(/\b(?:test|describe)\('([^']*)'/g)].map((m) => m[1]).join('\n');
    for (const t of FORBIDDEN_TERMS) expect(names).not.toMatch(re(t));
  });
});
