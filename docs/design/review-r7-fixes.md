# 画面レビュー 第7回の指摘と修正の対応表

元の指摘: `docs/design/review-r7.md`「直す順番（上位10件）」。修正は `0603248` 以降のコミット（`git log 0603248..HEAD`）が対象。

- 「確かめたテスト」は、そのコミットが追加・変更した `tests/` のファイル。ここに書いたものはすべて実在する
- 見た目（画面の撮影）は受け入れの根拠にしていない
- 各行の対象は上位 10 件の中で第5版R の範囲に入る部分。範囲外（Settings の説明文など）は含まない

## 直す順番（上位 10 件）

| 番号 | 指摘の要約 | 修正コミット | 確かめたテスト |
|---|---|---|---|
| 1（N95・N96・N104） | 競合を事実どおりに（マーカー検査、帯の文言、Merge の確認） | f0c3ab1 「T6: 競合の解消判定にマーカー検査を加え、競合表示の文言を事実に合わせる」 | `tests/conflict-resolved.test.ts`、`tests/e2e/conflict-markers.test.ts` |
| 2（N97） | 塊の取り消しに確認、取り消し後に Base との差を更新 | 787826a 「T7: Workspace の塊の取り消し確認と読み込み中の骨組み」 | `tests/e2e/hunk-revert-confirm.test.ts` |
| 3（N100） | 費用の出し方を 1 つに（≈$x（API 換算）） | fdeb856 「T4: 費用表示を billing と一致させる（≈$x（API 換算））」 | `tests/e2e/billing-everywhere.test.ts` |
| 4（N76・N46・N88） | Workspace の読み込み中は骨組み、Merge は無効 | 787826a 「T7」 | `tests/e2e/workspace-loading.test.ts` |
| 5（N98） | Markdown の code の改行 | f639ddb 「T8: Commit 欄と Markdown プレビューの修正」 | `tests/e2e/markdown-preview.test.ts` |
| 6（N99・N103） | Commit 欄（字数は欄の外・表示幅・幅・書きかけの保持） | f639ddb 「T8」 | `tests/e2e/commit-message.test.ts` |
| 7（N78・N20） | 変更の状態の表記を 1 か所に（U 競合・M 変更・A 新規） | f845b7d 「T9: R8 の小さな残りを直す（…状態表記…）」 | `tests/e2e/small-r13.test.ts` |
| 8（N101・N106） | Agent の起動（↑↓・モデル・起動先）と停止ボタン | f845b7d 「T9」 | `tests/e2e/small-r13.test.ts`、`tests/e2e/launch-dialog.test.ts` |
| 9（N102・N113・N60） | Stats 図のラベル（点の近く・引き出し線・80% 線・Agent 名） | f845b7d 「T9」 | `tests/e2e/stats-labels-overlap.test.ts`、`tests/stats-view.test.tsx` |
| 10（N105・N81） | Settings・Workspaces 一覧の `?` のキー表 | f845b7d 「T9」 | `tests/e2e/keys-per-screen.test.ts` |
