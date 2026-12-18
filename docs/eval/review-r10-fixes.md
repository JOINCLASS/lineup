# 外部評価 第10回 指摘の対応表（T1 分）

| 指摘番号 | 内容 | テスト名 | 修正前 |
|---|---|---|---|
| r10-#1 | 競合タスクの「Workspace で直す」で Workspace に着かない（onLeave が `?file=` 付き href を parseRoute に渡していた） | `tests/e2e/review-r10.test.ts` の `r10-#1: 競合タスクで「Workspace で直す」をクリックすると…`、`tests/merge-unify.test.ts` の `r10-#1: ?file= 付き href は…` | 修正前: 失敗 |
| r10-#2 | 要対応・作業中のタスクが Merge できてしまう（API は作業中のみ・要対応は素通り、画面は要対応で有効） | `tests/merge-unify.test.ts` の `r10-#2: 要対応・作業中の Merge はサーバーが拒否する`（要対応 409 / 作業中 409 / 完了状態は成功 / 画面の無効化）、`tests/e2e/review-r10.test.ts` の `r10-#2: 要対応のタスク画面で Merge が無効になり理由が出る` | 修正前: 失敗 |
| r10-#3 | 変更なしの完了の数え方が 2 つ（共通関数 `isNoChangeDone` 1 か所に統一。完了数に含め合格率の分母から除く） | `tests/stats-unify.test.ts` の `r10-#3: 変更なしの完了の数え方`、`tests/stats-aggregate.test.ts`、`tests/e2e/integration-t8.test.ts` の `Stats の集計 → 行の完了率 → 合格率が実 DB のデータで一致し…` | 修正前: 失敗 |
| r10-#4 | Workspace 画面の Commit ボタンが窓の外（1024/1440） | `tests/e2e/workspace-r4.spec.ts` の `r4-#1: 1024 幅で Commit ボタンが窓内に収まる`／`1440 幅…`、`tests/e2e/integration-t8.test.ts` の `競合タスク → Workspace で直す → …` | 修正前: 失敗 |
| r10-#5 | 停止の理由（終了コード・最後の出力）が本物のタスクで出ない | `tests/task-manager.test.ts` の `r10-#7: 終了コードは再起動で消え…`、`tests/e2e/integration-t8.test.ts` の `ホーム → 浮く入力欄 → タスク作成 → 停止理由表示 → ⌘K の並びまで` | 修正前: 失敗 |
| r10-#6 | 推奨の表の列が箱の外へ出る | `tests/stats-view.test.tsx` の `r10-#8: Stats の推奨表と図の名前` | 修正前: 失敗 |
| r10-#7 | Stats の図の名前が重なる | `tests/stats-view.test.tsx` の `r10-#8: Stats の推奨表と図の名前` | 修正前: 失敗 |
| r10-#8 | 承認ダイアログでコマンドが切れる・絶対パス | `tests/config-trust-dialog.test.tsx` の `r10-#10: 承認ダイアログのコマンドは切れずに折り返す`／`Agent のコマンドの絶対パスは省略せず折り返す` | 修正前: 失敗（承認ダイアログ）／絶対パスは回帰防止 |
| r10-#9 | `POST /verify` の応答が古さを返さない（API と MCP が `stale` を返す） | `tests/verify-freshness.test.ts` の `r10-#9: 検証は古い結果に stale を返す`、`tests/e2e/integration-t8.test.ts` の `Stats の集計 → … 検証 API と MCP が stale を返す` | 修正前: 失敗 |
| r10-#10 | キーと表示の小さな残り（`/` の Esc・1 files・新規ファイルの行数・1024 の検証列・既定モデル） | 「r4-#1…」表の r10-#10 行と同じテスト（`tests/home-tasks.test.tsx`・`tests/task-view.test.tsx`・`tests/task-config.test.ts`） | 修正前: 失敗 |

注: 指摘番号は本表のテスト名の付け方に従う（一部のテストは別の体系の番号を持つ。対応は各行のテスト名で固定）。統合確認（T8）は `tests/e2e/integration-t8.test.ts` が上の修正を本物の配線で一気通貫に通す。先行タスクで直し済みの後に書いた統合テストなので、修正前の main では競合の遷移・Merge 拒否・stale・停止理由・⌘K の見出しの各断言が失敗する（先行タスクの各テストが「修正前: 失敗」を確認済み）。
