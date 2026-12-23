# 画面レビュー 第11回の指摘と修正の対応表

元の指摘: `docs/design/review-r11.md` の「直す順番（上位10件）」（D1〜D10）。修正は第5版V（V3〜V8）のコミットが対象。

- 各テストは再現手順を入力にしている。画面の撮影は受け入れの根拠にしていない

## 対応表

| 指摘番号 | 直したこと | テストのファイル |
|---|---|---|
| D1 | 競合の塊を CodeLens の 1 行に横並び（`btn sm`）で出し、見本の印の向きを直し、⌘K に 3 コマンドを出す（c5c9222 T5） | `tests/editor-conflict.test.tsx`、`tests/e2e/conflict-markers.test.ts` |
| D2 | 直した後の状態（解決済みの札・Stage・全解決の文言）と理由の文を直した。見本の競合は本物の merge の途中で作る（8bf837c T4） | `tests/conflict-resolved.test.ts`、`tests/workspace-view.test.tsx`、`tests/task-workspace-ui.test.tsx` |
| D3 | 競合 Diff の旧見出し「左 main 側 · 右 タスク側」と Editor 下の素の diff 欄をやめた（c5c9222 T5） | `tests/editor-conflict.test.tsx`、`tests/conflict-resolved.test.ts` |
| D4 | 停止と「変更がありません」を 1 本の帯にし、右に「完了にする」、2 行目は最後の出力の 1 行か無し（ae6cba4 T3） | `tests/task-view.test.tsx` |
| D5 | Stats の空の見出し・「Workspace を開く」の書体・「Agent は動いていません」の 3 項目を直した（d51dfea T6） | `tests/stats-view.test.tsx` |
| D6 | Stats の図の幅・縦軸の題・費用の桁を直した（d51dfea T6） | `tests/stats-unify.test.ts`、`tests/stats-view.test.tsx` |
| D7 | 1024px 幅の Workspace の左の欄を閉じられるようにし、木の初期幅を直した（d51dfea T6） | `tests/e2e/workspace-merge-conflict.test.ts`、`tests/e2e/task-bands-r10.test.ts` |
| D8 | 区切りボタン・未導入の札・選んだ行の ✓ など部品を統一した（4777ec6 T7） | `tests/ui-consistency.test.ts` |
| D9 | 「同時実行 n / 上限」を 1 つにし、Settings › Agents のモデル表記・読み上げ名・並びを直した（194fd82 T1、d51dfea T6） | `tests/concurrency-count.test.ts`、`tests/settings-agents-billing.test.tsx` |
| D10 | ダークの Diff・Terminal の配色を直した（4777ec6 T7） | `tests/contrast-r15.test.ts`、`tests/ui-consistency.test.ts` |
