# Lineup 画面レビュー 第12回（デザイン部・2026-12-23）

**見本データへの影響（先に読む）**: 共有の見本サーバ（4330）のデータは、始める前と同じ状態のまま。

| 何をしたか | 変わったこと | 今の状態 |
|---|---|---|
| 4330 の demo-01（競合・merge の途中）の Workspace で app.ts を開き、「main 側を使う」を押した | Editor の中身だけが変わった（保存していない） | ⌘S を押さずにブラウザを閉じた。始める前に取った `/api/workspaces`（6 件の changedCount・ahead・sha）と `/api/tasks`（59 件の status）と同じ。`/api/tasks/demo-01` は conflictMarkers true・merging true・2 ファイルとも印 1 のまま |
| 4330 の確認5種を4通りで開いた | 確認ダイアログが出ただけ | すべて Esc で閉じた。実行はしていない |
| 自分のサーバ（4361・見本データ）で、app.ts を「タスク側を使う」、router.ts を「両方」で直して ⌘S、右の欄の「Stage」を押した（router.ts だけが Stage された）、Commit 欄に「Merge main into demo-01」と書いた。demo-05 の README.md に「 2」を足して ⌘S・Stage・下書き | 4361 の一時の見本リポジトリだけが変わった | Commit・Merge は押していない。4361 は自分で起動したプロセスだけを止めた。4330 には影響しない。画像 `i-iso-*`・`z-iso-*` はこのサーバのもの |

- 対象: main の `68073d5`（第5版V2 の V3〜V8。対応表 `review-r11-fixes.md` を含む）。ソース・テスト・設定は変えていない。git の操作もしていない
- 見た画面: 見本データの開発サーバ（ポート 4330。起動 12/23 15:50 は最後のコミット 15:39 より後）。止めていない・起動し直していない。保存が要る確認だけ自分のサーバ（4361）で行い、終わってからそのプロセスだけを止めた
- 幅と外観: 1024×700 と 1440×900（`[` の確認だけ 1280×800 も）、`colorScheme` で light / dark。細部は deviceScaleFactor 2 で切り抜き。playwright-core＋Chrome（channel chrome・headless。毎回 close）
- 見本の Workspace の ID（4330・今のもの）: リポジトリ本体 `8485348a09c1`、競合 demo-01 `add0cb171e26`、要対応 demo-02 `fa52f583e8f8`、入力待ち demo-03 `0886c69f2206`、作業中 demo-04 `6e2822c94127`、停止 demo-05 `ef1f17be54fa`
- 正とするもの: 設計 v3（`docs/design/design-spec.md`）、前回 `review-r11.md`、対応表 `review-r11-fixes.md`
- 比べた相手: Linear・Raycast・Cursor・Vercel ダッシュボード・GitHub（ライトとダーク。2026-12 時点）。奥の画面は VS Code（Source Control・Markdown Preview・Merge Editor と、ファイルの中の競合の CodeLens「Accept Current Change | Accept Incoming Change | Accept Both Changes」）と GitHub Desktop（Summary／Description の Commit 欄、「All conflicts resolved」）
- 物差し: 第11回と同じ7観点・同じ配点。点は第11回の画像と並べて付けた
- 画像: `r12/`（150 枚）。素の画面は `{画面}-{light|dark}-{幅}.png`（16 画面＋Workspace 6 種 × 4 通り）、操作は `i-*`、拡大は `z-*`、自分のサーバのものは `i-iso-*`・`z-iso-*`
- 確認ダイアログはすべて Esc で閉じた。Merge・Discard・Commit・取り消し・完了・停止・起動は実行していない。本物の LLM CLI は起動していない

## 総評: 84 点 / 100（前回 82 点から +2）

目標の 85 点に 1 点届かない。上がったのは「競合の塊の3つのボタンが横一列・枠あり」「見本の印の向き（`<<<<<<< HEAD`＝タスク側、`>>>>>>> main`＝base 側）」「直して保存すると右の欄が『解決済み』と Stage のボタン、次の一歩の文」「Merge の押せない理由から記号が消えた」「停止の帯が1本・右に完了にする」「Stats の図の幅・縦軸の題・$0.92」「対応表で直ったとされた残り（N115・N142・N143）」「1024 の重ねた左の欄に幕・Esc で閉じる」「同時実行の数が1つの名前」。止めたのは、**1200px 以上で `[` を押すと画面全体が 240px の列に潰れる**（N166・S1。今回の幕の追加で入った後退）と、**解決済みのファイルの「Stage」を押しても画面が何も変わらず、もう1つのファイルが未解決のまま「Merge を確定する」が押せる**（N167）、**右の欄の案内と Editor でタスク側・main 側の色が逆**（N168）。競合を最後まで進める道はつながったが、最後の2歩（Stage と確定）で状態の見え方が崩れる。

| 観点 | 配点 | 第1回 | 第2回 | 第3回 | 第4回 | 第5回 | 第6回 | 第7回 | 第8回 | 第9回 | 第10回 | 第11回 | 今回 | 差 | 理由（要点） |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 視覚の一貫性 | 15 | 7 | 9 | 9 | 10 | 11 | 12 | 11 | 11 | 12 | 12 | 12 | 12 | 0 | 競合のボタンは部品の `btn sm`（枠・地あり・24px）で横一列（N153 直った）。起動の「未導入」は灰色の札に、Agent の行に ✓。一方、右の欄の案内はタスク側が青・main 側が緑、Editor はタスク側が緑・main 側が青で逆（N168）。Settings › Agents の「未導入」は今も点線の丸、起動の頭文字の四角も残る |
| 情報の優先順位 | 15 | 9 | 10 | 10 | 11 | 11 | 11 | 10 | 10 | 11 | 11 | 12 | 13 | +1 | 停止は帯1本で2行目は最後の出力「npm ERR! code ENOTFOUND」（N53・N163 直った）。Stats の図は箱の幅いっぱい・縦軸の題は上に横書き（N159・N113 直った）。一方、競合のファイルが右の欄に2回並び、上は「解決済み」・下は「U 競合」と食い違う（N169）。要対応は見出しの下の1行と帯で今も2回（N82） |
| 操作の分かりやすさと手数 | 15 | 6 | 9 | 10 | 11 | 11 | 11 | 11 | 12 | 13 | 13 | 13 | 13 | 0 | 塊の上の3つで直せて、押した名前どおりの側が残る（N154 直った）。保存すると「2 ファイルとも直しました。Stage して Commit すると Merge できます」（N155 の文は直った）。一方、Stage を押しても何も変わらない（N167）、1440 で `[` を押すと画面が潰れる（N166） |
| 状態の見え方 | 15 | 6 | 8 | 10 | 10 | 11 | 11 | 9 | 9 | 10 | 11 | 12 | 12 | 0 | 印が0のファイルに緑の「解決済み」、Commit のボタンが「Merge を確定する」、Merge の下は「Merge を確定する（Commit）と押せます」。一方、Stage した後も行は「解決済み Stage」・下の群は「U 競合」のまま、app.ts が未解決（git の AA）なのに「Merge を確定する」が primary で押せる（N167）。タスク画面は merge の途中でも「Merge できませんでした」「もう一度 Merge」（N171） |
| フィードバック | 10 | 5 | 6 | 6 | 7 | 7 | 7 | 6 | 7 | 7 | 7 | 8 | 8 | 0 | 直して保存した直後に札と次の一歩が変わる（N155 の大半が直った）。一方、Stage の押下に合図が無い（N167）、変更の無い保存にも「保存しました」（N177）、下書きに「変えたファイル: - README.md」が戻った（N174） |
| キーボード・フォーカス・a11y | 15 | 7 | 8 | 8 | 9 | 10 | 10 | 10 | 11 | 12 | 13 | 13 | 13 | 0 | 1024 の重ねた左の欄は幕・Esc・幕を押すで閉じる（N158 直った）。読み上げ名「src/router.ts を Stage」（N165 直った）。⌘K に「競合: main 側を使う／タスク側を使う／両方を使う」。一方、カーソルが Editor の中だと ⌘K が Monaco に取られて開かない、Tab でボタンに届かない、印の行の赤い波線 3 本（N170）。`[` の後退（N166） |
| 文言・仕上げ・幅 | 15 | 10 | 10 | 9 | 10 | 11 | 11 | 10 | 10 | 10 | 11 | 12 | 13 | +1 | 「過去 30 日のこの種類の実績はありません」（N115）、「Workspace を開く」は本文の書体（N142）、「Agent は動いていません」は本文の書体（N143）、$0.92（N160）、「同時実行 4 / 6」に1つ（N161）、理由の文から記号が消えた（N157）。一方、1024 の木は今も 160px で「workbench....」（N164）、Settings › Agents は 1440 でも「claude-ma…」（N162 の残り） |

テーマ別の印象（同じ物差しで）: **ダーク 83 点・ライト 84 点**（前回 ダーク 81・ライト 82）。静止画の見た目: ライトの Tasks・⌘K・Settings・キー表・Stats は Linear・GitHub のライトに近い（84〜87 点）。ダークの Diff は地の彩度が下がったが、行の地と語の地の2段・斜線・行番号の `+`・`−` は残る（68 点前後。`task-done-failed-dark-1440`）。比べた相手との距離は、Linear・Raycast を 95、Vercel 92、GitHub 88、Cursor 85 として、Workspace の画面 76 点前後（前回 74）、Commit 欄は GitHub Desktop を 90 として 77 点前後（前回 76）、Markdown のプレビューは VS Code を 85 として 74 点前後（同じ）、起動ダイアログは Cursor を 85 として 79 点前後（✓・灰色の札）、競合の画面は VS Code の Merge Editor・CodeLens を 90 として 72 点前後（前回 62。塊の上の見た目・向き・直した後の文は届いた。Stage と確定・色の逆・2回の一覧で損をしている）。

## CEO が直させた所（崩れていないか・ライトとダーク）

| 項目 | ダーク | ライト | 確かめたこと（画像） |
|---|---|---|---|
| Agent を起動のダイアログ（Kbd・未導入・見出し） | 保たれている | 保たれている | 440px、「キャンセル Esc」「起動 ⌘↵」。Aider・Ollama は灰色の札「未導入」で選べない。選んだ Agent の行に ✓。Esc で「Agent を起動」へ戻る（`z-launch-main-*`・`z-launch-model-open-*`）。残り: 頭文字の四角、モデルの初期値「CLI の既定モデル」（一覧の最後）、モデルの一覧の選んだ行に ✓ が無い |
| 1 行の Commit 欄 → 複数行 | 保たれている | 保たれている | 開いた直後から案内文2行が見える。1024 は textarea 193×96（`i-iso-commit-staged-light-1024`） |
| Markdown のプレビュー | 保たれている | 保たれている | CSS に変更なし（N108 は残る） |
| Stats の図の名前の重なり | 保たれている | 保たれている | 名前どうしの重なりなし。縦軸の題は上に横書きで欠けない（`stats-light-1440`） |
| ダイアログの部品 | 保たれている | 保たれている | 確認5種を4通り（20 回）すべて 440px・初めはキャンセル・Esc で押したボタンへ戻る。保存していないタブは「キャンセル Esc／保存せずに閉じる／保存して閉じる」（`i-iso-confirm-unsaved-light-1440`） |
| 奥の入力欄・部品（CEO 12/19） | 一部 | 一部 | 競合の塊のボタンは枠ありの部品になった（`z-ws-conflict-editor-*`）。一方、右の欄の案内の塊（`pre.conflict-side`）は色が Editor と逆で、どちらの側かの字の札が無い（title だけ）。Editor の下の素の diff の欄（N103）も残る |

## 開発側の対応表と画面が食い違う所

| 対応表の記述 | 画面で確かめたこと | 画像 |
|---|---|---|
| D1「競合の塊を CodeLens の 1 行に横並び」 | 横一列・枠ありになったが CodeLens ではなく今も Content Widget（`.codelens-decoration` 0、`.contentWidgets` の中の `.conflict-actions`）。ボタンどうしの間が 0px（542+97＝639 で次が 639 から）、下端が1行目に 2px かかる。Tab で届かない | `z-ws-conflict-editor-light` |
| D1「⌘K に 3 コマンドを出す」 | Editor の外にフォーカスがあると出る。カーソルを塊に置いた状態（コマンドが効く前提の状態）では ⌘K が Monaco に取られてパレットが開かない | `i-iso-conflict-cmdk-light-1440`・`i-ws-conflict-cmdk-light-1440` |
| D2「直した後の状態（解決済みの札・Stage・全解決の文言）」 | 札と文は出る。Stage を押すと git では Stage されるが、画面は「解決済み Stage」・下の群「U 競合」のまま（チェックだけ付く） | `z-iso-conflict-ready-light` |
| D3「Editor 下の素の diff 欄をやめた」 | 競合のファイルでは出ない。普通のファイルを保存すると Editor の下に「未 Stage の変更」「Stage 済みの変更」の素の diff と「Stage」「取り消す」「Stage を外す」が今も出る | `i-iso-commit-draft-light-1440` |
| D7「1024px 幅の Workspace の左の欄を閉じられるように」 | 1024 は幕・Esc・幕を押すで閉じる。代わりに 1200px 以上では幕のボタンが grid の子になり、`[` で画面全体が潰れる（N166） | `i-ws-sideopen-light-1440`・`i-side-bracket-home-light-1440` |
| D7「木の初期幅を直した」 | 1024 の木は今も 160px で「workbench....」 | `ws-task-dark-1024` |
| D8「区切りボタン・未導入の札・選んだ行の ✓ など部品を統一」 | 起動の未導入は灰色の札、Agent の行に ✓。Settings › Agents の未導入は今も点線の丸、モデルの一覧の選んだ行に ✓ 無し、Merge の方式は下線の区切り（Stats は枠の区切り） | `z-launch-model-open-light`・`settings-agents-dark-1440`・`i-ws-merge-waiting-dark-1440` |
| D9「Settings › Agents のモデル表記」 | 「API: opus・sonnet・haiku ／ 定額: claude-ma…」で 1440 でも切れる | `settings-agents-dark-1440` |
| D10「ダークの Diff・Terminal の配色」 | 地の彩度は下がった。2段の地・斜線・行番号の `+`・`−`、Terminal の先頭の反転した記号は残る | `task-done-failed-dark-1440`・`ws-main-light-1440` |

## 第11回の上位10件と N 番号の判定

判定（下の表の 44 行）: **直った 21行**（うち前回直ったものが保たれている 2行）／**一部 10行**／**残った 12行**／確かめられず 1行。

| # | 指摘 | 判定 | 今の状態・残っていること |
|---|---|---|---|
| N153 | 競合の3つのボタンが縦に積まれ行に重なる | 直った | 3つとも top 92・高さ 24・地 白・枠 1px（ライト）。ダークも同じ。残りの粗さ（間 0px・1行目に 2px）は N172 |
| N154 | 見本の印の向きが逆 | 直った | `<<<<<<< HEAD` の下が「（タスク側）」、`>>>>>>> main` の上が「base 側」。「main 側を使う」で「// base 側の src/app.ts」が残る（`z-ws-conflict-chose-light`）。塊の中の字の札と `=======` の色は N173 |
| N155 | 印を消して保存しても状態が変わらない | 一部 | 保存で「解決済み」と Stage のボタン、「2 ファイルとも直しました…」、Commit は「Merge を確定する」に変わる。Stage の後が変わらない（N167） |
| N156 | 競合のボタンにキーボードで届かない・赤い波線 | 一部 | ⌘K に3つが入った（Editor の外から）。Editor の中からは開かない、Tab で届かない、波線 3（N170） |
| N157 | Merge の理由が記号を並べる | 直った | 「競合が 2 ファイルに残っています（router.ts・app.ts）。塊の上のボタンで選んで保存してください」。ファイル名は押せない字のまま（1440 で3行） |
| N96 | タスク画面の競合の Diff | 一部 | 見出しの「左 main 側 · 右 タスク側」は消えた。本文は今もタスク側の1行だけ（+1 −0）で、merge の途中・印の有無が出ない（N171） |
| N103 | 素の diff の欄・素のチェックボックス | 残った | 上の表（D3） |
| N82 | 要対応の文の重なり | 残った | 見出しの下「Agent が確認画面で止まっています。Terminal で答えてから Merge します」と帯「確認画面が出ています。Terminal で答えてください」（`task-attention-light-1440`） |
| N53・N163 | 停止の帯2本・2行目のなぞり | 直った | 帯1本「Agent が停止しています（終了コード 1）」＋最後の出力「npm ERR! code ENOTFOUND」、右に「Terminal で全部見る」「完了にする」（`task-stopped-dark-1440`） |
| N115 | 未知の種類の Stats で ID | 直った | 「過去 30 日のこの種類の実績はありません」「期間を『すべて』にする」 |
| N142 | 「Workspace を開く」の一部が等幅 | 直った | `span.ell`（本文の書体） |
| N143 | 「Agent は動いていません」が等幅 | 直った | `p.term-empty`（本文の書体）。位置は N176 |
| N159・N113 | Stats の図の幅・縦軸の題 | 直った | 図は箱の幅いっぱい（$0.00〜$2.00 が x 317〜1379）、「合格率」は軸の上に横書き |
| N160 | 合格1件あたり $0.925 | 直った | 「$0.92」（すべてでは $1.25） |
| N158 | 1024 の重ねた左の欄に幕が無い・Esc で閉じない | 直った | 幕あり、Esc・幕を押すで閉じる。Esc の後のフォーカスは「demo/demo-01」（`[` の前に押したボタン）。1200px 以上の後退は N166 |
| N164 | 1024 の木 160px | 残った | 上の表 |
| L8・N85 | 区切りボタンが3つの形 | 一部 | 上の表（D8） |
| N138 | 同じ「未導入」が2つの見た目 | 一部 | 起動は灰色の札、Settings › Agents は点線の丸＋字 |
| N101・N127 | 起動のモデルの初期値 | 残った | 「CLI の既定モデル」（一覧の最後に置かれ、選ばれている） |
| N141 | 起動のモデルの一覧に ✓ が無い | 一部 | Agent の行には ✓ が付いた。モデルの一覧は地と左の線だけ |
| N161 | 同じ数に2つの名前 | 直った | 左下・New task の欄・C の浮く入力欄とも「同時実行 4 / 6」 |
| N162 | Settings › Agents のモデルの列が切れる | 一部 | 上の表（D9） |
| N165 | 読み上げ名「をステージ」 | 直った | 「src/router.ts を Stage」 |
| N57 | Agents の並び | 直った | Claude Code・Gemini CLI・Codex CLI（使える）→ Aider・Ollama（未導入・開く） |
| N83・L3・L4・L10 | Diff の `+`・`−` が行番号に付く、ダークの地・斜線 | 一部 | 地の彩度は下がった（`--diff-add-bg` .13→.10）。ほかは残る |
| N92 | Terminal の先頭に反転した記号 | 残った | 全 Workspace の Terminal 1 の1行目（ライト・ダーク） |
| N145・N146 | Commit 欄の初めの高さ・1024 の Editor | 直った（保たれている） | 1024 で Editor 572px、案内文2行 |
| N76・N46・N88 | Workspace へ移った直後の偽の空 | 直った（保たれている） | 120・300ms 骨組み 8・7、「main へ Merge」`disabled`。800ms で押せる |
| N133・N150 | 競合中に Merge が押せる | 直った（保たれている） | 競合の Workspace は最初から「main へ Merge」`disabled` |
| N112 | トーストが Merge に重なる | 直った（保たれている） | 「保存しました」x 764・幅 360、Merge は x 1153 から |
| N119 | 保存していないタブの3つのボタン | 直った（保たれている） | 上の表 |
| N122 | 下書きに指示の写し | 一部 | 指示の写しは無い。代わりに本文「変えたファイル: - README.md」（N174） |
| N147・N151・N105・N81 | Kbd の形・キー表 | 直った（保たれている） | `?` の Kbd 33 個とも同じ形（ライト・ダーク）、折れる説明 0 |
| N80 | Workspaces の行・J/K | 直った（保たれている） | J J ↵ で demo-02、行の右寄りを押して demo-03 が開く |
| N148・N126・N139・N149・N152・N137・N84・N110 | 前回直ったもの | 直った（保たれている） | |
| N129 | 「A 新規」なのに削除の行 | 残った | settings.ts「A 新規 +23 −5」、config.ts「A 新規 +24 −6」 |
| N64 | 「…」のメニュー | 残った | 6 項目、区切り 0・キーの表示 0 |
| N114 | Workspace の空の文が場所を指すだけ | 残った | 「Agent の起動は下の帯、最近の変更は右の欄から」 |
| N111・N47・N48 | 浮く入力欄の見出し | 残った | C の浮く入力欄「New task / demo-repo」 |
| N106 | Terminal の帯に停止が無い | 残った | |
| N108 | Markdown の細部 | 残った | CSS に変更なし |
| N128 | Stats の図の細部 | 直った | 引き出し線・縦軸の題とも保たれる |
| N120 | 塊の取り消しの文に行の範囲 | 確かめられず | 取り消しの確認は出していない |
| N109 | 解消済みで帯が2段 | 一部 | 作るには Merge が要るため本物は見ていない。merge の途中のタスク画面は N171 |

（N62「CSS に2つの配色」は今回も見ていない）

## 新しい指摘

番号は前回から続けて N166〜。重さ: **S1** 使えない・誤解させる／**S2** プロの水準を明らかに下回る／**S3** 目に付く仕上げの粗さ／**S4** 細部。

### S1

**N166. 1200px 以上で `[` を押すと、画面全体が 240px の列に潰れる（今回入った後退）**
- 再現: 1440（または 1280）の Tasks・タスク画面・Workspace のどこでも `[`。`.app.side-open` になり、`main` が x 0・幅 240px、Workspace は Editor 幅 0（`i-ws-sideopen-light-1440`・`i-side-bracket-home-light-1440`・`i-side-bracket-task-light-1440`・`i-side-bracket-home1280-light-1280`）
- 何が悪いか: `[` は `?` のキー表と Settings › キーに載っている。左の欄が最初から出ている幅で押すと、幕の `<button class="side-scrim">` が描かれるが、その CSS（`display:block; position:fixed`）は `@media (max-width: 1199px)` の中にしか無く、1200px 以上では素のボタンとして grid の子に入り、列がずれて本文が左の 240px に押し込まれる。もう一度 `[` を押すまで何も読めない。いちばん使う幅で、載っているキー1つで画面が壊れる
- 直し方: `.side-scrim { display: none; }` を既定に置き、`@media (max-width: 1199px)` の中だけで出す。あわせて、左の欄が最初から出ている幅では `[` で `sideOpen` を立てない（`matchMedia('(max-width: 1199px)')` が真のときだけ切り替える。1200px 以上は VS Code と同じく欄を隠す・出すにするか、何もしない）。e2e: 1440・1280 で `[` を押した後も `main` の幅が viewport − 240、Workspace の Editor が 660px
- 優先度: 最優先

### S2

**N167. 解決済みのファイルの「Stage」を押しても画面が変わらず、未解決のファイルが残ったまま「Merge を確定する」が押せる**
- 再現: 自分のサーバ（4361）で 2 ファイルとも直して保存 →右の欄の router.ts の「Stage」を押す（`z-iso-conflict-ready-light`）。git では `M  src/router.ts`・`AA src/app.ts` になったが、画面は router.ts も「解決済み Stage」、下の「競合 2」の群は「router.ts U 競合（チェックあり）」「app.ts U 競合」、文は「2 ファイルとも直しました。Stage して Commit すると Merge できます」のまま。メッセージを書くと「Merge を確定する ⌘↵」が primary で押せる
- 何が悪いか: 押した合図が無く、同じ「Stage」をまた押してしまう（自動の操作でも 2 回とも router.ts を押した）。app.ts は Stage されておらず、確定を押すと git が「unmerged paths」で断るか、片方だけの merge commit になる。GitHub Desktop は全部 Stage されるまで「Commit merge」を出さず、VS Code は Stage したファイルを「Merge Changes」から「Staged Changes」へ移す
- 直し方: Stage の後に案内（`conflictGuide`）と変更一覧を取り直し、Stage 済みの行は札を「Stage 済み ✓」にしてボタンを消す。サーバの `conflictFiles` は保存時の一覧を持ち続けているので、表示には `git diff --name-only --diff-filter=U` の今の結果を使う。「Merge を確定する」は未解決・未 Stage が0になるまで `disabled`、理由は「app.ts を Stage すると確定できます」。全部そろったら案内の文を「準備ができました。Merge を確定してください」に。e2e: Stage の後に行の札が変わる、1 ファイル残りで確定が押せない
- 優先度: 最優先（N169 と一緒に）

**N168. 右の欄の案内と Editor で、タスク側・main 側の色が逆**
- 再現: `/workspaces/add0cb171e26`。右の欄の塊はタスク側が青（`rgb(78 161 255 / .12)`）・base 側が緑（`rgb(63 178 127 / .12)`）。Editor はタスク側が緑（`--diff-add-bg`）・main 側が青（`--conflict-main-bg`）（`z-ws-conflict-panel-light`・`z-ws-conflict-editor-light`・`i-ws-conflict-open-dark-1440`）
- 何が悪いか: 同じ画面の左右で色の意味が入れ替わり、色で見分けている人ほど逆を選ぶ。右の欄の塊には字の札が無く（title だけ）、色しか手がかりが無い
- 直し方: `--conflict-task-bg`・`--conflict-main-bg` の2つの色の名前を作り、Editor（`.conflict-task`・`.conflict-main`）と右の欄（`.conflict-side.task`・`.main`）の両方で使う。右の欄の塊の頭に「タスク側」「main 側」の小さな札を字で出す。e2e: 2 か所の背景色が側ごとに同じ
- 優先度: 高

**N169. 競合のファイルが右の欄に2回並び、上と下で状態が食い違う**
- 再現: 同じ画面。上の案内に「src/router.ts 未解決 1 塊／解決済み」、その下の「競合 2」の群に「router.ts src U 競合」。直した後は上が「解決済み」、下が「U 競合」（`i-iso-conflict-saved2-light-1440`）
- 何が悪いか: 同じファイルが2行あり、どちらが正しいか分からない。1024・700 では案内が欄の高さの半分を取り、下の群は見えない（`ws-conflict-light-1024`）
- 直し方: 案内がある間は「競合」の群を出さず、案内の行を群の行にする（チェック＝Stage、札＝未解決 n 塊／解決済み／Stage 済み、名前を押すと開く）。塊の写しは1行目だけにして、塊の数が多いときは畳む
- 優先度: 高

### S3

**N170. 競合の操作にキーボードで届かない（Editor の中から ⌘K が開かない・Tab で届かない・赤い波線）** — カーソルを塊に置いて ⌘K を押すとパレットが出ない（Monaco が ⌘K を和音の始めとして取る）。Editor の外から開けば「競合: main 側を使う／タスク側を使う／両方を使う」が出る（`i-iso-conflict-cmdk-light-1440`）。右の欄から Tab を 40 回押しても3つのボタンに届かない。`<<<<<<<`・`=======`・`>>>>>>>` に赤い波線 3（`z-ws-conflict-editor-*`）。`editor.addCommand(KeyMod.CtrlCmd | KeyCode.KeyK, openPalette)` で ⌘K を Lineup に渡す（Monaco の ⌘K 和音は使っていない）。競合のファイルのモデルは TypeScript の診断を切るか印の行の marker を消す
**N171. タスク画面が merge の途中を知らず、「Merge できませんでした」「もう一度 Merge」のまま** — `task-conflict-light-1440`・自分のサーバで直して Stage した後の `i-iso-task-conflict-resolved-light-1440`。帯は「Agent に直させるか、Workspace で直してから…」、右上は「もう一度 Merge」（disabled）、Diff はタスク側の1行だけ（+1 −0）で印も残りの数も出ない。`merging` のときは帯を「Workspace で競合を直しています（残り 2 ファイル）」にして「Workspace を開く」を primary に、Diff は Workspace と同じ塊の色で読み取り専用に
**N172. 塊のボタンどうしの間が 0px、下端が1行目に 2px かかる** — `z-ws-conflict-editor-light`。left 542＋97＝639、次も 639 から（`gap: var(--space-1)` が効いていない）。ボタンの下端 116、1行目の上端 112。間を 4px、view zone を 32px にしてボタンを縦の中ほどに。VS Code の CodeLens のように字のリンク「main 側を使う｜タスク側を使う｜両方」でも可
**N173. Editor の塊に字の札が無く、`=======` の行が main 側に塗られる** — 同じ画像。`<<<<<<< HEAD` の行の右に「タスク側（このブランチ）」、`>>>>>>> main` の行の右に「main 側」を `after` の装飾で出す。印の3行は地を少し濃くして中身と分け、`=======` はどちらにも塗らない

### S4

**N174. 下書きに「変えたファイル: - README.md」の本文が付く** — `i-iso-commit-draft-light-1440`。ファイルの一覧は git が持つので本文としては情報が無い。N122 の直し（件名だけ）に戻すか、本文はタスクの「なぜ」（指示の1行目の要約）にする
**N175. 印が残っているのに Commit の下が「メッセージを書くと Merge を確定できます」、Merge の名前のボタンが2つ縦に並ぶ** — `z-ws-conflict-panel-light`。書いても確定できない。印があるうちは「競合を直すと確定できます」にし、「main へ Merge」の箱は merge commit ができるまで畳む（「Merge を確定する」と「main へ Merge」が同時に見えると、どちらが何か分からない）
**N176. 「Agent は動いていません」が Terminal の欄の左下の隅に出る** — `task-stopped-dark-1440`・`task-conflict-light-1440`。`.term-out` の `justify-content: flex-end` を受けて欄の下端に付き、タブから 250px 離れる。空の文は欄の上か中ほどに
**N177. 変更の無い保存にも「保存しました」** — 字を足せなかった ⌘S でもトーストが出た（`i-iso-save-toast-light-1440` の1回目）。中身が同じなら出さない（VS Code は何も出さない）
**N178. 「保存しました」のトーストの要素が同じ位置に2つ** — `[class*=toast]` が 2 件とも x 764・y 837・幅 360・字「保存しました」。読み上げが2回になるおそれ。`role=status` を外側1つに

## 画面ごとの「道具として足りるか」（VS Code・GitHub Desktop と比べて）

| 画面 | 足りる所 | 足りない所 | 判定 |
|---|---|---|---|
| Workspace（ファイル・Editor・Terminal） | 木・タブ・⌘P・⌘⇧F・分割・Terminal の追加・保存していないタブの3つの確認・読み込み中の骨組み・1024 の重ねた左の欄は幕と Esc | 1200px 以上の `[` で潰れる（N166）、素の diff の欄（N103）、1024 の木 160px（N164） | VS Code の7割ほど。`[` の後退は今すぐ直す |
| Commit メッセージ欄 | 複数行・初めから案内文・表示幅での数・押せない理由・⌘↵・merge の途中は「Merge を確定する」 | 未解決が残っても確定が押せる（N167）、下書きの本文（N174）、Amend・Commit して Push が無い | GitHub Desktop に近いが、確定の条件が甘い |
| Markdown のプレビュー | 3 つの表示・無害化・コードの改行 | `pre` の書体、表の見出しの揃え（N108） | VS Code の Preview に近い |
| 競合の画面と Diff | Merge が最初から止まる・本物の merge の途中・ファイルそのものが開く・塊の上に横一列の3つ・向きが正しい・保存で「解決済み」と次の一歩・⌘K に3つ | Stage の後が変わらない（N167）、色が逆（N168）、2回の一覧（N169）、Editor の中から ⌘K・Tab・波線（N170）、タスク画面（N171） | VS Code の Merge Editor の8割に届いた。最後の Stage と確定が最優先 |
| Merge・Discard・取り消し・停止・完了・タブの確認 | 問いの見出し・初めはキャンセル・Esc で元へ戻る（5種×4通り）・保存して閉じる | 取り消しの行の範囲（N120） | GitHub Desktop と同じ水準 |
| Agent を起動 | 起動先の1行・未導入は灰色の札で選べない・選んだ Agent に ✓・claude-max に「定額」 | 頭文字の四角、モデルの初期値（N127）、モデルの一覧に ✓ 無し（N141） | Cursor の Agent の起動に近い |
| `?` のキー表・Settings › キー | 同じ表の部品・Kbd 1つの形 | 載っている `[` が 1200px 以上で壊す（N166） | 足りる |
| ⌘K | 操作とタスクの2群・Esc で元の要素へ・競合の3つ | Editor の中から開かない（N170） | Linear の作法に届いた |
| Workspaces の一覧 | 行全体・J/K・↵ | J の後もフォーカスが `<body>` | 足りる |
| Settings | 区分・トグル・stepper・導入手順・検証コマンドの行・使える→未導入の順 | モデルの列が切れる（N162）、未導入の2つの見た目（N138） | 足りる |
| Stats | 費用の合計・API 換算・2つの表の値・図の幅と縦軸・費用は2桁・空の見出し | — | 足りる |

## 直す順番（上位10件）

1. **N166 1200px 以上の `[` で画面が潰れる**（`.side-scrim { display: none }` を既定にして `@media (max-width: 1199px)` の中だけで出す。1200px 以上では `[` で `sideOpen` を立てない。e2e: 1440・1280 で `[` の後も `main` の幅 viewport − 240・Workspace の Editor 660px）— `r12/i-ws-sideopen-light-1440.png`・`r12/i-side-bracket-home-light-1440.png`
2. **N167・N169・N175 Stage と確定の状態**（Stage の後に案内と変更一覧を取り直し、行を「Stage 済み ✓」に。未解決の判定は `git diff --diff-filter=U` の今の結果。「Merge を確定する」は未解決・未 Stage が0まで `disabled`、理由に残りのファイル名。案内がある間は「競合」の群を出さず1つの一覧に。印があるうちは Commit の下を「競合を直すと確定できます」、「main へ Merge」の箱は畳む。e2e: Stage で札が変わる、1 ファイル残りで確定が押せない）— `r12/z-iso-conflict-ready-light.png`・`r12/i-iso-conflict-saved2-light-1440.png`
3. **N168・N173・N172 競合の色と札と間**（`--conflict-task-bg`・`--conflict-main-bg` を Editor と右の欄で共通に、右の欄の塊の頭に「タスク側」「main 側」の字の札、Editor の `<<<<<<<`・`>>>>>>>` の行の右に札、`=======` はどちらにも塗らない、ボタンの間 4px・view zone 32px で行にかからない。e2e: 2 か所の背景色が側ごとに同じ、ボタンの下端 ≤ 1行目の上端）— `r12/z-ws-conflict-panel-light.png`・`r12/z-ws-conflict-editor-light.png`
4. **N170 競合のキーボード**（`editor.addCommand(KeyMod.CtrlCmd | KeyCode.KeyK, …)` で Editor の中からもパレットを開く、競合のモデルは診断を切って波線を消す、塊のボタンを Tab の順に入れるか ⌘K だけで足りることをキー表に書く。e2e: Editor にフォーカスがある状態で ⌘K → 「競合: main 側を使う」が出る）— `r12/i-ws-conflict-cmdk-light-1440.png`
5. **N171・N96・N109 タスク画面の merge の途中**（`merging` のときは帯「Workspace で競合を直しています（残り n ファイル）」・primary「Workspace を開く」、「もう一度 Merge」は出さない。Diff は Workspace と同じ塊の色で読み取り専用に）— `r12/task-conflict-light-1440.png`・`r12/i-iso-task-conflict-resolved-light-1440.png`
6. **N103 素の diff の欄**（Editor の下の「未 Stage の変更」「Stage 済みの変更」をやめ、差分タブの塊の上に Stage・取り消すを競合と同じ横一列のボタンで出す）— `r12/i-iso-commit-draft-light-1440.png`
7. **N82・N129 タスク画面の言い直しと札**（要対応は見出しの下の1行を消して帯だけに。削除の行があるファイルは「A 新規」でなく「M 変更」）— `r12/task-attention-light-1440.png`
8. **L8・N85・N138・N101・N141 部品の統一の残り**（区切りボタンを Stats と同じ枠の形に、Settings › Agents の未導入も灰色の札、起動の頭文字の四角を bot の印に、モデルの初期値を Settings の推奨に、モデルの一覧の選んだ行に ✓）— `r12/i-ws-merge-waiting-dark-1440.png`・`r12/z-launch-model-open-light.png`・`r12/settings-agents-dark-1440.png`
9. **N164・N162・N174・N176・N177・N178 幅と言葉の残り**（1024 の木 184px か title、Settings › Agents のモデルは2行に、下書きは件名だけ、「Agent は動いていません」は欄の上に、変更の無い保存はトーストなし、トーストの `role=status` は1つ）— `r12/ws-task-dark-1024.png`・`r12/settings-agents-dark-1440.png`・`r12/task-stopped-dark-1440.png`
10. **N83・L3・L4・L10・N92 ダークの Diff と Terminal**（`+`・`−` を行番号から本文の左の細い列へ、行の地と語の地の2段を1段に、斜線をやめて無地、Terminal の先頭の反転した記号を消す）— `r12/task-done-failed-dark-1440.png`・`r12/ws-main-light-1440.png`

## 数えたもの・測った値

- 横スクロール: 1024・1440 × ライト・ダークの 16 画面と Workspace 6 種（88 枚）で 0
- `data-theme` が OS の設定どおり: 88 枚すべて一致
- console error・pageerror: 88 枚の撮影と操作で 0
- 確認ダイアログ: Discard・Merge・変更なしで完了・メニューからの停止・Workspace の Merge（入力待ち）を4通り（20 回）＋保存していないタブ。幅はすべて 440px。初めのフォーカスはすべてキャンセル。Esc の後、押したボタン（メニューは「その他」）へ戻る 20/20
- 競合の Workspace（4330・demo-01・merge の途中）: 「Merge を確定する」`disabled`（title「メッセージを書くと Merge を確定できます」）、「main へ Merge」`disabled`。app.ts を開くと `.conflict-task` 2・`.conflict-main` 3、ボタン 3（top 92・高さ 24・地 白・枠 1px・間 0px）、1行目 top 112、`.codelens-decoration` 0、`.squiggly-error` 3。右の欄の `.conflict-side.task` は青・`.main` は緑、Editor の `.conflict-task` は緑・`.conflict-main` は青
- ⌘K: Editor の外では「競合: …」3つが出る。Editor の中では開かない。右の欄から Tab 40 回で塊のボタンに届かない
- 競合を直した後（4361）: 保存で 2 ファイルとも「解決済み」と Stage、文「2 ファイルとも直しました。Stage して Commit すると Merge できます」、Merge の理由「Merge を確定する（Commit）と押せます」。Stage を押した後 git は `M src/router.ts`・`AA src/app.ts`、画面は「解決済み Stage」「U 競合」のまま、メッセージを書くと「Merge を確定する」が押せる
- `[`: 1440・1280 の Tasks・タスク画面・Workspace で `main` の幅 240px（Workspace の Editor 0px）。1024 は幕あり・Esc と幕を押すで閉じる
- 幅（Workspace）: 1024 既定 木 160・Editor 572・変更 219・textarea 195。1440 は木 240・Editor 660・変更 299・textarea 275
- Workspace へ移った直後（demo-03）: 120・300ms 骨組み 8・7、`aria-busy` 3・2、「Terminal がありません」なし、「main へ Merge」`disabled`。800ms 骨組み 0・押せる
- トースト: 「保存しました」x 764・幅 360・y 837（要素 2 つ）。Merge は x 1153 から
- `?`（Workspace）: Kbd 33 個、地・枠・高さの組は1種類（ライト・ダーク）。2行に折れる説明 0
- Agent を起動: Agent 5（未導入 2・灰色の札）、選んだ Agent に ✓。モデル 5（「CLI の既定モデル」が選択・一覧の最後）。Esc で「Agent を起動」へ
- Workspaces の一覧: J J ↵ で demo-02、行の右寄りを押して demo-03
- Stats（30日・不具合修正）: 19 件・$13.87・合格1件あたり $0.92・API 換算 ≈$0.35。すべて: 54 件・$51.25・$1.25。`?kind=feature` は「過去 30 日のこの種類の実績はありません」
- 「…」のメニュー（作業中のタスク）: 6 項目・区切り 0・キーの表示 0

## 撮った画像（`r12/`）

- 素の画面（`-light-`・`-dark-` × `1024`・`1440`）: `home`・`task-attention`（demo-02）・`task-waiting`（demo-03）・`task-working`（demo-04）・`task-stopped`（demo-05）・`task-conflict`（demo-01）・`task-done`（demo-06）・`task-done-failed`（demo-08）・`task-discarded`（demo-10）・`stats`・`workspaces`・`settings-{general,agents,tasks,config,keys}`・`ws-{task,main,conflict,stopped,attention,working}`
- 確認（4 通り）: `i-discard-*`・`i-merge-*`・`i-complete-nochange-*`・`i-stop-menu-*`・`i-ws-merge-waiting-*`
- 競合（4330）: `i-ws-conflict-{light,dark}-1440`・`i-ws-conflict-open-{light,dark}-1440`・`i-ws-conflict-chose-light-1440`・`i-ws-conflict-cmdk-light-1440`、拡大 `z-ws-conflict-editor-{light,dark}`・`z-ws-conflict-panel-{light,dark}`・`z-ws-conflict-chose-light`
- 競合を直した後・保存・確認（4361）: `i-iso-conflict-cmdk-light-1440`・`i-iso-conflict-saved{1,2}-light-1440`・`i-iso-conflict-stage1-light-1440`・`i-iso-conflict-ready-light-1440`・`z-iso-conflict-ready-light`・`i-iso-task-conflict-resolved-light-1440`・`i-iso-save-toast-light-1440`・`i-iso-commit-draft-light-1440`・`i-iso-commit-staged-light-1024`・`i-iso-confirm-unsaved-light-1440`
- 幅・読み込み・`[`: `i-ws-sideopen-light-{1024,1440}`・`i-ws-load-{120,300,800}ms-light-1440`・`i-side-bracket-{home,task}-light-1440`・`i-side-bracket-ws-light-1024`・`i-side-bracket-home1280-light-1280`
- `?`・C・⌘K・起動: `i-keyhelp-ws-{light,dark}-1440`、`i-c-home-light-1440`、`i-cmdk-light-1440`、`z-launch-main-{light,dark}`・`z-launch-model-open-{light,dark}`
- Stats・一覧: `i-stats-all-full-light-1440`・`i-stats-feat-full-light-1440`・`i-workspaces-j-light-1440`

確かめられなかったもの: 「Merge を確定する」を押した後（merge commit・解消済みの帯 N109。4361 でも Commit・Merge は実行していない）、塊の取り消しの確認（N120）、Workspace の停止の確認の画面（見本に動く Agent が無い）、Markdown の表・コードの塊の細部、実データでの未導入・承認待ち、初回（使える Agent が0）の画面、実データの xterm での ⌘J、WebKit、Electron の実機、ハイコントラスト（`prefers-contrast: more`）。
