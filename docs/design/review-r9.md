# Lineup 画面レビュー 第9回（デザイン部・2026-12-22）

**見本データへの影響（先に読む）**: このレビューの後も、見本のデータは元の状態に戻っている。

| 何をしたか | 変わったこと | 今の状態 |
|---|---|---|
| demo-01（競合）のタスク画面で「Workspace で直す」を押した | 状態は「競合」のまま（N95 が直った証拠）。`/api/tasks/demo-01` の `conflictMarkers` が `true` になった（押す前は値なし） | 戻す必要なし。ホームの「競合」の群・左の欄・帯は押す前と同じ |
| demo-05 の Workspace で README.md に1行足して ⌘S、Stage・Stage 外しを試した（Commit 欄を見るため。2 回） | 1 回目は撮影の途中で止まり、README の中身は元に戻ったが、index に Stage 済みの版が残った（`MM`） | 画面の「すべて外す」で外した。ファイルは元の 16 バイト（`# Lineup 見本\n`）、作業ツリーの差 0、`/api/workspaces` で demo-05 の changedCount 0・ahead 0 を確認。2 回目は撮影の最後で ⌘Z・⌘S・Stage 外しで戻り、同じ確認をした |
| demo-05 の README.md に1文字足して、タブの × を押した／Markdown の見本を打った | 保存していない | ⌘S を押さずに閉じた。ファイルは変わっていない |

- 対象: main の `0bc0bac`（第5版S の T1〜T5 と第5版S2 の T1〜T7、対応表 `review-r8-fixes.md` を含む）。ソース・テスト・設定は変えていない。git の操作もしていない
- 見た画面: 見本データの開発サーバ（ポート 4330。起動 12/21 19:09 は画面のコードの最後のコミット 18:21・統合テストのコミット 19:01 より後）。止めていない・起動し直していない
- 幅と外観: 1024×700 と 1440×900、`colorScheme` で light / dark。細部は deviceScaleFactor 2 で切り抜き。playwright-core＋Chrome（channel chrome・headless。毎回 close）
- 見本の Workspace の ID（今のもの）: リポジトリ本体 `18d8566f17ba`、競合 demo-01 `9b26db35d8f1`、要対応 demo-02 `c991339da8ac`、入力待ち demo-03 `aa42b24b7f17`、作業中 demo-04 `4492005b5a88`、停止 demo-05 `7f5626714d89`
- 正とするもの: 設計 v3（`docs/design/design-spec.md`）、前回 `review-r8.md`、対応表 `review-r8-fixes.md`
- 比べた相手: Linear・Raycast・Cursor・Vercel ダッシュボード・GitHub（ライトとダーク。2026-12 時点）。奥の画面は VS Code（Source Control・Markdown Preview・Merge Editor）と GitHub Desktop（Summary／Description の Commit 欄）とも比べた
- 画像: `r9/`（218 枚）。素の画面は `{画面}-{light|dark}-{幅}.png`（16 画面＋Workspace 4 種 × 4）、操作は `i-*`、拡大は `z-*`
- 操作したもの: Agent を起動（Tab・↑↓・未導入を押す・モデルの箱を開いて Esc・タスクの Workspace から開く）、確認 6 種（Discard・Merge・変更なしで完了・メニューからの停止・Workspace の Merge × 2）を 4 通り、もう一度 Merge の押せる条件、保存していないタブを閉じる、塊の取り消し、Commit メッセージ（英語 92 字・日本語・複数行・下書き・空）、Stage 済みと未 Stage が混ざった状態、Markdown（ソース／プレビュー／並べる、3 回行き来）、競合の画面と「Workspace で直す」、Workspace へ移った直後（120〜1500ms）、`?` と C（6 画面 × 4 通り）、⌘K（空・検索・Esc）、Settings 5 区分、Stats（すべて・不具合修正・未知の種類・期間の箱）、Workspaces の一覧（J・行を押す）
- 確認ダイアログはすべて Esc で閉じた。Merge・Discard・Commit・取り消し・完了・停止・起動は実行していない。本物の LLM CLI は起動していない

## 総評: 75 点 / 100（前回 70 点から +5）

| 観点 | 配点 | 第1回 | 第2回 | 第3回 | 第4回 | 第5回 | 第6回 | 第7回 | 第8回 | 今回 | 差 | 理由（要点） |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 視覚の一貫性 | 15 | 7 | 9 | 9 | 10 | 11 | 12 | 11 | 11 | 12 | +1 | 保存していないタブの確認がほかの確認と同じ形になった（見出しは問い・danger の動詞・初めはキャンセル）。一方、区切りボタンは今も3種類（外観のチップ、Merge の方式の下線つきタブ、Markdown の枠つき3つ）。起動の未導入は黄色の札、Settings › Agents の未導入は灰色の点線の丸で、同じ状態が2つの見た目。起動の頭文字の色つき四角、素のチェックボックス、素の diff の「未 Stage の変更」欄は残る |
| 情報の優先順位 | 15 | 9 | 10 | 10 | 11 | 11 | 11 | 10 | 10 | 11 | +1 | Stats の推奨の表が1つになり、期間の初期値が「30日」になった。入力待ちの帯が消え、Terminal の文1つに。一方、要対応は今も見出しの札・上の1行・帯で3回同じことを言い、停止は帯2段＋出力4行のまま |
| 操作の分かりやすさと手数 | 15 | 6 | 9 | 10 | 11 | 11 | 11 | 11 | 12 | 13 | +1 | 起動ダイアログで未導入を選べず、↑↓ も飛ばす（N118 直った）。モデルの箱の Esc は箱だけ閉じ、書いた指示も残る（N117 直った）。競合を直す操作（main 側を使う・タスク側を使う）は今も無い。Workspaces の行は今も押しても開かず、J も効かない |
| 状態の見え方 | 15 | 6 | 8 | 10 | 10 | 11 | 11 | 9 | 9 | 10 | +1 | 「Workspace で直す」を押しても印が残る間は「競合」のまま、「もう一度 Merge」は押せない（N95 直った）。費用はタスクの一覧と画面で「≈$x（API 換算）」にそろった。一方、**Workspace の「main へ Merge」は競合中も押せ、確認に競合のことが無い**（N104 の残り）。Stats の「API 換算の合計 ≈$0.35」は一覧の各行の ≈ の合計と合わない（N100 の残り）。300ms で偽の空（「変更はありません」・Merge が押せる）が残る。検証が失敗のまま取り込んだタスクが緑の「完了」 |
| フィードバック | 10 | 5 | 6 | 6 | 7 | 7 | 7 | 6 | 7 | 7 | 0 | 「保存しました」のトーストは今も「main へ Merge」の上に重なる。Merge の押せない理由が「変更がないので Merge するものがありません」なのに、同じ欄に「変更 2」が出る（N134） |
| キーボード・フォーカス・a11y | 15 | 7 | 8 | 8 | 9 | 10 | 10 | 10 | 11 | 12 | +1 | メニューから開いた停止の確認を Esc で閉じると「…」へ戻る（N121 直った）。モデルの箱の Esc の後は combobox へ戻る。一方、**⌘K を Esc で閉じるとフォーカスが `<body>` へ落ちる**（N132）。Workspace の Merge の確認は今も初めのフォーカスが「早送り」 |
| 文言・仕上げ・幅 | 15 | 10 | 10 | 9 | 10 | 11 | 11 | 10 | 10 | 10 | 0 | 保存していないタブ・塊の取り消しの見出しが問いになった。1024 の Stats の補足が切れなくなった。一方、停止の確認の本文は前回と1字も変わらない（対応表は直したと書く・N130）。「Unstage」「早送り／マージコミット」「1 件のファイル」「featureの実績」「workbench.config.json に taskKinds」は残る。1024 の Workspace は変更の欄が 300px になった分、Editor が約 410px に縮んだ（N107 が悪化） |

テーマ別の印象（同じ物差しで）: **ダーク 74 点・ライト 75 点**（前回 ダーク 69・ライト 70）。上がった分はテーマに関係なく、奥のダイアログ（起動・保存していないタブ・停止のフォーカス）と競合の判定の直しによる。静止画の見た目は前回とほぼ同じ: ライトの Tasks・⌘K・Settings は Linear・GitHub のライトに近い（80〜85 点）。ダークの Diff は文字の地の2段・飽和した赤と緑・斜線が残る（65 点前後。`task-working-dark-1440`）。比べた相手との距離は、Linear・Raycast を 95、Vercel 92、GitHub 88、Cursor 85 として、Workspace の画面 68 点前後（前回 66）、Commit 欄は GitHub Desktop を 90 として 70 点前後（前回 64。幅と両方のまとまり）、Markdown のプレビューは VS Code を 85 として 74 点前後（前回と同じ）、起動ダイアログは Cursor を 85 として 76 点前後（前回 65）。

## CEO が直させた所（崩れていないか・ライトとダーク）

| 項目 | ダーク | ライト | 確かめたこと（画像） |
|---|---|---|---|
| Agent を起動のダイアログ（Kbd・未導入・見出し） | 直った | 直った | 440px、見出し「Agent を起動」、下に「キャンセル Esc」「起動 ⌘↵」。Aider・Ollama は文字が `--text-disabled` 相当・右に「未導入」・`disabled`・↑↓ で飛ばす。押しても選択は変わらない（`z-launch-main-*`・`i-launch-aider-light-1440`）。残り: 頭文字の色つき四角、「Settings で入れる」の導線、モデルの初期値（N127） |
| 1 行の Commit 欄 → 複数行 | 保たれている | 保たれている | textarea 275×78px → 本文で 118px。件名の数「92/72」「98/72」は欄の下の右（`z-commit-72-light`・`z-commit-ja-light`） |
| Markdown のプレビュー | 保たれている | 保たれている | 3 つの表示を 3 回行き来しても、コードの塊は 2 行のまま（4 通り）。外部画像は「外部画像（読み込まない）」 |
| Stats の図の名前の重なり | 保たれている | 保たれている | 名前どうしの重なりなし。「Claude Code · opus 4件」が点に接するのは前回と同じ（N128） |
| ダイアログの部品 | 一部 | 一部 | 6 種と保存していないタブ・塊の取り消しは 440px・右下に「キャンセル Esc」＋動詞・初めはキャンセル。Workspace の Merge だけ初めのフォーカスが「早送り」、区切りボタンの形が違う |
| 確認を閉じた後のフォーカス | 直った | 直った | ボタンから開いた 6 種は押したボタンへ、メニューから開いた停止は「…」（その他）へ戻る。⌘K は `<body>` へ落ちる（N132。確認ではないが同じ決まり 7.16） |

## 開発側の対応表と画面が食い違う所

| 対応表の記述 | 画面で確かめたこと | 画像 |
|---|---|---|
| 表全体（S2 の 18 行） | **N 番号と要約が r8 とずれている行が6つある**。r8 の N53 は「停止の出力・要対応の文の重なり」だが表は「⌘K の完了検索」、N113 は「1024 の Stats の切れ」だが表は「Markdown の相対画像と details」、N60 は「Stats の期間の初期値」だが表は「`?` に ⌘⇧V が無い」、N105 は「キー表」だが表は「Stats の補足が 1024 で切れる」、N80 は「Workspaces の行・J/K」だが表は「Stats の期間・推奨の表」、N116 は「`?` の列のずれ」だが表は「ライトの札のコントラスト」。このため、表で「直した」とされた N53・N80・N105・N116 の本来の指摘は手が付いていない。また、第5版S（T1〜T5）で直した N95・N100・N104・N117・N118 は表に無い | — |
| N130 c299768「停止の確認の本文が見出しをなぞる」 | 本文は「Agent を停止します。実行中の作業は中断され、Workspace は残ります。」で前回と同じ | `i-stop-light-1440` |
| N119 c299768「見出しにファイル名・保存せずに閉じる」 | 見出し「README.md を保存せずに閉じますか」、本文「README.md の変更は保存されていません。」、ボタン「キャンセル」「保存せずに閉じる」（danger）。形はそろった。設計 7.15 と VS Code の「保存して閉じる」は無い | `z-confirm-unsaved-*` |
| N120 c299768「この変更を取り消しますか」 | 見出しは直った。本文は「README.md のこの変更を、最後の Commit の状態に戻します。元に戻せません。」で、どの行かは書いていない | `i-commit-changed-light-1440` |
| N76・N46・N88 c299768「Workspace 読み込み中の骨組み」 | 120ms で木にも骨組み4本が出るようになった（前回は空）。ただし同じ 120ms で Terminal は「Terminal がありません。帯の ＋ で追加できます」、変更の見出しは「変更 0」。300ms では骨組みが消え「変更はありません」・Merge が押せる（偽の空が残る）。800ms でボタンの名前が「Merge」から「main へ Merge」に変わる | `i-ws-load-120ms-light-1440`・`i-ws-load-300ms-light-1440` |
| N103・N125 1a6584e「Stage 群分け・欄の体裁」 | 同じファイルが「Stage 済み 1」と「未 Stage 1」の両方に出る（直った）。変更の欄 299px・textarea 275px（前回 259・235）。「未 Stage の変更」欄（素の diff）と素のチェックボックスは残る | `i-commit-mixed-light-1440` |
| N122 1a6584e「下書きの本文に git の記号」 | `M` は消え「- README.md」になった。指示の写し「README の導入手順を更新。関連するテストも確認してください。」は残る | `z-commit-draft-light` |
| N106 13e47fb「作業中・承認待ちの帯」 | Terminal の帯に「停止」は今も無い（停止は「…」のメニューだけ） | `task-working-dark-1440` |
| N109 13e47fb「帯と完了導線」 | 入力待ちの帯が消えた。解消済みの帯2段は、今回は解消済みの状態を作れないため確かめていない | `task-waiting-light-1440` |
| 第5版S T2 e32ed8e「帯の左右表記を事実に合わせる」 | Diff の見出しは今も「競合 · 左 main 側 · 右 タスク側」。本文は1枚で6行すべて足した行の緑 | `task-conflict-light-1440` |
| 第5版S T2 e32ed8e「Merge 確認文を事実に合わせる」 | タスク画面の「もう一度 Merge」は押せない（title「競合を直すと押せます」）。**Workspace の「main へ Merge」は競合中も押せ、確認は「検証を実行せずに Merge しますか」で競合に触れない**。Commit は印が残ると「Commit できません」で止まる（コードで確認。実行はしていない） | `i-ws-merge-conflict-light-1440` |
| 第5版S T3 bf3d5fe「費用を 1 つの出し方に」 | 一覧・タスク画面は「≈$x」「（API 換算）」にそろい、左下の「今日 $5.01」も消えた。Stats は「API 換算の合計 ≈$0.35」で、表の API 換算列は5組のうち claude-max だけ値、ほかは「—」。一覧では同じ不具合修正の行だけで ≈$0.18・≈$0.42・≈$0.85… と並ぶので、合計が合わない | `home-light-1440`・`stats-light-1440` |

## 第8回の上位10件と N 番号の判定

判定（下の表の 43 行）: **直った 7行**／**一部 13行**／**残った 22行**／確かめられず 1行。

| # | 指摘 | 判定 | 今の状態・残っていること |
|---|---|---|---|
| N95 | 「Workspace で直す」で印が残ったまま解消済み | 直った | 押しても「競合」のまま、`conflictMarkers: true`、「もう一度 Merge」は押せない（`i-after-fix-task-light-1440`） |
| N96 | 競合の Diff は1枚なのに帯が左右・緑、解決の操作が無い | 残った | 上の表。Workspace で開いても印に赤い波線だけ、「main 側を使う」等は無い（`i-conflict-fix-in-ws-light-1440`） |
| N104 | 競合が残る Merge の確認 | 一部 | タスク画面は直った。Workspace の Merge は押せ、確認に競合が無く、初めのフォーカスは「早送り」 |
| N100 | 費用が画面で食い違う | 一部 | 一覧・タスク画面・左下はそろった。Stats の合計と API 換算列が一覧と合わない |
| N101 | 起動: モデル・↑↓・起動先 | 一部 | 頭文字の四角・モデルの初期値（N127）が残る |
| N117 | 起動のモデルの箱で Esc が全部閉じる | 直った | 1 回目で箱だけ閉じ、指示の文は残り、フォーカスは combobox。2 回目でダイアログが閉じ「Agent を起動」へ戻る |
| N118 | 未導入を選べて起動が押せる | 直った | 上の表。ただし直しは見本の検出（`LINEUP_DEMO_AGENTS`）を揃えたもので、実データで `agent-kinds` と `agents/status` が食い違う場合は確かめていない |
| N119 | 保存していないタブの確認の形 | 一部 | 形はそろった。「保存して閉じる」が無い |
| N120 | 塊の取り消しの文 | 一部 | 見出しは直った。行の範囲が無い |
| N121 | メニューからの確認の Esc で `<body>` | 直った | 「その他」へ戻る（4 通り） |
| N130 | 停止の確認の本文が見出しをなぞる | 残った | 前回と同じ文 |
| N125 | 同じファイルの Stage 済みと未 Stage | 直った | 両方のまとまりに出る |
| N103 | Commit 欄が狭い・件名と本文・素の diff | 一部 | 幅は 275px に。件名の太さ・「未 Stage の変更」欄・素のチェックボックスは残る |
| N122 | 下書きの記号と指示の写し | 一部 | 記号は消えた。指示の写しが残る |
| N76・N46・N88 | Workspace へ移った直後の偽の空 | 一部 | 上の表 |
| N131 | 骨組みが欄の端まで伸びる | 残った | 変更の欄の骨組みは左右の余白なしで端まで（`i-ws-load-120ms-light-1440`） |
| N106 | 作業中に停止が押せない | 一部 | メニューは押せ、Esc 後も戻る。Terminal の帯に無い |
| N109 | 解消済みで帯が2段 | 確かめられず | 解消済みの状態を作れない（作るには Merge が要る） |
| N53・N82 | 停止の出力・文の重なり | 残った | 停止は帯2段・出力4行（`task-stopped-dark-1440`）。要対応は見出しの札・上の1行・帯の3回（`task-attention-light-1440`） |
| N107 | 1024 の Workspace で Editor が狭い | 残った（悪化） | 木 240＋変更 300 で Editor 約 410px。並べるの各面は約 205px（`i-md-split-dark-1024`・`i-commit-staged-light-1024`） |
| N108 | Markdown の細部 | 残った | `pre` は `monospace` 14px、中の `code` は SF Mono 11.9px、`align` の無い `th` は中央、タスクの印は素のチェックボックス |
| N110 | 英語と訳語が混ざる | 一部 | 「1 file」は「1 件のファイル」に。「Unstage」「早送り／マージコミット」「claude · 定額」の行は残る |
| N111 | 浮く入力欄の見出しの印 | 残った | 「New task ⎇ demo-repo」（`i-c-home-light-1440`） |
| N112 | トーストが「main へ Merge」に重なる | 残った | `i-commit-saved-toast-light-1440` |
| N113 | 1024 の Stats の切れ・図の左の空き | 一部 | 補足は折り返して切れない（`stats-dark-1024`）。図の左に約 300px の空きが残る（1440 で軸の左 270〜560px） |
| N114 | Workspace の空の文が場所を指すだけ | 残った | 「Agent の起動は下の帯、最近の変更は右の欄から」 |
| N115 | 未知の種類の Stats で ID | 残った | 「過去 30 日のfeatureの実績はありません」（`i-stats-feat-full-light-1440`） |
| N116 | `?` の説明の列が2段でずれる | 残った | 「この画面」の説明は 584px、「どこでも」は 574px から（`i-keyhelp-ws-dark-1440`） |
| N126 | Settings › タスクに鍵名、検証の行が無い | 残った | `settings-tasks-light-1440` |
| N127 | 起動のモデルの初期値 | 残った | 「CLI の既定モデル」 |
| N128 | Stats の図の細部 | 残った | `z-stats-chart-bug-light` |
| N129 | 「A 新規」なのに削除の行 | 残った | settings.ts「A 新規 +23 −5」、Diff の左に中身（`task-attention-light-1440`） |
| N60 | Stats の期間の初期値 | 直った | 「30日」。選べるのは 7日・30日・90日・すべて |
| Stats の推奨の表が2つ | 〃 | 直った | 「種類ごとの推奨」1つに |
| N105・N81 | キー表 | 一部 | ⌘⇧V が `?` と Settings › キーに入った。Settings › キーは今も行 60px の1枚の表で `?` と形が違う。G T／G S／G W・⌘↵・F2・⌘\ はどちらにも無い |
| N47・N48 | ホームの C で浮く入力欄・Base branch の書き方 | 残った | ホームでも浮く。「Base branch main」と「main」 |
| N57・N59 | Agents の並び・Settings の説明 | 残った | Claude Code・Gemini CLI・Aider（開く）・Codex CLI・Ollama（開く）（`settings-agents-dark-1440`） |
| N64 | 「…」のメニュー | 一部 | 区切り 0・キーの表示 0 のまま（`i-stop-menu-light-1440`） |
| N80 | Workspaces の行を押しても開かない・J/K | 残った | 名前の文字以外を押しても移らない。J でフォーカスも選択も変わらない |
| N83・L3・L4・L10 | Diff の `+`・`−` が行番号に付く、ダークの Diff の地・斜線 | 残った | `task-working-dark-1440` |
| N84 | 検証失敗のまま取り込んで緑の「完了」 | 残った | `task-done-failed-dark-1440` |
| N92 | Terminal の先頭に反転した記号 | 残った | 全 Workspace の Terminal 1 の1行目（`ws-task-light-1440`） |
| L8・N85 | 区切りボタンが3つの形 | 残った | 外観・Merge の方式・Markdown |

（N62「CSS に2つの配色」は今回も見ていない）

## 新しい指摘

番号は前回から続けて N132〜。重さ: **S1** 使えない・誤解させる／**S2** プロの水準を明らかに下回る／**S3** 目に付く仕上げの粗さ／**S4** 細部。

### S1

**N133. Workspace の「main へ Merge」が競合中も押せ、確認に競合のことが無い**（N104 の残りを独立させた）
- 再現: `/workspaces/9b26db35d8f1`（demo-01・競合）。右下の「main へ Merge」は `disabled` でなく、押すと「検証を実行せずに Merge しますか ／ … 2 ファイルの変更が main に入ります。」。初めのフォーカスは「早送り」（`i-ws-merge-conflict-light-1440`）
- 何が悪いか: タスク画面では同じ操作（もう一度 Merge）が「競合を直すと押せます」で止まるのに、Workspace では止まらない。ファイルには `<<<<<<<` が残っている。VS Code は競合が残る間 Commit も Merge の続きもできない
- 直し方: Merge の押せる条件を1つの関数（タスク画面の `conflictResolved` と同じ）にし、Workspace のボタンにも使う。押せないときは下の1行に「競合が残っています。src/router.ts・src/app.ts の印を消して Commit すると押せます」。確認ダイアログの初めのフォーカスはキャンセル（7.15）。e2e に「競合の Workspace で Merge が押せない」を足す
- 優先度: 最優先

### S2

**N132. ⌘K を Esc で閉じると、フォーカスが `<body>` へ落ちる**
- 再現: `/tasks/demo-02` で ⌘K → 「ログイン」と打つ → Esc → `document.activeElement` が `<body>`
- 何が悪いか: 7.16「閉じたら開く前の要素へ戻す」。キーで使う人は ⌘K の後に J/K や ⌘J をすぐ押すが、どこにもフォーカスが無い。Linear・Raycast は開く前の場所へ戻る
- 直し方: ⌘K も `Modal` の戻り先の仕組み（`lastTrigger`）に乗せ、キーで開いたときは開く前の `activeElement` を覚える。e2e に「⌘K → Esc で元の要素」
- 優先度: 高

**N135. 競合のファイルが「Base との差」の中に出て、「変更 0」になる**
- 再現: `ws-conflict-light-1440`。右の欄は「変更 0」「Base との差 2 · app.ts U 競合 · router.ts U 競合」
- 何が悪いか: いま直すべきファイルが「直さなくてよい差」の群に入り、見出しは 0。VS Code の Source Control は「Merge Changes」を一番上の群に出す
- 直し方: 競合のファイルは一番上に「競合 2」の群で出し、行を押すと Editor でそのファイルを開く。見出しの数にも数える
- 優先度: 高

**N136. 1024 の Workspace で Editor が約 410px に縮んだ**（N107 の悪化）
- 再現: `i-commit-staged-light-1024`・`i-md-split-dark-1024`。木 240＋変更 300 で、Editor は 410px。Editor の下半分は「Stage 済みの変更」の素の diff が占め、コードは 4 行しか見えない
- 直し方: 1200px 未満では木を閉じた状態で始める（`⌘B` で開閉）か、変更の欄を 260px に戻して境目をドラッグできるようにする。素の diff の欄は Editor の Diff タブへ移す（N103）
- 優先度: 高

### S3

**N134. Merge の押せない理由が、変更があるのに「変更がないので Merge するものがありません」** — `i-commit-mixed-light-1440`。同じ欄の上に「変更 2」「Stage 済み 1」が出ている。Commit がまだ無いことを言うなら「Commit した変更がまだありません。Commit すると Merge できます」
**N137. 停止のタスクで「変更ファイルを選ぶと Diff を表示します」** — `task-stopped-dark-1440`。変更は 0 ファイルで、選ぶものが無い。見出しも「変更ファイルなし」と並ぶ。7.11 のとおり 0 件では「変更はありません」の1文だけにする
**N138. 同じ「未導入」が2つの見た目** — 起動ダイアログは黄色（warn）の札、Settings › Agents は灰色の点線の丸。未導入は失敗ではないので、灰色の札に揃える（7.6 の対応表に「未導入」を足す）
**N139. 1024 のホームで Agent の名前が消え、モデルだけになる** — `home-dark-1024`。「sonnet」「gpt-5」だけで、どの Agent か分からない。3.2「Agent の名前は省略しない」。列を狭めるならモデルを省き Agent を残す
**N140. 対応表の N 番号が r8 とずれている** — 上の表のとおり6行。表の検査（`tests/review-fixes-doc.test.ts`）は番号の網羅を数えるだけで、要約が r8 と同じかは見ていない。要約を r8 の見出しから写す形にすると、ずれが検査で落ちる

### S4

**N141. 起動のモデルの一覧に、選んでいる行の印が無い** — `i-launch-model-open-light-1440`。左の青い縦線は「いま↑↓で指している行」で、選んでいる値の ✓ が無い。New task の Agent · モデルの一覧（✓ あり・7.5）と揃える
**N142. 「Workspace を開く」の「Workspace」だけ等幅** — タスク画面の情報欄。リンクの前半が `font-family: mono`、後半が本文の書体で、1 つのリンクに2つの書体。等幅はブランチ名とパスだけにする
**N143. Terminal の「Agent  は動いていません」の空き** — 等幅で和文と英字の間が全角ほど空く。この1文は Terminal の出力ではないので本文の書体の空の文（7.11）にする

## 画面ごとの「道具として足りるか」（VS Code・GitHub Desktop と比べて）

| 画面 | 足りる所 | 足りない所 | 判定 |
|---|---|---|---|
| Workspace（ファイル・Editor・Terminal） | 木・タブ・⌘P・⌘⇧F・分割・Terminal の追加・保存していないタブの確認・木の骨組み | 300ms の偽の空（N76）。1024 で Editor 410px（N136）。競合の解決の操作が無い（N96）・競合のファイルの群（N135）。塊の操作が下の素の diff の欄 | VS Code の半分ほど。読むには足りるが、直す道具としては足りない |
| Commit メッセージ欄 | 複数行・下書き・表示幅での数・押せない理由・⌘↵・Stage の両方のまとまり・275px | 件名と本文の区別、素のチェックボックス、下書きの指示の写し、Amend・Commit して Push が無い、Merge の理由の文（N134） | GitHub Desktop の Summary／Description に近づいた |
| Markdown のプレビュー | 3 つの表示・無害化・コードの改行・詰めた一覧・外部画像の印・相対画像 | `pre` の書体、表の見出しの揃え、タスクの印（N108） | VS Code の Preview に近い。日常の確認には足りる |
| 競合の画面と Diff | 判定が事実どおり・タスク画面の「もう一度 Merge」が止まる・Commit が止まる | Workspace の Merge が止まらない（N133）、帯の左右（N96）、解決の操作が無い | VS Code の Merge Editor・GitHub の競合の画面に届かない。最優先は N133 |
| Merge・Discard・取り消し・停止・完了・タブの確認 | 問いの見出し・初めはキャンセル・Esc で元へ戻る（7 種・メニューも） | Workspace の Merge の初めのフォーカス、停止の本文（N130）、取り消しの行の範囲、保存して閉じる | GitHub Desktop と同じ水準まであと少し |
| Agent を起動 | 起動先の1行・未導入は選べない・↑↓ で飛ばす・箱の Esc・Tab の順 | 頭文字の四角、モデルの初期値（N127）、✓ が無い（N141）、タスクの Workspace にも出る（9.9） | Cursor の Agent の起動に近づいた |
| `?` のキー表 | 6 画面で中身が画面に合う・⌘⇧V | 抜けたキー（G T 等・⌘↵・F2・⌘\）、Settings › キーと形が違う、列のずれ（N116） | 読むだけの表としては足りる |
| ⌘K | 操作とタスクの2群・完了のタスクも探せる・「〜で開始」 | Esc でフォーカスが落ちる（N132）、下にキーの案内が無い | Linear の ⌘K の作法に近い |
| 浮く入力欄（C） | Base branch が切れない、⌘⇧↵・Esc の案内 | ホームでも浮く（N47）、見出しの印（N111） | 足りる |
| Settings | 区分・トグル・stepper・導入手順のコピーと実行 | 説明が実装の言葉（N59・N126）、Agents の並び（N57）、検証コマンドの行が無い | 検証の設定が画面でできない |
| Stats | 推奨の表が1つ・期間の初期値・1024 で切れない | API 換算の合計が一覧と合わない（N100）、図の左の空き、未知の種類の ID（N115） | 判断には使えるが、費用の数字はまだ信用できない |

## 直す順番（上位10件）

1. **N133・N96・N135 競合を Workspace でも事実どおりに**（Merge の押せる条件をタスク画面と1つの関数にして Workspace の「main へ Merge」も止め、下の1行に残っているファイル名。競合のファイルを右の欄の一番上に「競合 N」の群で出す。Diff の見出しから「左 main 側 · 右 タスク側」を消し、Editor で印のある塊に「main 側を使う／タスク側を使う／両方」の小さなボタン（Monaco の CodeLens か装飾の上の行）。e2e: 「競合の Workspace で Merge が disabled」「競合の群に 2 件」）— `r9/i-ws-merge-conflict-light-1440.png`・`r9/ws-conflict-light-1440.png`・`r9/i-conflict-fix-in-ws-light-1440.png`
2. **N100 費用の残り**（Stats の「API 換算の合計」と表の API 換算列を、一覧の各行の ≈ と同じ関数・同じ元データで出す。5 組すべてに値を出し、無いときだけ「—」。e2e: 見本データで「一覧の ≈ の合計＝Stats の合計」を数える）— `r9/stats-light-1440.png`・`r9/home-light-1440.png`
3. **N76・N46・N88・N131 Workspace の読み込み中の残り**（「変更はありません」「Terminal がありません」は最初の一覧が届いて、しかも Base との差を取り終えるまで出さない。Merge は条件が揃うまで `disabled`、名前は最初から「main へ Merge」。骨組みは本物の行と同じ左右 12px の内側に。e2e: 300ms・800ms でも偽の空が 0）— `r9/i-ws-load-120ms-light-1440.png`・`r9/i-ws-load-300ms-light-1440.png`
4. **N132・N130・N119・N120 確認とフォーカスの残り**（⌘K の Esc で開く前の要素へ戻す、停止の本文を「実行中の作業は中断します。Workspace と変更は残ります。」に、保存していないタブに「保存して閉じる」（primary）を足して3つに、取り消しの本文に「2〜3 行目」、Workspace の Merge の初めのフォーカスをキャンセルに）— `r9/i-cmdk-query-light-1440.png`・`r9/i-stop-light-1440.png`・`r9/z-confirm-unsaved-light.png`
5. **N136・N107・N103 1024 の Workspace と素の diff の欄**（1200px 未満は木を閉じて始める、変更の欄の境目をドラッグ、「未 Stage の変更」「Stage 済みの変更」の素の diff の欄をやめて Editor の Diff タブの塊に Stage・取り消しを置く、素のチェックボックスを部品のチェックに）— `r9/i-commit-staged-light-1024.png`・`r9/i-md-split-dark-1024.png`・`r9/i-commit-mixed-light-1440.png`
6. **N53・N82・N137・N84 タスク画面の帯と空の文**（要対応の文を帯の1回に、停止の帯を1本・出力は1行＋「Terminal で全部見る」、0 ファイルの「選ぶと Diff を表示します」を「変更はありません」に、検証が失敗のまま取り込んだ完了は灰色の印と「検証が失敗のまま取り込みました」）— `r9/task-attention-light-1440.png`・`r9/task-stopped-dark-1440.png`・`r9/task-done-failed-dark-1440.png`
7. **N134・N112・N122 Commit・Merge の文とトースト**（Merge の理由を「Commit した変更がまだありません」に、トーストを右の欄の Merge から外す（Editor の右下か、右の欄の上へ）、下書きから指示の写しを消し「変えたファイル: README.md」だけに）— `r9/i-commit-mixed-light-1440.png`・`r9/i-commit-saved-toast-light-1440.png`・`r9/z-commit-draft-light.png`
8. **N80・N105・N116 キーと一覧**（Workspaces の行全体を押して開く・J/K で行を移る、Settings › キーを `?` と同じ表の部品に、G T／G S／G W・⌘↵・F2・⌘\ を足す、2 つの段の説明の列を同じ x に）— `r9/z-workspaces-rows-light.png`・`r9/settings-keys-light-1440.png`・`r9/i-keyhelp-ws-dark-1440.png`
9. **L8・N85・N138・N101・N141 部品の統一**（区切りボタンを1つの形にして外観・Merge の方式・Markdown に使う、「未導入」を灰色の札で全画面同じに、起動の頭文字の四角をほかの画面と同じ bot の印に、選択の箱の ✓）— `r9/i-ws-merge-waiting-light-1440.png`・`r9/z-launch-main-light.png`・`r9/settings-agents-dark-1440.png`
10. **N110・N115・N126・N139・N140 言葉と幅**（「Stage を外す」「Fast-forward／Merge commit」か両方の訳を決めて1つに、未知の種類は表示名か「この種類」、Settings › タスクから鍵名を消し検証コマンドの行を足す、1024 では Agent の名前を残しモデルを省く、対応表の要約を r8 の見出しから写す）— `r9/i-stats-feat-full-light-1440.png`・`r9/settings-tasks-light-1440.png`・`r9/home-dark-1024.png`

## 数えたもの・測った値

- 横スクロール: 1024・1440 × ライト・ダークの 16 画面と Workspace 4 種（80 枚）で 0
- `data-theme` が OS の設定どおり: 80 枚すべて一致
- console error・pageerror: 80 枚の撮影で 0
- 確認ダイアログ: 出せたのは 6 種（Discard・Merge・変更なしで完了・停止・Workspace の Merge × 2）＋保存していないタブ＋塊の取り消し。初めのフォーカスはキャンセル 6／「早送り」2（Workspace の Merge）。Esc の後、押したボタン（メニューは「その他」）へ戻る 8／8。幅はすべて 440px
- もう一度 Merge: `disabled`、title「競合を直すと押せます」（直す前）／「競合マーカー（<<<<<<< ======= >>>>>>>）がファイルに残っています。消して Commit してください」（Workspace で直すを押した後）
- Agent を起動: Tab の順は 最初の指示 → キャンセル → 起動 → Agent（選んだ1行だけ）→ モデル → 最初の指示。↓ で Gemini CLI → Codex CLI → Claude Code（未導入を飛ばす）。Aider・Ollama は `disabled`。モデルの箱の Esc の後もダイアログは開いたまま、指示の文は残る
- Commit 欄: 変更の欄 299px、textarea 275×78px（1024 でも 275px）→ 本文で 118px、13px/20px。英語 92 字で「92/72」、日本語 49 字で「98/72」。空のとき Commit は `disabled`、補足「メッセージを書くと Commit できます」。書くと「Stage 済みの 1 件のファイルを Commit します」
- Markdown のプレビュー: コードの塊の行数は 4 通り × 3 回で 2 行のまま。詰めた一覧の行 22px。本文 14px/22.4px、`pre` は `monospace` 14px、中の `code` は SF Mono 11.9px
- Workspace へ移った直後（demo-03）: 120ms 骨組み 9・`aria-busy` 2・Merge `disabled`、「Terminal がありません」あり。300ms 骨組み 0・「変更はありません」・Merge `enabled`。800ms 「main へ Merge」
- `?` の表: 6 画面すべて中身が画面に合う。Workspace に ⌘⇧V が入った
- ⌘K: 空のとき 操作 7・タスク 5。「ログイン」で 操作「「ログイン」で開始」・タスク「ログイン画面の不具合を直す（完了）」。Esc の後 `<body>`
- Stats: 期間の初期値 30日。表は「種類ごとの推奨」と「すべての組み合わせ」の 2 つ（前回 3）。API 換算列は 5 組のうち 1 組だけ値
- Workspaces の一覧: 行 6。J でフォーカス・選択とも変わらず、行の3列目を押しても `/workspaces` のまま

対比: 配色の変更が無いため、前回の表から値の変わった組み合わせは無い。

## 撮った画像（`r9/`）

- 素の画面（`-light-`・`-dark-` × `1024`・`1440`）: `home`・`task-attention`（demo-02）・`task-waiting`（demo-03）・`task-working`（demo-04）・`task-stopped`（demo-05）・`task-conflict`（demo-01）・`task-done`（demo-06）・`task-done-failed`（demo-08）・`task-discarded`（demo-10）・`stats`・`workspaces`・`settings-{general,agents,tasks,config,keys}`・`ws-{task,main,conflict,stopped}`
- 確認（4 通り）: `i-discard-*`・`i-merge-*`・`i-complete-nochange-*`・`i-stop-menu-*`（メニュー）・`i-stop-*`（停止の確認）・`i-ws-merge-conflict-*`・`i-ws-merge-waiting-*`、`i-confirm-unsaved-{light,dark}-1440`・拡大 `z-confirm-unsaved-{light,dark}`
- Agent を起動: `i-launch-main-*`（4 通り）、`i-launch-aider-light-1440`・`i-launch-model-open-light-1440`・`i-launch-task-light-1440`、拡大 `z-launch-main-{light,dark}`
- Commit 欄: `i-commit-{changed,staged,72,multi,draft,mixed,saved-toast}-light-1440`・`i-commit-staged-light-1024`、拡大 `z-commit-{72,ja,multi,draft}-light`
- Markdown: `i-md-source-{light,dark}-1440`・`i-md-{preview,split}-*`（4 通り）、拡大 `z-md-preview-light`
- `?`・C（6 画面 × 4 通り）: `i-keyhelp-{home,task,ws,stats,settings,workspaces}-*`・`i-c-{…}-*`
- ⌘K: `i-cmdk-{light,dark}-1440`・`i-cmdk-query-{light,dark}-1440`
- 競合を直す流れ: `z-conflict-band-light`・`i-conflict-fix-in-ws-light-1440`・`i-after-fix-{task,home}-light-1440`・`i-after-fix-task-dark-1440`・`i-conflict-ws-dark-1440`
- Workspace へ移った直後: `i-ws-load-{120,300,800,1500}ms-light-1440`
- Stats: `i-stats-{all,bug,feat}-full-light-1440`・`i-stats-period-light-1440`、拡大 `z-stats-chart-{all,bug,feat}-{light,dark}`
- Workspaces の行: `z-workspaces-rows-light`

確かめられなかったもの: 解消済みの状態の帯（N109。作るには Merge が要る）、塊を取り消した後の Base との差の取り直し（取り消しを実行しない決まり）、空の Workspace の削除の確認（見本に該当なし）、実データでの未導入の判定（N118 の直しは見本の検出だけ）、初回（使える Agent が0）・承認待ちの画面、実データの xterm での ⌘J、WebKit、Electron の実機、ハイコントラスト（`prefers-contrast: more`）。
