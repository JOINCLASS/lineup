# 画面レビュー 第8回の指摘と修正の対応表

元の指摘: `docs/design/review-r8.md` の N 番号。修正は第5版S2（S6〜S8）のコミットが対象。

- 「確かめたテスト」は、そのコミットが追加・変更した `tests/` のファイル。ここに書いたものはすべて実在する
- 見た目（画面の撮影）は受け入れの根拠にしていない
- 上位 10 件に入らない N76・N46・N88 は、`review-r8.md` の記載に従い Workspace 読み込み中表示の一部として扱った

## 対象の N 番号

| 番号 | 指摘の要約 | 修正コミット | 確かめたテスト |
|---|---|---|---|
| N119 | 保存していないタブを閉じる確認が、ほかの確認と違う形（見出しにファイル名・「保存せずに閉じる」） | c299768 「T1: S6」 | `tests/e2e/confirm-and-loading.test.ts` |
| N120 | 塊の取り消しの確認の見出し（「この変更を取り消しますか」） | c299768 「T1: S6」 | `tests/e2e/confirm-and-loading.test.ts` |
| N121 | 停止の確認を Esc で閉じるとフォーカスが `<body>` へ落ちる | c299768 「T1: S6」 | `tests/e2e/confirm-and-loading.test.ts` |
| N130 | 停止の確認の本文が見出しをなぞる | c299768 「T1: S6」 | `tests/e2e/confirm-and-loading.test.ts` |
| N76 | Workspace へ移った直後の偽の空 | c299768 「T1: S6」 | `tests/e2e/confirm-and-loading.test.ts` |
| N46 | 読み込み中に「変更はありません」が出る | c299768 「T1: S6」 | `tests/e2e/confirm-and-loading.test.ts` |
| N88 | 読み込み中でも Merge が押せる | c299768 「T1: S6」 | `tests/e2e/confirm-and-loading.test.ts` |
| N103 | 同じファイルに Stage 済みと未 Stage の両方があるとき片方しか出ない | 1a6584e 「T2: S7」 | `tests/e2e/commit-message.test.ts` |
| N125 | 変更の欄の Stage 状態の群分け | 1a6584e 「T2: S7」 | `tests/e2e/commit-message.test.ts` |
| N122 | 下書きの本文に git の記号（「M README.md」） | 1a6584e 「T2: S7」 | `tests/e2e/commit-message.test.ts` |
| N106 | 作業中・承認待ちの帯とモデルの印 | 13e47fb 「T3: S8-a」 | `tests/e2e/small-r14.test.ts`、`tests/config-trust-dialog.test.tsx` |
| N109 | 帯と完了導線（入力待ちの帯・「完了にする」） | 13e47fb 「T3: S8-a」 | `tests/e2e/small-r14.test.ts`、`tests/e2e/workbench.test.ts` |
| N53 | ⌘K の完了検索 | 615a6ee 「T4: S8-b」 | `tests/e2e/small-r14.test.ts` |
| N113 | Markdown の相対画像と `<details>` | 615a6ee 「T4: S8-b」 | `tests/e2e/markdown-preview.test.ts`、`tests/markdown-sanitize.test.ts` |
| N60 | `?` のキー一覧に ⌘⇧V が無い | 615a6ee 「T4: S8-b」 | `tests/e2e/keys-per-screen.test.ts` |
| N105 | Stats の補足が 1024 で切れる | 2e8e9de 「T5: S8-c」 | `tests/e2e/small-r14.test.ts` |
| N80 | Stats の期間の初期値・推奨の表が 2 つ | 2e8e9de 「T5: S8-c」 | `tests/e2e/small-r14.test.ts`、`tests/stats-unify.test.ts` |
| N116 | ライトテーマの札のコントラスト | 2e8e9de 「T5: S8-c」 | `tests/e2e/small-r14.test.ts` |
