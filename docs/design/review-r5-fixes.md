# review-r5 の指摘の対応表（第5版M の T1〜T5 を含む）

この表は 8 件（r5 分）。`docs/eval/review-r11-fixes.md` の 12 件と合わせて 20 件。
列は「指摘番号 → 修正内容 → 検証したテストのファイル」。

| 指摘番号 | 修正内容 | 検証したテストのファイル |
|---|---|---|
| N46 | 読み込み直後に Diff の場所へ `.diff-skeleton` を出す | tests/e2e/loading-skeleton.test.ts |
| N67 | タスク画面の本文を「読み込み中…」1 行にせず、パンくずと `.task-head` を保つ | tests/e2e/loading-skeleton.test.ts |
| N67 | 左の欄は `/api/repo` 到着まで「repository」を出さない | tests/e2e/loading-skeleton.test.ts |
| N67 | 左の欄は件数到着まで「Tasks 0」「Workspaces 0」を出さない | tests/e2e/loading-skeleton.test.ts |
| N67 | 届いた後に実際の名前と件数を出す | tests/e2e/loading-skeleton.test.ts |
| N67 | 骨格表示中に console error・pageerror・エラートーストを出さない | tests/e2e/loading-skeleton.test.ts |
| r4-#5 | 一覧からタスクへ移って 120ms で `.diff-skeleton` がある | tests/e2e/loading-skeleton.test.ts |
| r4-#5 | 骨格中もパンくず・上の帯が消えない | tests/e2e/loading-skeleton.test.ts |
