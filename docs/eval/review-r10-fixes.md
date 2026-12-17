# 外部評価 第10回 指摘の対応表（T1 分）

| 指摘番号 | 内容 | テスト名 | 修正前 |
|---|---|---|---|
| r10-#1 | 競合タスクの「Workspace で直す」で Workspace に着かない（onLeave が `?file=` 付き href を parseRoute に渡していた） | `tests/e2e/review-r10.test.ts` の `r10-#1: 競合タスクで「Workspace で直す」をクリックすると…`、`tests/merge-unify.test.ts` の `r10-#1: ?file= 付き href は…` | 修正前: 失敗 |
| r10-#2 | 要対応・作業中のタスクが Merge できてしまう（API は作業中のみ・要対応は素通り、画面は要対応で有効） | `tests/merge-unify.test.ts` の `r10-#2: 要対応・作業中の Merge はサーバーが拒否する`（要対応 409 / 作業中 409 / 完了状態は成功 / 画面の無効化）、`tests/e2e/review-r10.test.ts` の `r10-#2: 要対応のタスク画面で Merge が無効になり理由が出る` | 修正前: 失敗 |
