# 画面レビュー 第10回の指摘と修正の対応表

元の指摘: `docs/design/review-r10.md` の N 番号。N 番号は同文書のとおり。修正は第5版U のコミットが対象。

- 「確かめたテストのファイル」は、そのコミットが追加・変更した `tests/` のファイル。ここに書いたものはすべて実在する
- 見た目（画面の撮影）は受け入れの根拠にしていない

## 訳語の選択

Fast-forward は「早送り」、Merge commit は「マージコミット」の 1 つに統一した（Merge の方式の選択、確認の文、Workspace の Git の欄で同じ語）。既存の画面の語に合わせ、`tests/e2e/keys-and-lists-r10.test.ts` で確かめている。

## 対応表

| 指摘番号 | 指摘の要約 | 修正のコミット | 確かめたテストのファイル |
|---|---|---|---|
| N133 | 競合の Workspace の「main へ Merge」が最初から押せる | 7fe3904 「T2: 競合を Workspace で解決できるようにする」 | `tests/e2e/conflict-resolve-in-ws.test.ts` |
| N150 | 競合の Merge の確認が競合に触れない | 7fe3904 「T2」 | `tests/e2e/conflict-resolve-in-ws.test.ts` |
| N144 | 競合のファイルが差の無い「（差分）」のタブで開く | 7fe3904 「T2」 | `tests/e2e/conflict-resolve-in-ws.test.ts` |
| N96 | 競合の Diff に解決の操作が無い | 7fe3904 「T2」 | `tests/e2e/conflict-resolve-in-ws.test.ts` |
| N152 | 見本で「作業中 1」なのに左下は 0 | 056d246 「T3: 同時実行の表記と見本の数え方」 | `tests/e2e/concurrency-label.test.ts` |
| N145 | Commit 欄の初めの高さが低く案内文が切れる | d5ac522 「T5: Workspace の幅・Commit 欄・読み込み中表示」 | `tests/e2e/workspace-r10.test.ts` |
| N146 | 1024 で左の欄を開くと Editor が縮む | d5ac522 「T5」 | `tests/e2e/workspace-r10.test.ts` |
| N76 | Workspace へ移った直後の偽の空 | d5ac522 「T5」 | `tests/e2e/workspace-r10.test.ts` |
| N112 | トーストが「main へ Merge」に重なる | d5ac522 「T5」 | `tests/e2e/workspace-r10.test.ts` |
| N122 | Commit 下書きに指示の写し | d5ac522 「T5」 | `tests/e2e/workspace-r10.test.ts` |
| N119 | 未保存タブの確認に「保存して閉じる」が無い | d5ac522 「T5」 | `tests/e2e/workspace-r10.test.ts` |
| N53 | 停止の出力・帯の重なり | b289719 「T7: タスク画面の帯・Merge 後の遷移・定額表示」 | `tests/e2e/task-bands-r10.test.ts` |
| N82 | 要対応の文が 3 回出る | b289719 「T7」 | `tests/e2e/task-bands-r10.test.ts` |
| N137 | 0 ファイルで案内が合わない | b289719 「T7」 | `tests/e2e/task-bands-r10.test.ts` |
| N84 | 検証失敗のまま取り込んだ完了が緑 | b289719 「T7」 | `tests/e2e/task-bands-r10.test.ts` |
| N149 | 起動のモデルの一覧に claude-max が並ぶ | b289719 「T7」 | `tests/e2e/task-bands-r10.test.ts` |
| N147 | `?` の表で Kbd が 2 つの形 | c4a64c2 「T8: キー表・Workspaces 一覧・Stats・言葉の整理」 | `tests/e2e/keys-and-lists-r10.test.ts` |
| N151 | `?` の説明が 1 字で折り返す | c4a64c2 「T8」 | `tests/e2e/keys-and-lists-r10.test.ts` |
| N105 | キー表の抜け・Settings › キーの形 | c4a64c2 「T8」 | `tests/e2e/keys-and-lists-r10.test.ts` |
| N80 | Workspaces の行を押しても開かない・J/K | c4a64c2 「T8」 | `tests/e2e/keys-and-lists-r10.test.ts` |
| N148 | Stats の 2 つの表で同じ指標が片方だけ「—」 | c4a64c2 「T8」 | `tests/e2e/keys-and-lists-r10.test.ts` |
| N113 | Stats の図の左の空き | c4a64c2 「T8」 | `tests/e2e/keys-and-lists-r10.test.ts` |
| N115 | 未知の種類の Stats で ID が出る | c4a64c2 「T8」 | `tests/e2e/keys-and-lists-r10.test.ts` |
| N110 | 英語と訳語が混ざる | c4a64c2 「T8」 | `tests/e2e/keys-and-lists-r10.test.ts` |
| N126 | Settings › タスクに鍵名、検証の行が無い | c4a64c2 「T8」 | `tests/e2e/keys-and-lists-r10.test.ts` |
| N139 | 1024 のホームで Agent の名前が消える | c4a64c2 「T8」 | `tests/e2e/keys-and-lists-r10.test.ts` |
| N142 | 「Workspace を開く」の一部だけ等幅 | c4a64c2 「T8」 | `tests/e2e/keys-and-lists-r10.test.ts` |
| N143 | Terminal の「Agent  は動いていません」の空き | c4a64c2 「T8」 | `tests/e2e/keys-and-lists-r10.test.ts` |
