# review-r9 の対応表（第5版J）

`docs/eval/review-r9.md` の指摘を 1 件 1 行にした。「前回の指摘ごとの判定」の r8 の 14 件（`r8-1`〜`r8-14`）と「新しい指摘」の 11 件（`1`〜`11`）。`tests/e2e/all-screens.test.ts`（T8）が、番号がすべてこの表にあること・テスト欄のファイルが実在すること・「直さない」に理由があることを検査する。

- 最重要 4 件は新しい指摘の 1・2・3（と 6・7）・4。付随 2 件は 8（作業中の Merge 禁止）と 5（新規ファイルの Diff）
- 見本 PNG と設計 7.11・7.15・9.9 が食い違うときは設計書を優先した
- 「直さない」は範囲外の細部に限り、理由を書いた

## 全指摘の対応表

| 指摘 | 内容 | テスト | 直した・直さない |
|---|---|---|---|
| r8-1 | 検証が古くなっても合格扱い | tests/verify-freshness.test.ts「検証記録と Merge」 | 直した（T1。検証中の変更も古い扱い。作業中の検証欄・完了後の一覧にも「古い」を出す） |
| r8-2 | Workspace 画面の Merge が確認なし | tests/task-workspace-ui.test.tsx「競合タスクの Workspace の Merge は確認ダイアログを通り、API の文をそのまま出さない」 | 直した（T2。競合タスクも持ち主を探して確認ダイアログを通す） |
| r8-3 | commit 済みの変更が一覧・Diff に出ない | tests/workspace-view.test.tsx「未 commit が 0 でも Base との差が一覧に出る」 | 直った（r9 時点）。Base 差の一覧は T4 で設計 9.9 に揃えた |
| r8-4 | Stats の検証合格率 | tests/stats-unify.test.ts「不合格を含む種類で合格率が手計算と一致する」 | 直った（r9 時点）。変更なし完了の扱いは新しい指摘 7 で直した |
| r8-5 | 浮く入力欄が推奨を使わない | tests/quick-compose.test.tsx | 直った（r9 時点）。`composeCache.ts`（推奨が届く前に opus を選ばない）を維持 |
| r8-6 | 合格1件あたりの定義・丸め | tests/stats-unify.test.ts「費用合計 $9.00 ÷ 合格 2 件 = $4.50（Discard の費用を含む）」 | 直した（T3。行の値も shared の関数を使う） |
| r8-7 | 設定ファイルの変更が画面に出ない | tests/config-trust-dialog.test.tsx | 直った（r9 時点） |
| r8-8 | ⌘K とコマンド一覧 | tests/e2e/keys-command.spec.ts | 直った（Settings › キーの表記は T5 で単一定義にした） |
| r8-9 | Discard の平均時間・図の重なり・除外理由 | tests/stats-view.test.tsx「点の名前が軸文字・他の名前と重ならない」 | 直った（時間・理由は r9 時点。名前の重なりは既存の測るテストで 0） |
| r8-10 | 浮く入力欄の文字の重なり | tests/quick-compose.test.tsx「全要素が重ならず間隔 ≥ 8px」 | 直った（r9 時点。1440・1024 とも 0） |
| r8-11 | 検証の失敗の出力 | tests/task-view.test.tsx「検証結果が表示される」 | 直った（r9 時点。終了コードと出力の末尾） |
| r8-12 | Ollama・Gemini・モデルの追加 | tests/agent-kinds.test.ts | 直った（r9 時点。Gemini の状態の文は直さない: 範囲外） |
| r8-13 | 言葉と表示のずれ | tests/quick-compose.test.tsx「Settings・下の帯・? が同じ定義から出て、J K は2つの箱」 | 直した（Settings › キー・Commit の切れ・Stage 0 件の理由。「動作中」「local」の小文字などの揺れは直さない: 範囲外） |
| r8-14 | 種類の推定の残り | tests/stats-recommend.test.ts | 直った（r9 時点） |
| 1 | 検証中に変わったコードが「合格」で main に入る | tests/verify-freshness.test.ts「検証の途中で未追跡ファイルが増えると結果は stale になり Merge できない」・tests/e2e/all-screens.test.ts「検証 → コードが変わって古い判定 → 3 箇所に「古い（再実行が必要）」→ Merge 拒否（実配線）」 | 直した（T1。FR-1。検証の前後で HEAD と作業ツリー（未追跡を含む）のハッシュを比べる） |
| 2 | 競合のタスクで検証の結果が保存されない | tests/verify-freshness.test.ts・tests/task-workspace-ui.test.tsx | 直した（T2。FR-4。競合でも `verifyResult` を保存する） |
| 3 | 競合を Workspace 画面で直す流れが止まる | tests/e2e/all-screens.test.ts「競合タスク → Workspace で直す → 未解決ファイルを Stage → Merge は確認ダイアログを通る」・tests/workspace-git.test.tsx「Commit 失敗の要約と詳細が分かれて返り、詳細を展開できる」 | 直した（T2。FR-4。Workspace が開く・未解決ファイルを Stage・Commit の実原因・確認ダイアログ） |
| 4 | 画面が古い検証を「合格」と見せる | tests/verify-freshness.test.ts「古い検証の表示（3 箇所）」 | 直した（T1。FR-2。作業中の検証欄・完了後の一覧・`/tasks/:id`） |
| 5 | 新規ファイルの Diff の左に別のファイルの内容が出る | tests/workspace-view.test.tsx「新規ファイルの Diff に直前のファイルの行が混ざらない」 | 直した（T4。FR-8。ファイルごとにモデルのパスを分ける） |
| 6 | Stats の画面側の計算 | tests/stats-unify.test.ts「T3: 画面の数字は shared の関数と手計算に一致する」・tests/e2e/all-screens.test.ts「Stats の集計が API・shared の関数・画面で一致する」 | 直した（T3。FR-5。費用合計・合格1件あたり・「すべて」の合格率） |
| 7 | 変更なしの完了を失敗・Discard に数える | tests/stats-unify.test.ts「変更なしの完了は失敗・Discard に数えない（完了 2・Discard 1）」 | 直した（T3。FR-5） |
| 8 | 作業中のタスクをタスク用 API・MCP から Merge できる | tests/verify-freshness.test.ts「作業中タスクの Merge 拒否（API と MCP）」・tests/e2e/all-screens.test.ts「作業中のタスクの Merge は API で 409 になる（了承しても）」 | 直した（T1。FR-3。サーバー側で常に拒否する） |
| 9 | Workspace 画面の Merge の小さな食い違い | tests/task-workspace-ui.test.tsx「競合タスクの Workspace の Merge は確認ダイアログを通り、API の文をそのまま出さない」 | 直した（確認ダイアログとエラーの文。T2）。「早送り／マージコミット」を隠す・2 段目の「検証を実行」をその場で走らせることは直さない: 範囲外 |
| 10 | 言葉と表示の残り | tests/e2e/review-r3-fixes.test.ts | 直した（Settings › キー・Settings › タスクのバッククォート・Commit の切れ・1024 の Workspace。T4・T5・T7）。左の欄の「要対応」・「動作中」・`\r`・「local」の小文字・Gemini の版の表示などは直さない: 範囲外 |
| 11 | 推奨が無い種類の初期値が最も高い opus | — | 直さない（新機能に当たる。推奨が届く前に opus を選ばない既存の直し（`composeCache.ts`）は維持した。実績のある中で最安を初期値にする変更は本計画の範囲外） |
