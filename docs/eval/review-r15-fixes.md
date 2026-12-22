# 外部評価 第15回の指摘と修正の対応表

元の指摘: `docs/eval/review-r15.md`「直す順の上位 10 件」。上位 1・2 は第5版T、上位 3〜10 は第5版T2 のコミットが対象。

- 「確かめたテストのファイル」は、そのコミットが追加・変更した `tests/` のファイル。ここに書いたものはすべて実在する
- 新しいテストは、直す前の main で落ちることを確かめてから直した
- 見た目（画面の撮影）は受け入れの根拠にしていない

## 直す順の上位 10 件

| 指摘番号 | 指摘の要約 | 修正のコミット | 確かめたテストのファイル |
|---|---|---|---|
| 上位 1 | 競合マーカーが残ったまま main に Merge できる | 5ad6095 「T1: 競合マーカー残りの Merge を阻止する」 | `tests/e2e/conflict-markers.test.ts` |
| 上位 2 | 同時実行の数が画面とサーバーで違う | 63c744b 「第5版T T2: 同時実行の数をサーバーの 1 箇所に一本化する」 | `tests/concurrency-count.test.ts` |
| 上位 3 | 同じ Workspace の別 Agent の使用量がタスクに入る | 60810f1 「T1: 使用量をタスクの Agent のセッションだけで数える」 | `tests/usage-session.test.ts`、`tests/task-metrics.test.ts` |
| 上位 4 | 並べて Merge すると worktree の index.lock で失敗する | 9e2851b 「T2: 並列 Merge の index.lock 対策」 | `tests/merge-parallel-status.test.ts` |
| 上位 5 | 単価の無いモデルが「定額」になる | 4df87d5 「T3: 単価不明の課金状態と費用・Stats の扱い」 | `tests/billing-unknown.test.ts`、`tests/e2e/stats-billing.test.ts` |
| 上位 6 | 承認待ちの Agent・モデルが選べて、押して初めて断られる | 22e68ea 「T4: 承認待ち Agent を一覧と起動ダイアログで無効にする」 | `tests/e2e/pending-agent-disabled.test.ts` |
| 上位 7 | 2 度目の競合の 409 の文が帯の外に出る | bdba1a6 「T5: Workspace と画面の残りの修正」 | `tests/e2e/r9-workspace.test.ts` |
| 上位 8 | Stats の図の名前が点に触れる | 3336421 「T6: Stats の一致・表示名・図のラベルと小さな残り」 | `tests/e2e/small-r15.test.ts` |
| 上位 9 | ライトテーマのコントラスト | a7f6a88 「T7: 4 箇所の文字コントラストを 4.5:1 以上にする」 | `tests/contrast-r15.test.ts`、`tests/monaco-setup.test.tsx` |
| 上位 10 | 小さな残り（Commit のボタン・初回承認の見出し・変更の数・Stats の表示名） | 3336421 「T6」、bdba1a6 「T5」 | `tests/e2e/small-r15.test.ts`、`tests/e2e/commit-message.test.ts`、`tests/create-dialog.test.tsx`、`tests/config-trust-dialog.test.tsx` |
