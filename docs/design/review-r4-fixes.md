# デザインレビュー 第4回 対応表

| 指摘番号 | 内容 | テスト名 | 修正前 |
|---|---|---|---|
| r4-#1（9・N62） | Workspace の素のラジオ・minimap・旧配色（`--bg-raised` `--primary`）・全体の `button` 規則を除く | `tests/e2e/workspace-r4.spec.ts`「r4-#1: Workspace に素のラジオと minimap が存在しない」「r4-#1: 計算済みスタイルに旧配色 --bg-raised / --primary が現れない」、`tests/workspace-git.test.tsx` merge | 修正前: 失敗 |
| r4-#1（9） | 1024/1440 幅で Commit ボタンが窓内に収まる | 「r4-#1: 1024 幅で Commit ボタンが窓内に収まる」「r4-#1: 1440 幅で Commit ボタンが窓内に収まる」 | 修正前: 失敗 |
| r4-#1（N23） | 開いたファイルの Monaco 設定をタスク画面と同じ（minimap なし・最終行の余白なし）にそろえる | 同上（minimap） | 修正前: 失敗 |
| r4-#5（N46） | タスク画面の読み込み直後に偽の「変更ファイルなし」を出さず、骨組み（`diff-skeleton`）を出す | `tests/task-view.test.tsx`「r4-#5: 差分を読み込む前は「変更ファイルなし」でなく骨組みが出る」 | 修正前: 失敗 |
| r4-#5（N55・15） | ⌘K が状態順で、行に状態の印・「操作」「タスク」の見出し・「Settings を開く」 | `tests/home-tasks.test.tsx`「r4-#5: ⌘K のタスクは状態順…」「r4-#5: ⌘K の行に状態の印、「操作」「タスク」の見出し…」 | 修正前: 失敗 |
| r10-#10 | `/` の Esc、1024 幅の検証の列、「1 files」、新規ファイルの行数、推奨の無い種類の既定モデル（入力単価が低い方） | `tests/home-tasks.test.tsx`「r10-#10: / の絞り込み欄は Esc で閉じる」「r10-#10: 1024 幅でも検証の列を畳まない」「r10-#10: 推奨の無い種類の既定は入力単価が低いモデル」、`tests/task-view.test.tsx`「r10-#10: 確認文が「1 files」でなく「1 ファイル」になる」「r10-#10: 新規ファイルの行数は末尾の改行を行に数えない」 | 修正前: 失敗 |
| r10-#10 | 設定の承認ダイアログでコマンドが切れず折り返す。Agent のコマンドの絶対パスは省略せず折り返す | `tests/config-trust-dialog.test.tsx`「r10-#10: 承認ダイアログのコマンドは切れずに折り返す」「r10-#10: Agent のコマンドの絶対パスは省略せず折り返す」 | 修正前: 失敗（承認ダイアログ）／絶対パスは既に折り返し済みで、回帰防止として追加 |

注: 旧変数（`--bg-raised` `--primary` `--line` `--bg-panel` `--bg-select`）は v3 トークンへの別名にし、旧色の値は計算済みスタイルに現れない。Merge の方式は v3 の `.radio`（`role="radio"`）に置き換えた。

## 追加分（T3〜T8）

| 指摘番号 | 内容 | テスト名 | 修正前 |
|---|---|---|---|
| r4-#2（N52・N28） | Monaco の配色を設計 4.1 の値に | `tests/monaco-setup.test.tsx`（r4-#2: design-spec 4.1 の値） | 修正前: 失敗 |
| r4-#3（N47・N48） | 浮く入力欄の上の空き・「⌘↵ 開始」「Esc」各1つ・種類の選択が縮まない | `tests/quick-compose.test.tsx` の `r4-#3: …`（3 件） | 修正前: 失敗 |
| r4-#4（N50・N51・N30） | 浮く入力欄・⌘K を閉じるとフォーカスが元の要素へ戻る | `tests/pane-resize-shortcuts.test.tsx` の `r4-#4: …` | 修正前: 失敗 |
| r10-#5（r4 N44・N29） | Diff の2列/1列と競合の帯の左右、競合の印を追加行にしない | `tests/editor-split.test.tsx`・`tests/editor-conflict.test.tsx`（r10-#5） | 修正前: 失敗 |
| r4-#5（統合） | 競合 → Workspace → Merge の状態別の拒否/許可、停止理由、⌘K の見出し・フォーカス戻り、1024/1440 の横スクロール 0・console error 0 | `tests/e2e/integration-t8.test.ts`（4 件） | 修正前: 失敗（先行タスクの修正前の main では各断言が成立しない） |
