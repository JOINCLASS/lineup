# デザインレビュー 第4回 対応表

| 指摘番号 | 内容 | テスト名 | 修正前 |
|---|---|---|---|
| r4-#1（9・N62） | Workspace の素のラジオ・minimap・旧配色（`--bg-raised` `--primary`）・全体の `button` 規則を除く | `tests/e2e/workspace-r4.spec.ts`「r4-#1: Workspace に素のラジオと minimap が存在しない」「r4-#1: 計算済みスタイルに旧配色 --bg-raised / --primary が現れない」、`tests/workspace-git.test.tsx` merge | 修正前: 失敗 |
| r4-#1（9） | 1024/1440 幅で Commit ボタンが窓内に収まる | 「r4-#1: 1024 幅で Commit ボタンが窓内に収まる」「r4-#1: 1440 幅で Commit ボタンが窓内に収まる」 | 修正前: 失敗 |
| r4-#1（N23） | 開いたファイルの Monaco 設定をタスク画面と同じ（minimap なし・最終行の余白なし）にそろえる | 同上（minimap） | 修正前: 失敗 |

注: 旧変数（`--bg-raised` `--primary` `--line` `--bg-panel` `--bg-select`）は v3 トークンへの別名にし、旧色の値は計算済みスタイルに現れない。Merge の方式は v3 の `.radio`（`role="radio"`）に置き換えた。
