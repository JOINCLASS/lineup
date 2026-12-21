# 外部評価 第14回の指摘と修正の対応表

元の指摘: `docs/eval/review-r14.md`「直す順の上位 10 件」。修正は第5版S・第5版S2 のコミットが対象。

- 「確かめたテスト」は、そのコミットが追加・変更した `tests/` のファイル。ここに書いたものはすべて実在する
- 見た目（画面の撮影）は受け入れの根拠にしていない
- この表を作ったコミット自身は「修正のコミット」に含めない

## 直す順の上位 10 件

| 番号 | 指摘の要約 | 修正コミット | 確かめたテスト |
|---|---|---|---|
| 上位 1 | 壊れた設定で、承認済みの Agent が黙って組み込みの CLI に戻る | 786a934 「T1: 設定が読めないとき承認済み Agent を維持する」 | `tests/config-trust-pending.test.ts`、`tests/e2e/broken-config.test.ts` |
| 上位 2 | 解消後に再び競合すると「解消済み」のまま直す入口が消える | e32ed8e 「T2: 競合を事実どおりに扱う」 | `tests/e2e/conflict-markers.test.ts` |
| 上位 3 | 作業中の定額タスクが実費として「今日」に足される | bf3d5fe 「T3: 費用を 1 つの出し方に統一する」 | `tests/e2e/billing-consistency.test.ts`、`tests/e2e/billing-everywhere.test.ts` |
| 上位 4 | 同じ Workspace の別 Agent の使用量がタスクに入る | bf3d5fe 「T3: 費用を 1 つの出し方に統一する」 | `tests/usage-attribution.test.ts`、`tests/api-tasks.test.ts` |
| 上位 5 | 同時実行の数が画面とサーバーで違う | 5f2a7ab 「T4: 同時実行数の一本化と Merge の直列化」 | `tests/concurrency-count.test.ts` |
| 上位 6 | 準備前の「もう一度 Merge」が押せて「変更が main に入ります」と言う | e32ed8e 「T2: 競合を事実どおりに扱う」 | `tests/e2e/conflict-markers.test.ts` |
| 上位 7 | 並べて Merge すると index.lock で失敗することがある | 5f2a7ab 「T4: 同時実行数の一本化と Merge の直列化」 | `tests/merge-serial.test.ts`、`tests/e2e/conflict-truth.test.ts` |
| 上位 8 | 承認待ちの間の見え方（断られるモデルの印・検証チップ・承認ダイアログ・初回の帯） | 13e47fb 「T3: S8-a: 帯・完了導線・承認まわりの修正」 | `tests/e2e/small-r14.test.ts`、`tests/config-trust-dialog.test.tsx`、`tests/config-events-models.test.tsx` |
| 上位 9 | 待っているだけの Agent に「入力を待っています」の帯が出る | 13e47fb 「T3: S8-a: 帯・完了導線・承認まわりの修正」 | `tests/e2e/small-r14.test.ts`、`tests/e2e/workbench.test.ts` |
| 上位 10 | 小さな残り（Commit 欄の幅と件数表記・⌘K 完了検索・Markdown・⌘⇧V・Stats・コントラスト） | 1a6584e 「T2: S7: 変更の欄の Stage 群分けと Commit 下書き・欄の体裁」、615a6ee 「T4: S8-b」、2e8e9de 「T5: S8-c」 | `tests/e2e/commit-message.test.ts`、`tests/e2e/markdown-preview.test.ts`、`tests/e2e/keys-per-screen.test.ts`、`tests/e2e/small-r14.test.ts`、`tests/markdown-sanitize.test.ts`、`tests/stats-unify.test.ts` |
