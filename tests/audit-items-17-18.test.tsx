// 監査 作業項目 17〜18 の完了の条件（docs/audit-items-11-20.md）を DOM・ソースで確かめる
//   17 用語の全置換と表示名での表示 … commit / merge / run / ff / merge-base が画面の文字に単独で残らない
//   18 接続断の帯・見つからない画面の戻り道 … 帯でレイアウトが動かない・Electron で npm の案内なし・戻り道は1手
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { GitPanel } from '../src/web/components/GitPanel';
import { RunList } from '../src/web/components/Runs';
import { Dashboard } from '../src/web/components/Dashboard';
import { ComparePage } from '../src/web/components/ComparePage';
import { LoadErrorGuide } from '../src/web/components/ErrorBoundary';
import { NotFoundView } from '../src/web/components/NotFoundView';

const read = (p: string) => readFileSync(p, 'utf8');
const noop = () => {};
const text = (h: string) => h.replace(/<[^>]*>/g, ' ');
const BAD = /(?<![\w/-])(commit|merge|run|ff|merge-base|fast-forward)(?![\w/-])/i;

describe('項番 17: 用語の全置換', () => {
  test('描画した画面の文字に旧表記が単独で残らない', () => {
    const git = renderToStaticMarkup(
      createElement(GitPanel, { changes: [{ path: 'a.ts', status: 'M', staged: true }], message: 'x', mergeMode: 'ff', conflicts: ['a.ts'], caps: null, onToggle: noop, onMessage: noop, onCommit: noop, onMergeMode: noop, onMerge: noop, onPush: noop, onPr: noop } as never),
    );
    const runs = renderToStaticMarkup(createElement(RunList, { runs: [] }));
    const dash = renderToStaticMarkup(createElement(Dashboard, { workspaces: [], agents: [], kinds: [], now: 1 }));
    const cmp = renderToStaticMarkup(createElement(ComparePage, { workspaces: [], onSelectWorkspaces: noop, onSelectFile: noop, Editor: () => null } as never));
    for (const [n, h] of Object.entries({ git, runs, dash, cmp })) expect(text(h), n).not.toMatch(BAD);
    expect(text(git)).toContain('コミット');
  });
  test('ソースの表示文字列に旧表記が無い（コメント・識別子を除く）', () => {
    for (const f of ['GitPanel', 'Runs', 'Dashboard', 'ComparePage', 'CompareBoard', 'ConflictDialog']) {
      const src = read(`src/web/components/${f}.tsx`).replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');
      const jsxText = [...src.matchAll(/>([^<>{}]*[^\s<>{}][^<>{}]*)</g)].map((m) => m[1]).filter((t) => !/[=;().?]/.test(t)).join('\n'); // 式（a > b など）を除く
      const strs = [...src.matchAll(/(['"`])((?:(?!\1).)*[぀-ヿ一-鿿](?:(?!\1).)*)\1/g)].map((m) => m[2]).join('\n');
      expect(jsxText, f).not.toMatch(BAD);
      expect(strs, f).not.toMatch(BAD);
    }
  });
});

describe('項番 17: grep 相当（単語境界で全行を数える）', () => {
  // 画面に出ない識別子・属性値だけを許可し、残りが 0 件であること（理由: コード上の名前で、利用者には見えない）
  const CODE = [
    /className="[^"]*"/g, // クラス名
    /\bname="merge-mode"/g, // ラジオの name 属性
    /\bvalue="(ff|merge)"/g, // ラジオの値
    /'(ff|merge)'/g, // mergeMode の型の値
    /'not-run'/g, // 検証状態のキー
    /\brun\b(?=[.:,)\s}])/g, // 変数 run（RunGroup）と Monaco のモデルパス `run:`
  ];
  test('6 ファイルの全行から識別子・属性値を除くと、旧表記が 0 件', () => {
    for (const f of ['GitPanel', 'Runs', 'Dashboard', 'ComparePage', 'CompareBoard', 'ConflictDialog']) {
      const src = read(`src/web/components/${f}.tsx`).replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');
      const rest = CODE.reduce((s, re) => s.replace(re, ''), src);
      expect(rest.match(/\b(commit|merge|run|ff|merge-base)\b/gi) ?? [], f).toEqual([]);
    }
  });
});

describe('項番 18: 接続断の帯・見つからない画面の戻り道', () => {
  test('接続断は細い帯で、レイアウトを動かさない（fixed・グリッドの外）', () => {
    const h = renderToStaticMarkup(createElement(LoadErrorGuide, { message: 'fetch failed', onReload: noop }));
    expect(h).toContain('conn-band');
    expect(h).toContain('role="alert"');
    expect(h).toContain('再読み込み');
    const css = read('src/web/styles.css');
    const rule = /\.conn-band\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/position:\s*fixed/);
    expect(rule).not.toMatch(/z-index:\s*1000/);
    expect(rule).not.toMatch(/#[0-9a-f]{3,6}\b/i);
  });
  test('ブラウザでは npm の案内を出し、Electron では出さない', () => {
    const b = renderToStaticMarkup(createElement(LoadErrorGuide, { message: 'm', onReload: noop, electron: false }));
    const e = renderToStaticMarkup(createElement(LoadErrorGuide, { message: 'm', onReload: noop, electron: true }));
    expect(b).toContain('npm run dev');
    expect(e).not.toContain('npm');
    expect(e).toContain('再読み込み');
  });
  test('作業場が無い URL からダッシュボードへ1手（リンク1つ）で行ける', () => {
    const h = renderToStaticMarkup(createElement(NotFoundView, {}));
    expect(h).toContain('作業場が見つかりません');
    expect(h).toMatch(/<a[^>]*href="\/"[^>]*>ダッシュボードへ戻る<\/a>/);
    expect(read('src/web/main.tsx')).toContain('<NotFoundView');
  });
});
