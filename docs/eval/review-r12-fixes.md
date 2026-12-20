# 外部評価 第12回の指摘と修正の対応表

元の指摘: `docs/eval/review-r12.md`。修正は `08ec087` 以降のコミット（`git log 08ec087..HEAD`）だけを対象にした。

- 「確かめたテスト」は、そのコミットが追加・変更した `tests/` のファイル。ここに書いたものはすべて実在する
- 「未対応」は、`08ec087` 以降に該当する修正コミットが無いもの。理由を添えた
- 見た目（画面の撮影）は受け入れの根拠にしていない。テストと、コミットの差分で見た

## 1. 直す順の上位 10 件

| 番号 | 指摘の要約 | 修正内容（コミットの題名） | 確かめたテスト |
|---|---|---|---|
| 上位 1 | Merge 失敗の直後の Diff が main 側を見せない（競合の左が分岐時点） | 639e1ec 「第5版Q2 T4: 競合 Diff と状態を事実と一致させる」 | `tests/e2e/conflict-truth.test.ts`（準備前・準備後とも左に main の行）、`tests/task-manager.test.ts` |
| 上位 2 | 直したのに「競合」のまま。Agent が直している間の状態と時間 | 639e1ec 「第5版Q2 T4: 競合 Diff と状態を事実と一致させる」（解消後は「もう一度 Merge」、左の欄・一覧の札も更新）。Agent が直している間の `stateHistory`・作業時間の記録は **一部のみ**（状態の導出を `deriveTaskState` で直したが、`RESOLVE SLOW` の実走では確かめていない） | `tests/e2e/conflict-truth.test.ts`、`tests/agent-state.test.ts`、`tests/task-manager.test.ts` |
| 上位 3 | Stats の図の名前が他の点に重なる（4 回目） | 55886a1 「T3: Stats 図のラベル重なりを解消する」 | `tests/e2e/stats-labels-overlap.test.ts`（図の要素同士の交差を測る）、`tests/stats-view.test.tsx` |
| 上位 4 | 設定の承認待ちで、変えていない設定まで外れる | 2055c8f 「T1: 設定の承認待ち時に前回承認の設定を使う」 | `tests/config-trust.test.ts`、`tests/config-trust-dialog.test.tsx` |
| 上位 5 | `?` のキー表がタスク画面・Stats でホームの中身 | 590e400 「第5版Q3 T4: キー表の画面別化・入力欄チップ・上限到達の案内」 | `tests/e2e/keys-per-screen.test.ts` |
| 上位 6 | 浮く入力欄でブランチと検証のチップが消える。上限のときに黙る | 590e400 「第5版Q3 T4: キー表の画面別化・入力欄チップ・上限到達の案内」。上限の案内は 7599144 「T2: New task の入力欄下に上限の知らせを出す」も | `tests/e2e/compose-chips.test.ts`（上限で ⌘↵ を押すと案内が出る）、`tests/e2e/limit-notice.test.ts` |
| 上位 7 | 利用者が止めたときの「終了コード 0」・確認なし・出力が 1 行につながる・作業時間 | 88867c7 「T1: Agent 停止の確認・stoppedBy 記録・出力の 1 行化・作業時間の上限」 | `tests/e2e/stop-and-small.test.ts`、`tests/task-metrics.test.ts`、`tests/task-view.test.tsx`、`tests/editor-conflict.test.tsx` |
| 上位 8 | 競合の準備で「変更」が増える（main 側の変更がタスクの変更に並ぶ） | 639e1ec 「第5版Q2 T4: 競合 Diff と状態を事実と一致させる」（マージ途中の変更数をタスク分のみに） | `tests/e2e/conflict-truth.test.ts`（変更数は D の分のみ）。Workspace の「main から取り込む変更」の分け表示は **未対応**（Workspace の見せ方の変更はこの範囲に無い） |
| 上位 9 | 1024 で一覧のモデル名・検証が切れる。調査の図の軸 | 8927c96 「第5版Q4 T2: 1024 一覧・文言・Merge disabled・フォーカス復帰・Diff と Workspace の小さな残り」 | `tests/e2e/stop-and-small.test.ts`（モデル名の `scrollWidth <= clientWidth`）、`tests/home-tasks.test.tsx`（古い検証は「古い」だけ・詳細は title）、`tests/stats-view.test.tsx`（点の無い図は軸を描かず注記だけ） |
| 上位 10 | 小さな残りの束 | 下の「上位 10 の内訳」 | 下の内訳 |

### 上位 10 の内訳

| 項目 | 状態 | 修正内容（コミットの題名） | 確かめたテスト |
|---|---|---|---|
| 「たった今に失敗しました」 | 対応済み | 8927c96 「第5版Q4 T2: …小さな残り」 | `tests/task-view.test.tsx` |
| Discard の確認の 16 進 ID → ブランチ名 | 対応済み | 8927c96 「第5版Q4 T2: …小さな残り」 | `tests/task-view.test.tsx` |
| Settings › タスクのバッククォート | 対応済み | 8927c96 「第5版Q4 T2: …小さな残り」 | `tests/settings-general.test.tsx` |
| 新規ファイルの Diff の左の空「−」行 | 対応済み | 8927c96 「第5版Q4 T2: …小さな残り」（追加だけの表示） | `tests/task-workspace-ui.test.tsx` |
| タスクの Workspace の「早送り／マージコミット」 | 対応済み | 8927c96 「第5版Q4 T2: …小さな残り」（切り替えを Merge の確認ダイアログの中へ） | `tests/e2e/workspace-redesign.test.ts`、`tests/task-workspace-ui.test.tsx` |
| 点の無い図の軸 | 対応済み | 8927c96（上位 9 と同じ） | `tests/stats-view.test.tsx` |
| 左の欄の「要対応」から入力待ちを外し、停止を入れる | 一部 | 639e1ec 「第5版Q2 T4: …」（解消済みの競合を競合から外し、停止した競合を実行数から除く）。入力待ちを「要対応」から外す変更は未確認 | `tests/e2e/conflict-truth.test.ts` |
| 承認ダイアログに `cacheRead`・`cacheWrite` の単価を出す | 未対応 | `08ec087` 以降に該当コミットが無い（`src/web/components/ConfigTrustDialog.tsx` の変更は文言 1 行のみ）。理由: 優先度が低く、第5版Q の範囲に入らなかった | — |
| 別のタブでは `storage` イベントで外観を `apply()` する | 未対応 | 該当コミットが無い。理由: 同上 | — |
| Agents の「不明」と版 9.9.9 の食い違い | 未対応 | 該当コミットが無い。理由: 同上 | — |
| 骨格の間は「0 / 4」を出さない | 未対応 | 該当コミットが無い。理由: 同上（r6 の N67 と同じ指摘。`docs/design/review-r6-fixes.md` を参照） | — |
| 「pnpm に移行して」の種類の推定 | 未対応 | 該当コミットが無い。理由: 同上 | — |

## 2. 前回（第5版M・N）の指摘の確認表で、今回「一部」「確かめていない」とされた分

直った判定の行は対象外。判定が「一部」だった番号だけを載せる。

| 番号 | 指摘の要約 | 修正内容（コミットの題名） | 確かめたテスト |
|---|---|---|---|
| FR-3 | `?` のキー表を画面ごとに。タスク画面・Stats はホームの表が出る | 590e400 「第5版Q3 T4: キー表の画面別化・入力欄チップ・上限到達の案内」 | `tests/e2e/keys-per-screen.test.ts` |
| FR-4 | 絞り込みメニューを Esc・外側クリックで閉じる、⌘K・`?` の前に閉じる（今回は「直った」） | 追加の修正は無し。回帰を防ぐテストが 590e400 で入った | `tests/e2e/keys-per-screen.test.ts` |
| FR-5 | API・MCP で省いた検証コマンドの既定値（今回は「直った」。MCP の説明文に既定値の記述が無い点だけ残る） | 未対応（説明文の追記は該当コミットが無い。理由: 挙動は直っており、文言だけの残り） | — |
| FR-6 | 絶対パスの command（今回は「直った」） | 追加の修正は無し | — |
| FR-7 | 承認ダイアログの高さ・本文のスクロール（今回は「直った」） | 追加の修正は無し | — |
| FR-8 | Workspace の Merge ダイアログの「検証を実行」（今回は「直った」） | 追加の修正は無し。8927c96 で Merge の方式を同じダイアログに入れたため、回帰テストが増えた | `tests/e2e/workspace-merge-verify.test.ts` |
| FR-9 | main の Workspace に Merge を出さない（今回は「直った」） | 追加の修正は無し。回帰テスト | `tests/e2e/workspace-merge-verify.test.ts` |
| FR-10 | Merge 後の changes 404（今回は「直った」） | 追加の修正は無し。回帰テスト | `tests/e2e/workspace-merge-verify.test.ts` |
| N46 | 読み込み直後の偽の空（今回は「直った」） | 追加の修正は無し | — |
| N67 | 件数まで「Tasks 0」を出さない。左下に仮の「Agent 0 / 4 実行中」が出る（一部） | 未対応。`08ec087` 以降に該当コミットが無い。理由: 左下の実行数の骨格化は第5版Q の範囲に入らなかった | — |
| N67（console error） | 骨格の間に console error を出さない（確かめていない） | 未対応。評価側が Vite の雑音で確認できなかった項目で、直す対象が特定できていない | — |
| r4-#5 | 一覧から移って 120ms で `.diff-skeleton`（今回は「直った」） | 追加の修正は無し | — |

## 3. 前回の対応表に無かった第11回の指摘（新1〜新11）

| 番号 | 指摘の要約 | 修正内容（コミットの題名） | 確かめたテスト |
|---|---|---|---|
| 新1 | 競合の Diff の左右が逆（準備前は左が分岐時点） | 639e1ec 「第5版Q2 T4: 競合 Diff と状態を事実と一致させる」 | `tests/e2e/conflict-truth.test.ts` |
| 新2 | Stats の図の名前の重なり | 55886a1 「T3: Stats 図のラベル重なりを解消する」 | `tests/e2e/stats-labels-overlap.test.ts`、`tests/stats-view.test.tsx` |
| 新3 | 調査は合格しても「未実行」。合格 1 件あたりの分子が残る | 未対応。`08ec087` 以降に該当コミットが無い。理由: 評価でも「直った（対象外・推奨あり）」とされ、残りは数値の見せ方のみ | — |
| 新4 | 直した後も「競合」のまま（見出し・左の欄・一覧） | 639e1ec 「第5版Q2 T4: 競合 Diff と状態を事実と一致させる」 | `tests/e2e/conflict-truth.test.ts` |
| 新5 | 一覧の「古い（再実」が 1024 で切れる | 8927c96 「第5版Q4 T2: …小さな残り」 | `tests/home-tasks.test.tsx` |
| 新6 | 浮く入力欄でブランチと検証コマンドが見えない | 590e400 「第5版Q3 T4: …入力欄チップ…」 | `tests/e2e/compose-chips.test.ts` |
| 新11 | 小さな残り（停止の「終了コード 0」・確認なし・別タブの外観・注記・承認待ちの費用・cacheRead・「たった今に失敗」・16 進 ID・バッククォート・新規ファイルの「−」行・pnpm） | 停止 → 88867c7、承認待ちの費用 → 2055c8f、その他 → 8927c96。別タブの外観・cacheRead・pnpm は未対応（上位 10 の内訳を参照） | `tests/e2e/stop-and-small.test.ts`、`tests/config-trust.test.ts`、`tests/task-view.test.tsx`、`tests/settings-general.test.tsx` |

## 4. 確かめた結果の表にあった番号つきの指摘

| 番号 | 指摘の要約 | 修正内容（コミットの題名） | 確かめたテスト |
|---|---|---|---|
| P1〜P4 | 入力待ちのタスク（P1〜P4・F）が左の欄の「要対応」に並び、停止した H・I は並ばない（#29） | 639e1ec 「第5版Q2 T4: 競合 Diff と状態を事実と一致させる」で、競合を解消したタスクと停止した競合の扱いを直した。入力待ちを「要対応」から外す部分は **未対応**（`sidebarState.ts` の「要対応」の定義はこの範囲で変えていない。理由: 範囲外） | `tests/e2e/conflict-truth.test.ts` |
| #17 | 設定を 1 か所変えると費用が消える | 2055c8f 「T1: 設定の承認待ち時に前回承認の設定を使う」 | `tests/config-trust.test.ts`、`tests/config-trust-dialog.test.tsx` |
| #8・#1 | 競合を直した Agent の作業時間が実績に入らない。Codex の `cacheRead` 単価が承認画面に出ない | 作業時間は上位 2 の「一部」。`cacheRead` は未対応（上の内訳を参照） | `tests/agent-state.test.ts` |
