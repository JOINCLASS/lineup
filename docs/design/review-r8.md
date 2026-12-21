# Lineup 画面レビュー 第8回（デザイン部・2026-12-21）

**見本データへの影響（先に読む）**: このレビューで見本のデータが1か所変わったままになっている。

| 何をしたか | 変わったこと | 今の状態 |
|---|---|---|
| demo-01（競合）のタスク画面で「Workspace で直す」を押した | タスクが「競合」から「解消済み · もう一度 Merge」（停止）に変わった。ファイルの競合の印は残ったまま（N95 が直っていない証拠） | **戻していない**。サーバを起動し直すまで、ホームの「競合」の群は無くなり、demo-01 は「停止」の群（左の欄では「入力待ち」）に出る |
| demo-05 の Workspace で README.md に1行足して ⌘S、Stage・Stage 外しを試した（Commit 欄を見るため） | 途中で README の末尾に `\nInstall` が残り、index にも Stage 済みの版が残った | エディタで消して ⌘S、「すべて外す」で戻した。ファイルは元の 16 バイト（`# Lineup 見本\n`）、`/api/workspaces` で demo-05 の changedCount 0・ahead 0 を確認 |
| demo-05 の README.md に Markdown の見本（コード・表・タスクの印など）を打った | 保存していない | ⌘S を押さずに閉じた。ファイルは変わっていない |

- 対象: main の `e4a506d`（第5版R の T1〜T10、対応表 `review-r7-fixes.md` を含む）。ソース・テスト・設定は変えていない。git の操作もしていない
- 見た画面: 見本データの開発サーバ（ポート 4330。起動 09:16:26 は画面のコードの最後のコミット 00:53 より後。09:45 の取り込み直しは文書とテストだけ）。止めていない・起動し直していない
- 幅と外観: 1024×700 と 1440×900、`colorScheme` で light / dark。細部は deviceScaleFactor 2 で切り抜き。playwright-core＋Chrome（channel chrome・headless。毎回 close）
- 見本の Workspace の ID（今のもの）: リポジトリ本体 `e4f56d359d93`、競合 demo-01 `b76e043e2e44`、要対応 demo-02 `0339a7eab4f7`、入力待ち demo-03 `7ea92d0ae08e`、作業中 demo-04 `f381ef4e1ef2`、停止 demo-05 `4b6dc7862a37`
- 正とするもの: 設計 v3（`docs/design/design-spec.md`）、前回 `review-r7.md`、対応表 `review-r7-fixes.md`
- 比べた相手: Linear・Raycast・Cursor・Vercel ダッシュボード・GitHub（ライトとダーク。2026-12 時点）。奥の画面は VS Code（Source Control・Markdown Preview・Merge Editor）と GitHub Desktop（Summary／Description の Commit 欄）とも比べた
- 画像: `r8/`（224 枚）。素の画面は `{画面}-{light|dark}-{幅}.png`（16 画面＋Workspace 4 種 × 4）、操作は `i-*`、拡大は `z-*`
- 操作したもの: Agent を起動（Tab・↑↓・モデルの選択・長い指示・未導入の Agent）、Commit メッセージ（英語 92 桁・日本語・複数行・下書き・空）、Markdown（ソース／プレビュー／並べる、行き来 3 回）、保存していないタブを閉じる、競合の画面と Diff と「Workspace で直す」、Merge・もう一度 Merge・Discard・Workspace の Merge（競合・入力待ち）・塊の取り消し・Agent の停止・変更なしで完了、`?`（6 画面）、C（6 画面）、Settings 5 区分、Stats（すべて・不具合修正・未知の種類・期間の箱）、Workspace へ移った直後（120〜1500ms）、Workspaces の一覧（J・行を押す）
- 確認ダイアログはすべて Esc で閉じた。Merge・Discard・Commit・取り消し・完了・停止・起動は実行していない。本物の LLM CLI は起動していない

## 総評: 70 点 / 100（前回 67 点から +3）

| 観点 | 配点 | 第1回 | 第2回 | 第3回 | 第4回 | 第5回 | 第6回 | 第7回 | 今回 | 理由（要点） |
|---|---|---|---|---|---|---|---|---|---|---|
| 視覚の一貫性 | 15 | 7 | 9 | 9 | 10 | 11 | 12 | 11 | 11 | 区切りボタンは今も3種類（外観のチップ、Merge の方式の `seg-control`、Markdown の枠つき3つ）。**保存していないタブを閉じる確認だけ別の形**（見出し「確認」・「OK」の青）。Agent を起動は今も色つきの頭文字（C・G・A・X・O）で、ほかの画面の bot の印と違う。素の diff の「未 Stage の変更」欄と素のチェックボックスは残る |
| 情報の優先順位 | 15 | 9 | 10 | 10 | 11 | 11 | 11 | 10 | 10 | Stats に同じ推奨の表が2つ（「種類ごとの推奨」と「定額の推奨」で推奨とトークンが同じ）のまま。解消済みの競合でタスク画面の上に帯が2段のまま。要対応は見出しの札・上の1行・帯の3回同じことを言う。Commit 欄は幅 235px のまま（欄 259px） |
| 操作の分かりやすさと手数 | 15 | 6 | 9 | 10 | 11 | 11 | 11 | 11 | 12 | Agent の停止が押せて確認も出る、Agent を起動でモデルが選べ ↑↓ が効く、Markdown のコードが壊れなくなった。一方、**起動ダイアログで未導入の Aider・Ollama を選べて「起動」が押せる**（N118）、**モデルの箱を開いて Esc を押すとダイアログごと閉じる**（N117）。競合を直す操作（main 側を使う・タスク側を使う）は今も無い |
| 状態の見え方 | 15 | 6 | 8 | 10 | 10 | 11 | 11 | 9 | 9 | **「Workspace で直す」を押すと、印が残ったまま「解消済み」になるのは前回と同じ**（N95。原因は下に書いた）。直す前でも「もう一度 Merge」は押せ、確認に競合のことが無い。**費用は今も画面で食い違う**（全タスク定額なのに一覧 $0.18・タスク画面 $0.46・左下「今日 $5.01」、同じ画面の Stats は「API 換算 ≈$0.35 · 費用に含めない」。N100）。読み込み中の骨組みは 120ms だけ出て、300ms では偽の空（「変更はありません」・Merge が押せる）に戻る |
| フィードバック | 10 | 5 | 6 | 6 | 7 | 7 | 7 | 6 | 7 | 塊の取り消しに確認が付き、Esc で「取り消す」へフォーカスが戻る（N97 直った）。「保存しました」のトーストは今も「main へ Merge」の上に重なる。中身が変わっていなくても ⌘S で「保存しました」が出る |
| キーボード・フォーカス・a11y | 15 | 7 | 8 | 8 | 9 | 10 | 10 | 10 | 11 | 起動ダイアログの radiogroup が1つだけ `tabindex=0` になり ↑↓ で移る。Settings・Workspaces の `?` が画面に合う中身になった。一方、**メニューから開いた「Agent を停止しますか」を Esc で閉じるとフォーカスが `<body>` へ落ちる**（N121）。Workspace の Merge の確認は今も初めのフォーカスが「早送り」。Workspaces の一覧は J も行を押すのも効かない |
| 文言・仕上げ・幅 | 15 | 10 | 10 | 9 | 10 | 11 | 11 | 10 | 10 | 件名の数が欄の外に出て、日本語を表示幅で数えるようになった（N99 直った）。一方、新しく見た確認の文が決まりに合わない（「塊を取り消しますか？」「未保存の変更があります。破棄して閉じますか？」「OK」）。下書きの本文に git の記号「M README.md」。「1 file」「早送り／マージコミット」「claude · subscription」は残る。1024 の Stats の補足は今も右で切れる |

テーマ別の印象（同じ物差しで）: **ダーク 69 点・ライト 70 点**（前回 ダーク 66・ライト 67）。上がった分はテーマに関係なく、奥のダイアログ（取り消しの確認・停止・起動の ↑↓）と Markdown・Commit の数の直しによる。静止画の見た目は前回とほぼ同じ: ライトの Tasks・⌘K・Settings は Linear・GitHub のライトに近い（80〜85 点）。ダークの Diff は文字の地の2段・飽和した赤と緑・斜線が残る（65 点前後。`task-working-dark-1440`）。比べた相手との距離は、Linear・Raycast を 95、Vercel 92、GitHub 88、Cursor 85 として、Workspace の画面 66 点前後（前回 65）、Commit 欄は GitHub Desktop を 90 として 64 点前後（前回 60）、Markdown のプレビューは VS Code を 85 として 74 点前後（前回 65）。

## CEO が直させた所（崩れていないか・ライトとダーク）

| 項目 | ダーク | ライト | 確かめたこと（画像） |
|---|---|---|---|
| Agent を起動のダイアログ（Kbd・未導入・見出し） | 一部 | 一部 | 440px、見出し「Agent を起動」、下に「キャンセル Esc」「起動 ⌘↵」は保たれている。起動先の1行（main のときは注意の色）・モデルの箱が入った。**未導入の印は無くなっている**: Aider・Ollama がほかと同じ見た目で選べる（N118・`i-launch-aider-light-1440`） |
| 1 行の Commit 欄 → 複数行 | 保たれている | 保たれている | textarea 2 行（78px）→ 本文で 138px。件名の数「92/72」は欄の下の右に出て文字に重ならない（`z-commit-72-*`）。日本語は表示幅で「98/72」（`z-commit-ja-*`） |
| Markdown のプレビュー | 保たれている | 保たれている | 3 つの表示を 3 回行き来しても、コードの塊は 2 行のまま（4 通りすべて）。外部画像は「外部画像（読み込まない）」の印 |
| Stats の図の名前の重なり | 直った | 直った | 名前どうしの重なり 0、基準線を横切る名前 0、名前と一番近い点の距離 3〜26px（`z-stats-chart-*`）。細部は N128 |
| ダイアログの部品 | 保たれている | 保たれている | Discard・Merge・もう一度 Merge・変更なしで完了・停止・塊の取り消しは 440px・右下に「キャンセル Esc」＋動詞。保存していないタブだけ崩れている（N119） |
| 確認を閉じた後のフォーカス | 一部 | 一部 | ボタンから開いた 7 種は押したボタンへ戻る。メニューから開いた停止の確認だけ `<body>` へ落ちる（N121） |

## 開発側の対応表と画面が食い違う所

| 対応表の記述 | 画面で確かめたこと | 画像 |
|---|---|---|
| 1（N95・N96・N104）f0c3ab1「マーカー検査、帯の文言、Merge の確認」 | (a) 「Workspace で直す」を押すと、`src/app.ts`・`src/router.ts` に `<<<<<<<` が残ったまま「解消済み · もう一度 Merge できます」になり、「もう一度 Merge」が押せる。原因: 「Workspace で直す」の処理（`taskManager` の 265 行目）が `conflictFiles` を `git diff --diff-filter=U` の結果で上書きし、Base が素直に取り込めると `[]` になる。マーカー検査はその空の一覧に対して行うので必ず「残っていない」になる。(b) 直す前は `unresolvedConflicts` が `undefined` を返すため `conflictMarkers` が付かず、「もう一度 Merge」は押せ、確認も「検証を実行せずに Merge しますか」で競合に触れない。(c) Diff の帯は今も「競合 · 左 main 側 · 右 タスク側」、本文は1枚で6行すべて足した行の緑。(d) Workspace の「main へ Merge」は競合中も押せ、確認の初めのフォーカスは「早送り」 | `task-conflict-light-1440`・`i-remerge-light-1440`・`i-ws-merge-conflict-light-1440`・`i-conflict-fix-in-ws-light-1440`・`i-after-fix-task-light-1440` |
| 2（N97）787826a「塊の取り消し確認」 | 確認は出る・初めはキャンセル・Esc で「取り消す」へ戻る（直った）。文言は 7.15 と違う（N120）。取り消した後の Base との差の取り直しは、実行しない決まりのため確かめていない | `i-confirm-hunk-light-1440` |
| 3（N100）fdeb856「費用表示を billing と一致させる（≈$x（API 換算））」 | 画面は前回と同じ。見本のタスクは 59 件すべて `billing: subscription` なのに、`/api/tasks/:id` が `cost: {amount: 0.46}`（見本の `demoCost`）を返し、画面は `cost` があると「≈」を使わない作りのため。一覧「$0.18」、タスク画面「費用 $0.46」、左下「今日 $5.01 ／ 定額 ≈$0.35」。Stats の「API 換算」列は 5 組み合わせのうち claude-max だけ値、ほかは「—」 | `home-light-1440`・`task-conflict-light-1440`・`stats-light-1440` |
| 4（N76・N46・N88）787826a「読み込み中は骨組み、Merge は無効」 | 120ms は変更の欄に骨組み3本・`aria-busy`・Merge `disabled`（直った）。ただし同じ 120ms で木は骨組みなしの空、Terminal は「Terminal がありません。帯の ＋ で追加できます」、変更の見出しは「変更 0」。300ms では骨組みが消え「変更はありません」・Merge が押せる・木が空（偽の空が残る）。800ms で「main へ Merge」 | `i-ws-load-120ms-light-1440`・`i-ws-load-300ms-light-1440` |
| 6（N99・N103）f639ddb「字数は欄の外・表示幅・幅・書きかけの保持」 | 字数と表示幅は直った。**幅は前回と同じ**（変更の欄 259px・textarea 235px、1024 でも 235px）。「未 Stage の変更」欄（素の diff）と素のチェックボックスは残る | `i-commit-staged-light-1440`・`i-commit-staged-light-1024` |
| 8（N101・N106）f845b7d「Agent の起動（↑↓・モデル・起動先）と停止ボタン」 | 起動: ↑↓・モデル・起動先は入った。ただし ↑↓ は未導入の Aider にも止まる（N118）、頭文字の四角は残る。停止: 「…」のメニューの「Agent を停止」が押せ確認が出る。**Terminal の帯には停止のボタンが無い**（設計・前回の直し方にある所） | `i-stop-menu-dark-1440`・`task-working-dark-1440` |
| 9（N102・N113・N60）f845b7d「Stats 図のラベル」 | 図は直った。N113（1024 で補足が切れる・図の左の空き）と N60（期間の初期値「すべて」）は手が付いていない | `stats-dark-1024`・`i-stats-period-light-1440` |
| 10（N105・N81）f845b7d「Settings・Workspaces 一覧の `?`」 | 2 画面とも「この画面だけで効くキーはありません」になった（直った）。Settings › キーは今も 13 行・行 60px の1枚の表で、`?` と形が違う。G T／G S／G W・`[`・⌘↵・F2・⌘\ はどちらにも無い | `i-keyhelp-settings-light-1440`・`settings-keys-light-1440` |
| 設計 9.9「Agent を起動はタスクの無い Workspace だけ」 | タスクの Workspace（demo-02・demo-05）にも出る。起動の文は「demo-05 · demo/demo-05 で起動します（タスクにはならず…）」 | `ws-task-light-1440`・`i-launch-task-light-1440` |
| 設計 7.15「保存していないタブを閉じる: 保存していない変更を捨てますか／キャンセル・捨てる・保存して閉じる」 | 見出し「確認」、本文「未保存の変更があります。破棄して閉じますか？」、ボタン「キャンセル」「OK」（N119） | `i-confirm-unsaved-light-1440` |

## 第7回の上位10件と N 番号の判定

判定（下の表の 40 行）: **直った 4行**／**一部 8行**／**残った 27行**／確かめられず 1行。

| # | 指摘 | 判定 | 今の状態・残っていること |
|---|---|---|---|
| N95 | 「Workspace で直す」で印が残ったまま解消済み | 残った | 上の表 (a)(b)。ホームでは「停止」の群に「解消済み · もう一度 Merge」（赤）、左の欄は「入力待ち」、見出しは「停止」の3通り（`i-after-fix-home-light-1440`） |
| N96 | 競合の Diff は1枚なのに帯が左右・緑 | 残った | 上の表 (c)。Workspace で開いても `merge.*` の装飾・「main 側を使う」等は無く、印に赤い波線だけ（`i-conflict-fix-in-ws-light-1440`） |
| N97 | 塊の取り消しが確認なし | 直った | 文言は N120 |
| N98 | Markdown のコードが1行につながる | 直った | 4 通り × 3 回で 2 行のまま |
| N99 | 「94/72」が文字に重なる・日本語で出ない | 直った | 欄の下に「92/72」、日本語は「98/72」 |
| N100 | 費用が画面で食い違う | 残った | 上の表。見本のデータの持ち方で直しが効いていない |
| N101 | 起動: モデル・↑↓・起動先 | 一部 | 入った。頭文字の四角・未導入を選べる（N118）・Esc（N117） |
| N102 | Stats の図の名前と点 | 直った | 細部は N128 |
| N103 | Commit 欄が狭い・件名と本文・素の diff | 一部 | 本文の下書きはファイルの一覧になった（ただし「M README.md」の記号。N122）。幅・件名の太さ・「未 Stage の変更」欄は残る |
| N104 | 競合が残る Merge の確認 | 残った | 上の表 (b)(d) |
| N105・N81 | キー表 | 一部 | 上の表 |
| N106 | 作業中に停止が押せない | 一部 | メニューは押せる。Terminal の帯に無い。Esc 後のフォーカス（N121） |
| N107 | 1024 の Workspace で Editor 約 450px | 残った | 木 240＋変更 260 のまま。並べるの各面は約 225px（`i-md-split-dark-1024`） |
| N108 | Markdown の細部 | 一部 | 詰めた一覧は 1 行 22px（直った）。`pre` は `monospace` 14px、中の `code` は SF Mono 11.9px のまま。`align` の無い `th` は中央、タスクの印は素のチェックボックス（`z-md-preview-light`） |
| N109 | 解消済みで帯が2段 | 残った | `i-after-fix-task-light-1440` |
| N110 | 英語と訳語が混ざる | 残った | 「Stage 済みの 1 file を Commit します」「早送り／マージコミット」「claude · subscription」「Unstage」 |
| N111 | 浮く入力欄の見出しの印 | 残った | 「New task ⎇ demo-repo」（`i-c-home-light-1440`） |
| N112 | トーストが「main へ Merge」に重なる | 残った | `i-commit-saved-toast-light-1440` |
| N113 | 1024 の Stats の切れ | 残った | 「重み付き · cache_read は 0.1 倍」が右で切れる（`stats-dark-1024`） |
| N114 | Workspace の空の文が場所を指すだけ | 残った | 「Agent の起動は下の帯、最近の変更は右の欄から」 |
| N115 | 未知の種類の Stats で ID | 残った | 「featureの実績はありません」（`i-stats-feat-full-light-1440`） |
| N116 | `?` の説明の列が2段でずれる | 残った | `i-keyhelp-ws-dark-1440`（「この画面」と「どこでも」で約 9px） |
| N76・N46・N88 | Workspace へ移った直後の偽の空 | 一部 | 上の表 |
| N78・N20 | 同じファイルの状態が画面で違う | 一部 | 両画面で同じ札になった（競合は「U 競合」、demo-02 は「A 新規」）。ただし「A 新規」なのに「+23 −5」（N129） |
| N47 | ホームの C で浮く入力欄 | 残った | 浮く入力欄が出て、上の入力欄は隠れる（`i-c-home-light-1440`） |
| N48 | Base branch の書き方 | 残った | ホーム「Base branch main」、浮く入力欄「main」 |
| N53・N82 | 停止の出力・文の重なり | 残った | 停止の帯は出力 4 行（`task-stopped-light-1440`）。要対応は見出しの札・上の1行・帯の3回（`task-attention-light-1440`） |
| N57 | Agents の並び・未導入が開く | 残った | Claude Code・Gemini CLI・Aider（開く）・Codex CLI・Ollama（開く）（`settings-agents-dark-1440`） |
| N59 | Settings の説明が実装の説明 | 残った | 「−・＋ か ↑↓ で変えるとすぐ保存します。直接入れた数は範囲内に収めて…」。タスクの区分に「workbench.config.json に taskKinds があるときは」（N126） |
| N60 | Stats の期間の初期値 | 残った | 「すべて」。選べるのは 7日・30日・90日・すべて |
| N62 | CSS に2つの配色 | 確かめられず | 今回は見ていない |
| N64 | 「…」のメニュー | 一部 | 停止が押せるようになった。区切り 0・キーの表示 0 のまま |
| N65・N66・N74・N93 | 一覧の細部 | 残った | `z-workspaces-rows-light` |
| N79・N6 | 1024 で Diff が狭い・Terminal の空き | 残った | `task-attention-light-1024` |
| N80 | Workspaces の行を押しても開かない・J/K | 残った | 名前の文字以外を押しても移らない。J でフォーカスも選択も変わらない |
| N83 | Diff の `+`・`−` が行番号に付く | 残った | `task-working-dark-1440` |
| N84 | 検証失敗のまま取り込んで緑の「完了」 | 残った | `task-done-failed-dark-1440` |
| N92 | Terminal の先頭に反転した記号 | 残った | `i-md-split-dark-1024` |
| L3・L4・L10 | ダークの Diff の地・括弧・斜線 | 残った | `task-working-dark-1440` |
| L8・N85 | 区切りボタンが3つの形 | 残った | 外観・Merge の方式・Markdown |

## 新しい指摘

番号は前回から続けて N117〜。重さ: **S1** 使えない・誤解させる／**S2** プロの水準を明らかに下回る／**S3** 目に付く仕上げの粗さ／**S4** 細部。

### S1

**N118. Agent を起動で、未導入の Aider・Ollama を選べて「起動」が押せる**
- 再現: Workspace の「Agent を起動」→ 5 行ともほかと同じ見た目。Claude Code の上で ↓ を2回押すと Aider に選択が移り、「起動」は押せる（`disabled` なし）（`i-launch-aider-light-1440`）
- 原因の手がかり: ダイアログが使う `/api/agent-kinds` は 5 つすべて `installed: true` を返す。Settings › Agents が使う `/api/agents/status` は Aider・Ollama を `not-installed`（未導入）と返す。2 つの出どころが食い違う
- 何が悪いか: 押すと起動に失敗するか、PATH に無いコマンドを Terminal で走らせる。前回 CEO が直させた「未導入」の見せ方が、このダイアログで消えている
- 直し方: 「使えるか」は `/api/agents/status` の `status` だけを正とし（7.12 の決まり）、`agent-kinds` の `installed` は表示に使わない。未導入の行は `aria-disabled="true"`・文字 `--text-disabled`・右に「Settings で入れる」（リンク）。↑↓ は未導入を飛ばす。e2e に「未導入は選べない・起動が押せない」を足す
- 優先度: 最優先

### S2

**N117. 起動ダイアログでモデルの箱を開いて Esc を押すと、ダイアログごと閉じる**
- 再現: 「Agent を起動」→ モデルの箱（`role="combobox"`）を押して一覧を開く → Esc → 一覧もダイアログも閉じる（`i-launch-model-open-light-1440`）
- 何が悪いか: 7.19・7.5 では Esc は「開いている一番上の物」だけを閉じる。最初の指示を書いた後だと書いた分を失うおそれがある（書いた文が残るかは確かめていない）
- 直し方: 選択の箱の `keydown` の Esc で `stopPropagation()` し、箱だけ閉じてフォーカスを combobox に戻す。Modal 側は「中に開いた popover があれば Esc を渡さない」を共通にする（New task の選択の箱も同じか確かめる）
- 優先度: 高

**N119. 保存していないタブを閉じる確認が、ほかの確認と違う形**
- 再現: Workspace で README.md を編集し（保存しない）、タブの × を押す（`i-confirm-unsaved-light-1440`・`i-confirm-unsaved-dark-1440`）
- 何が悪いか: 見出し「確認」（問いでない）、本文「未保存の変更があります。破棄して閉じますか？」（「？」）、ボタン「OK」（動詞でない。危ない操作なのに primary の青）、「保存して閉じる」が無い。設計 7.15 の表と違う。VS Code は「保存しない／キャンセル／保存」の3つ
- 直し方: 7.15 の行のとおり、見出し「保存していない変更を捨てますか」、本文「README.md の変更は保存されていません。」、ボタン「キャンセル」「捨てる」（danger）「保存して閉じる」（primary）。`ConfirmDialog` に3つ目のボタンを渡す形にし、汎用の「確認」「OK」の既定値を消す（既定値が残ると次も同じことが起きる）
- 優先度: 高

**N121. メニューから開いた確認を Esc で閉じると、フォーカスが `<body>` へ落ちる**
- 再現: `/tasks/demo-04` の「…」→「Agent を停止」→ 確認（初めはキャンセル。ここは正しい）→ Esc → `document.activeElement` が `<body>`（4 通りとも）（`i-confirm-stop-light-1440`）
- 直し方: メニューの行は確認を開く時点で消えるので、戻り先を「メニューを開いたボタン（…）」にする（7.16「閉じたら開く前の要素へ戻す」）。e2e に「メニュー → 確認 → Esc で … にフォーカス」を足す
- 優先度: 高

**N125. 同じファイルに Stage 済みと未 Stage の両方があるとき、変更の欄は「Stage 済み 1」だけ**
- 再現: README.md を Stage した後でさらに編集した状態（`i-commit-mixed-light-1440`）。右の欄は「Stage 済み 1 · README.md（チェックあり）」だけで、まだ Stage していない変更があることが分からない。Editor の下の「未 Stage の変更」欄にだけ出る
- 何が悪いか: そのまま Commit すると、見えていない半分が入らない。VS Code・GitHub Desktop は同じファイルを両方のまとまりに出す
- 直し方: 「Stage 済み」と「未 Stage」の両方に行を出す（設計 9.9 のまとまりのとおり）。Commit の補足を「Stage 済みの 1 ファイルを Commit します（README.md に Stage していない変更があります）」に
- 優先度: 高

### S3

**N120. 塊の取り消しの確認の文** — `i-confirm-hunk-light-1440`。見出し「塊を取り消しますか？」（「？」、「塊」は画面のほかの所に出ない言葉）、本文「README.md のこの塊を取り消します。作業ツリーの変更は元に戻せません。」（どの行か書いていない・「作業ツリー」）。7.15 のとおり「この変更を取り消しますか ／ README.md の 2〜3 行目の変更を、最後の Commit の状態に戻します。元に戻せません。」
**N122. 下書きの本文に git の記号と指示の写し** — `z-commit-draft-light`。「README の導入手順を更新 ／ M README.md ／ README の導入手順を更新。関連するテストも確認してください。」。`M` は 11 章で画面に出さない記号。本文は「変えたファイル: README.md」とし、指示の写しは入れない（何を・なぜ、の「なぜ」にならない）
**N126. Settings › タスクに設定の鍵名、検証の行が無い** — `settings-tasks-light-1440`。見出し「タスクの種類と検証」の下は「タスクの種類」と「同時に動かす Agent の上限」だけで、検証コマンドの行が無い。説明に「workbench.config.json に taskKinds があるときは」（11 章で使わない鍵名）。上限は一般の区分と重複（「一般で変えられます」）
**N129. 「A 新規」なのに削除の行がある** — `task-attention-light-1440`。settings.ts は「A 新規 +23 −5」で、Diff の左（Base 側）に中身がある。新規のファイルなら −0 で左は空のはず。札をファイルの有無（Base にあるか）から決めるか、見本のデータを合わせる
**N130. Agent の停止の確認の本文が見出しをなぞる** — 「Agent を停止しますか ／ Agent を停止します。実行中の作業は中断され、Workspace は残ります。」。本文は結果だけ（「実行中の作業は中断します。Workspace と変更は残ります。」）

### S4

**N127. 起動ダイアログのモデルの初期値が「CLI の既定モデル」** — Claude Code を選んでいても、一覧（opus・sonnet・haiku）が届く前に決まるため「CLI の既定モデル」になる。New task と同じく推奨か前回の値にする。起動先の1行はインラインの style（`launch-target` に class を作る）
**N128. Stats の図の細部** — `z-stats-chart-bug-light`。「Claude Code · opus 4件」の文字が点から 3px で、点に乗って見える。sonnet と claude-max の引き出し線が名前の端でなく名前の外を通る。名前は点から 8px 以上離し、線は名前の端から点へ
**N131. 読み込み中の骨組みが欄の端まで伸びる** — `i-ws-load-120ms-light-1440`。変更の欄の骨組み3本が左右の余白（12px）を無視して右端まで。本物の行と同じ内側に収める

## 画面ごとの「道具として足りるか」（VS Code・GitHub Desktop と比べて）

| 画面 | 足りる所 | 足りない所 | 判定 |
|---|---|---|---|
| Workspace（ファイル・Editor・Terminal） | 木・タブ・⌘P・⌘⇧F・分割・Terminal の追加・保存していないタブの確認 | 移った直後の偽の空（N76）。1024 で Editor が狭い（N107）。競合の解決の操作が無い（N96）。塊の操作が Editor でなく下の素の diff の欄 | VS Code の半分ほど。読むには足りるが、直す道具としては足りない |
| Commit メッセージ欄 | 複数行・下書き・表示幅での数・押せない理由・⌘↵ | 幅 235px（N103）、Stage の半分が見えない（N125）、件名と本文の区別、Amend・Commit して Push が無い | GitHub Desktop の Summary／Description にまだ届かない |
| Markdown のプレビュー | 3 つの表示・無害化・コードの改行・詰めた一覧・外部画像の印 | `pre` の書体、表の見出しの揃え、タスクの印が素のチェックボックス（N108） | VS Code の Preview に近い。日常の確認には足りる |
| 競合の画面と Diff | 帯に「Workspace で直す」「Agent に直させる」 | 開いただけで解消済み（N95）、帯の左右（N96）、印があっても Merge できる（N104） | VS Code の Merge Editor・GitHub の競合の画面に届かない。最優先 |
| Merge・Discard・取り消し・停止・完了の確認 | 問いの見出し・結果だけの本文・初めはキャンセル・Esc でボタンへ戻る（7 種） | 保存していないタブ（N119）、取り消しの文（N120）、停止の Esc 後（N121）、Workspace の Merge の初めのフォーカス | GitHub Desktop と同じ水準まであと一歩 |
| Agent を起動 | 起動先の1行・モデル・↑↓・Tab の順が見た目どおり | 未導入を選べる（N118）、Esc で全部閉じる（N117）、頭文字の四角 | Cursor の Agent の起動に届かない |
| `?` のキー表 | 6 画面で中身が画面に合う | 抜けたキー（G T 等・⌘↵・F2・⌘\）、Settings › キーと形が違う、列のずれ（N116） | 読むだけの表としては足りる |
| 浮く入力欄（C） | Base branch が切れない、⌘⇧↵・Esc の案内 | ホームでも浮く（N47）、見出しの印（N111） | 足りる |
| Settings | 区分・トグル・stepper・導入手順のコピーと実行 | 説明が実装の言葉（N59・N126）、Agents の並び（N57）、検証コマンドの行が無い（N126） | 項目が少ないので足りるが、検証の設定が画面でできない |
| Stats | 図の名前が読める・凡例・下の表・期間の箱 | 費用の食い違い（N100）、推奨の表が2つ、API 換算が1組だけ、1024 の切れ（N113）、期間の初期値（N60） | 判断に使うには N100 を直す必要がある |

## 直す順番（上位10件）

1. **N95・N96・N104 競合を事実どおりに**（「Workspace で直す」で `conflictFiles` を上書きせず元の競合のファイルを残し、マーカー検査は元の一覧に対して行う。直す前も `conflictMarkers` を出して「もう一度 Merge」と Workspace の Merge を `disabled`。帯から左右の言葉を消し、1枚の表示に `merge.*` の装飾と「main 側を使う／タスク側を使う／両方」。e2e は「Base が素直に取り込めるが、ファイルに印が残る」場合を足す）— `r8/i-after-fix-task-light-1440.png`・`r8/i-conflict-fix-in-ws-light-1440.png`・`r8/i-remerge-light-1440.png`・`r8/task-conflict-light-1440.png`
2. **N118・N117 Agent を起動**（使えるかは `/api/agents/status` だけを正とし、未導入は選べない見た目と「Settings で入れる」。選択の箱の Esc は箱だけ閉じる）— `r8/i-launch-aider-light-1440.png`・`r8/i-launch-model-open-light-1440.png`
3. **N100 費用の出し方を1つに**（見本の `demoCost` も含め、`billing: subscription` のタスクは `cost` を返さず API 換算として返す。一覧・タスク画面・左下・Stats の列を同じ関数で。e2e は見本データで「定額のタスクに $ の費用が出ない」を数える）— `r8/home-light-1440.png`・`r8/stats-light-1440.png`
4. **N119・N120・N121・N130 確認ダイアログの残り**（保存していないタブを 7.15 の3ボタンに、汎用の「確認」「OK」の既定値を消す、取り消しの文に行の範囲、メニューから開いた確認は「…」へ戻す）— `r8/i-confirm-unsaved-light-1440.png`・`r8/i-confirm-hunk-light-1440.png`・`r8/i-confirm-stop-light-1440.png`
5. **N76・N46・N88 Workspace の読み込み中**（木・Terminal・変更の件数も骨組みにし、届くまで「変更はありません」「Terminal がありません」を出さない、Merge は届いて条件を満たすまで `disabled`）— `r8/i-ws-load-120ms-light-1440.png`・`r8/i-ws-load-300ms-light-1440.png`
6. **N103・N125・N122 Commit 欄と変更の欄**（変更の欄 300px と境目のドラッグ、同じファイルを両方のまとまりに出す、「未 Stage の変更」欄をやめて塊の操作を Editor の Diff へ、素のチェックボックスをやめる、下書きから `M` と指示の写しを消す）— `r8/i-commit-mixed-light-1440.png`・`r8/i-commit-staged-light-1440.png`・`r8/z-commit-draft-light.png`
7. **N106・N109・N53 タスク画面の帯**（Terminal の帯に「停止」、解消済みの帯を1本に、停止の出力を1行に、要対応の文を1回に）— `r8/task-working-dark-1440.png`・`r8/i-after-fix-task-light-1440.png`・`r8/task-stopped-light-1440.png`
8. **N113・N60・Stats の推奨の表を1つに**（1024 で上の数字を 3＋2 の2段、期間の初期値を「30日」、「種類ごとの推奨」と「定額の推奨」を1つの表に、API 換算を全組み合わせに）— `r8/stats-dark-1024.png`・`r8/i-stats-bug-full-light-1440.png`
9. **N105・N80・N116 キーと一覧**（Settings › キーを `ShortcutTable` に、抜けたキーを足す、Workspaces の行を押して開く・J/K、説明の列をそろえる）— `r8/settings-keys-light-1440.png`・`r8/i-keyhelp-ws-dark-1440.png`・`r8/z-workspaces-rows-light.png`
10. **L8・N85・N110・N126 部品と言葉の統一**（区切りボタンを1つの形にして外観・Merge の方式・Markdown に使う、「1 ファイル」「Fast-forward／Merge commit」「定額」に、Settings › タスクに検証コマンドの行と鍵名の無い説明）— `r8/i-md-split-light-1440.png`・`r8/i-ws-merge-waiting-light-1440.png`・`r8/settings-tasks-light-1440.png`

## 数えたもの・測った値

- 横スクロール: 1024・1440 × ライト・ダークの 16 画面と Workspace 4 種（80 枚）で 0
- `data-theme` が OS の設定どおり: 80 枚すべて一致
- console error・pageerror: 80 枚の撮影で 0
- 確認ダイアログ: 出せたのは 8 種（Discard・Merge・もう一度 Merge・変更なしで完了・Workspace の Merge × 2・Agent の停止・塊の取り消し）＋保存していないタブ。初めのフォーカスはキャンセル 7／「早送り」2（Workspace の Merge）。Esc の後、押したボタンへ戻る 8／9（停止だけ `<body>`）。幅はすべて 440px
- Agent を起動: Tab の順は 最初の指示 → キャンセル → 起動 → Agent（選んだ1行だけ）→ モデル → 最初の指示。↓ で Gemini CLI → Aider → Codex CLI（未導入にも止まる）。textarea は `resize: none`、10 行で 92px（中でスクロール）。モデルの一覧は opus・sonnet・haiku・CLI の既定モデル
- Commit 欄: 変更の欄 259px、textarea 235×78px（1024 でも 235px）→ 本文で 138px、13px/20px。英語 92 字で「92/72」、日本語 49 字で「98/72」（表示幅）。空のとき Commit は `disabled`・title「メッセージを書くと Commit できます」
- Markdown のプレビュー: コードの塊の行数は 4 通り × 3 回で 2 行のまま。詰めた一覧の行 22px。本文 14px/22.4px、`pre` は `monospace` 14px、中の `code` は SF Mono 11.9px。`th` は align なしで中央、`align="right"` で右
- Workspace へ移った直後（demo-03）: 120ms 骨組み 4・`aria-busy` 1・Merge `disabled`、「Terminal がありません」あり。300ms 骨組み 0・「変更はありません」・Merge `enabled`。800ms 「main へ Merge」
- `?` の表: 6 画面すべて中身が画面に合う（前回 4）。Stats・Settings・Workspaces は「この画面だけで効くキーはありません」
- Stats の図: 名前どうしの重なり 0、基準線を横切る名前 0、名前と一番近い点の距離 3〜26px
- 費用: `/api/tasks` の 59 件すべて `billing: subscription`。demo-01 の詳細は `cost: {amount: 0.46}` を返す

対比: 配色の変更が無いため、前回の表から値の変わった組み合わせは無い。

## 撮った画像（`r8/`）

- 素の画面（`-light-`・`-dark-` × `1024`・`1440`）: `home`・`task-attention`（demo-02）・`task-waiting`（demo-03）・`task-working`（demo-04）・`task-stopped`（demo-05）・`task-conflict`（demo-01、「Workspace で直す」を押す前）・`task-done`（demo-06）・`task-done-failed`（demo-08）・`task-discarded`（demo-10）・`stats`・`workspaces`・`settings-{general,agents,tasks,config,keys}`・`ws-{task,main,conflict,stopped}`
- 確認（4 通り）: `i-discard-*`・`i-merge-*`・`i-remerge-*`・`i-complete-nochange-*`・`i-ws-merge-conflict-*`・`i-ws-merge-waiting-*`・`i-stop-menu-*`（メニュー）・`i-confirm-stop-*`、ライト 1440 だけ `i-confirm-hunk-light-1440`、`i-confirm-unsaved-{light,dark}-1440`
- Agent を起動: `i-launch-main-*`・`i-launch-task-*`（4 通り）、`i-launch-model-open-light-1440`・`i-launch-long-light-1440`・`i-launch-aider-light-1440`、拡大 `z-launch-main-light`
- Commit 欄: `i-commit-{changed,staged,72}-{light,dark}-1440`・`i-commit-staged-light-1024`・`i-commit-saved-toast-light-1440`・`i-commit-mixed-light-1440`（Stage 済みと未 Stage が混ざった状態）・`i-commit-restored-light-1440`（戻した後）、拡大 `z-commit-{72,ja,multi,draft}-{light,dark}`
- Markdown: `i-md-default-light-1440`・`i-md-source-{light,dark}-1440`・`i-md-{preview,split}-*`（4 通り）、拡大 `z-md-preview-light`
- `?`・C（6 画面 × 4 通り）: `i-keyhelp-{home,task,ws,stats,settings,workspaces}-*`・`i-c-{…}-*`
- 競合を直す流れ: `z-conflict-header-light`（押す前の見出しの行）・`i-conflict-fix-in-ws-light-1440`・`i-after-fix-{task,home}-light-1440`・`i-after-fix-task-dark-1440`・`i-conflict-ws-dark-1440`
- Workspace へ移った直後: `i-ws-load-{120,300,800,1500}ms-light-1440`
- Stats: `i-stats-{all,bug,feat}-full-light-1440`（全体）・`i-stats-period-light-1440`、拡大 `z-stats-chart-{all,bug}-{light,dark}`
- Workspaces の行: `z-workspaces-rows-light`

確かめられなかったもの: 塊を取り消した後の Base との差の取り直し（取り消しを実行しない決まり）、空の Workspace の削除の確認（見本に該当なし）、起動ダイアログで書いた指示が Esc の後に残るか、実データでの競合の解消の判定、初回（使える Agent が0）・承認待ちの画面、実データの xterm での ⌘J、WebKit、Electron の実機、ハイコントラスト（`prefers-contrast: more`）。
