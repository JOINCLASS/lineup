# 画面レビュー 第9回の指摘と修正の対応表

元の指摘: `docs/design/review-r9.md`。N 番号は同文書の見出し・表のとおり。第5版T2 のコミットが対象。

- 「確かめたテストのファイル」は、そのコミットが追加・変更した `tests/` のファイル。ここに書いたものはすべて実在する
- 見た目（画面の撮影）は受け入れの根拠にしていない

## 対応表

| 指摘番号 | 指摘の要約 | 修正のコミット | 確かめたテストのファイル |
|---|---|---|---|
| N132 | ⌘K を Esc で閉じるとフォーカスが `<body>` へ落ちる | bdba1a6 「T5: Workspace と画面の残りの修正」 | `tests/e2e/r9-workspace.test.ts` |
| N136 | 1024 の Workspace で Editor が約 410px に縮む | bdba1a6 「T5」 | `tests/e2e/r9-workspace.test.ts` |
| N130 | 停止の確認の本文が見出しをなぞる | bdba1a6 「T5」 | `tests/e2e/r9-workspace.test.ts`、`tests/audit-items-17-18.test.tsx` |
| N131 | 骨組みが欄の端まで伸びる | bdba1a6 「T5」 | `tests/e2e/r9-workspace.test.ts`、`tests/notify-diff-tab-ui.test.tsx` |
| N100 | Stats の合計と API 換算列が一覧と合わない | 3336421 「T6: Stats の一致・表示名・図のラベルと小さな残り」 | `tests/e2e/small-r15.test.ts` |
