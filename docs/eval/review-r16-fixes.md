# 外部評価 第16回の指摘と修正の対応表

元の指摘: `docs/eval/review-r16.md` の「直す順の上位 10 件」。修正は第5版U（U1〜U8）のコミットが対象。

- 「確かめたテストのファイル」は、そのコミットが追加・変更した `tests/` のファイル。ここに書いたものはすべて実在する
- 各テストは、評価者の再現手順（pid の無い Codex の記録、後から起動した同モデルの Gemini、実際の画面の部品と下地など）を入力にしている
- 見た目（画面の撮影）は受け入れの根拠にしていない

## 対応表

| 指摘番号 | 指摘の要約 | 修正のコミット | 確かめたテストのファイル |
|---|---|---|---|
| 上位 1 | 使用量の結び付けが作業中に効かず、Codex・Gemini は確定でも別 Agent の分が入る | dc6e941 「T1: 使用量の計算関数を 1 つにし Codex・Gemini を起動割り当てで数える」 | `tests/usage-attribution-live.test.ts` |
| 上位 2 | 自分の側を残して解消すると、Workspace で Commit も Merge もできない | 7fe3904 「T2: 競合を Workspace で解決できるようにする」 | `tests/e2e/conflict-resolve-in-ws.test.ts` |
| 上位 3 | 「Agent n / 上限 実行中」の言葉と見本の 0 | 056d246 「T3: 同時実行の表記と見本の数え方」 | `tests/e2e/concurrency-label.test.ts` |
| 上位 4 | ライトのコントラスト 2 件が 3 回続けて同じ値 | 1e38981 「T4: コントラスト不足の札の文字色を濃くする」 | `tests/e2e/contrast-real.test.ts` |
| 上位 5 | 2 度目の競合の帯が同じ指示を 2 度言う | 7fe3904 「T2」 | `tests/e2e/conflict-resolve-in-ws.test.ts` |
| 上位 6 | 定額のモデルの見え方 | b289719 「T7: タスク画面の帯・Merge 後の遷移・定額表示」 | `tests/e2e/task-bands-r10.test.ts` |
| 上位 7 | 「合格 1 件あたり」の分子と分母 | 8247db4 「T6: 「合格 1 件あたり」の分子を分母のタスクにそろえる」 | `tests/per-pass-cost.test.ts` |
| 上位 8 | Workspace の読み込み中の見出し「変更 0」 | d5ac522 「T5: Workspace の幅・Commit 欄・読み込み中表示」 | `tests/e2e/workspace-r10.test.ts` |
| 上位 9 | Merge の後の行き先 | b289719 「T7」 | `tests/e2e/task-bands-r10.test.ts` |
| 上位 10 | 小さな残り（⌘J・Gemini の版・壊れた設定の位置・Merge を断る知らせの重なり） | c4a64c2 「T8: キー表・Workspaces 一覧・Stats・言葉の整理」、d5ac522 「T5」 | `tests/e2e/keys-and-lists-r10.test.ts`、`tests/e2e/workspace-r10.test.ts` |
