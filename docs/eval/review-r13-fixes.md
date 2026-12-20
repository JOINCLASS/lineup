# 外部評価 第13回の指摘と修正の対応表

元の指摘: `docs/eval/review-r13.md`「直す順の上位 10 件」。修正は `0603248` 以降のコミット（`git log 0603248..HEAD`）が対象。

- 「確かめたテスト」は、そのコミットが追加・変更した `tests/` のファイル。ここに書いたものはすべて実在する
- 見た目（画面の撮影）は受け入れの根拠にしていない
- 上位 10 の内訳のうち、仕様（第5版R）の範囲外の項目は未対応として末尾に記す

## 直す順の上位 10 件

| 番号 | 指摘の要約 | 修正コミット | 確かめたテスト |
|---|---|---|---|
| 上位 1 | 承認待ちで変えた Agent が組み込みの既定に戻り、本物の CLI が起動する | 5c14875 「T1: 承認待ちの Agent 定義を前回承認のものにし、未承認 Agent の開始を拒否する」 | `tests/config-trust-pending.test.ts`、`tests/e2e/pending-agent.test.ts`、`tests/config-trust.test.ts` |
| 上位 2 | 変更 0 のタスクを画面から完了できない | 8ea8b6b 「T2: 変更 0 のタスクを 3 か所から完了にできるようにする」 | `tests/e2e/complete-no-changes.test.ts` |
| 上位 3 | 定額のタスクの画面が「単価が未設定」 | fdeb856 「T4: 費用表示を billing と一致させる（≈$x（API 換算））」 | `tests/e2e/billing-everywhere.test.ts`、`tests/e2e/billing-consistency.test.ts` |
| 上位 4 | 同じ Workspace で起動した別 Agent の使用量がタスクに入る | 39a804f 「T3: 使用量の Agent 帰属と costPerPass の分母を直す」 | `tests/usage-attribution.test.ts` |
| 上位 5 | 上限 6 で 7 件の Agent が動く（conflict が数えられない） | f58a0e2 「T5: 同時実行数の計数を 1 関数にし conflict 状態も数える」 | `tests/concurrency-count.test.ts` |
| 上位 6 | `overall.costPerPass` が定額の合格で薄まる | 39a804f 「T3: 使用量の Agent 帰属と costPerPass の分母を直す」 | `tests/stats-cost-per-pass.test.ts`、`tests/api-stats.test.ts` |
| 上位 7 | 未解決の競合で「もう一度 Merge」が押せる。解消済みの上に入力待ちの帯 | f0c3ab1 「T6: 競合の解消判定にマーカー検査を加え、競合表示の文言を事実に合わせる」 | `tests/conflict-resolved.test.ts`、`tests/e2e/conflict-markers.test.ts` |
| 上位 8 | Stats の図の名前が自分の点に重なる・引き出し線が届かない | f845b7d 「T9: R8 の小さな残りを直す（…Stats 図…）」 | `tests/e2e/stats-labels-overlap.test.ts`、`tests/stats-view.test.tsx` |
| 上位 9 | 左の欄の「要対応」に入力待ちが入る | f845b7d 「T9: R8 の小さな残りを直す（要対応件数…）」 | `tests/e2e/small-r13.test.ts` |
| 上位 10 | 小さな残りの束（内訳は下） | f639ddb 「T8」、f845b7d 「T9」、787826a 「T7」 | `tests/e2e/commit-message.test.ts`、`tests/e2e/markdown-preview.test.ts`、`tests/e2e/small-r13.test.ts`、`tests/e2e/keys-per-screen.test.ts`、`tests/e2e/hunk-revert-confirm.test.ts`、`tests/e2e/workspace-loading.test.ts` |

### 上位 10 の内訳

| 項目 | 状態 | 修正コミット | 確かめたテスト |
|---|---|---|---|
| 書きかけの Commit メッセージを Workspace ごとに残す | 対応済み | f639ddb 「T8: Commit 欄と Markdown プレビューの修正」 | `tests/e2e/commit-message.test.ts` |
| Markdown の外部画像の印・相対画像・code の改行 | 対応済み | f639ddb 「T8」 | `tests/e2e/markdown-preview.test.ts` |
| 起動ダイアログの ↑↓←→・モデル選択・起動先 | 対応済み | f845b7d 「T9」 | `tests/e2e/small-r13.test.ts`、`tests/e2e/launch-dialog.test.ts` |
| `?` を Settings・Workspaces 一覧の専用表にする | 対応済み | f845b7d 「T9」 | `tests/e2e/keys-per-screen.test.ts` |
| 塊の取り消し・Workspace 読み込み中の骨組み（r7 と共通） | 対応済み | 787826a 「T7: Workspace の塊の取り消し確認と読み込み中の骨組み」 | `tests/e2e/hunk-revert-confirm.test.ts`、`tests/e2e/workspace-loading.test.ts` |
| 別のタブの `storage` で外観を合わせる／Agents の「不明」と 9.9.9／初回承認の帯／`elapsedMs`／Merge 後にタスクの完了画面に残る | 未対応 | 該当コミットなし。理由: 第5版R の範囲外 | — |
