# Lineup 画面レビュー 第7回（デザイン部・2026-12-20）

- 対象: main の `4a533d9`（第5版Q2〜Q4・T1〜T3、対応表 `review-r6-fixes.md` を含む）。ソース・テスト・設定は変更していない。git の操作もしていない
- 見た画面: 見本データの開発サーバ（ポート 4330。起動 19:38:43 は最後のコミット 19:31:07 より後）。1024×700 と 1440×900（細部は deviceScaleFactor 2 で切り抜き）。playwright-core＋Chrome（channel chrome・headless。毎回 close）。外観は `colorScheme` で light / dark
- 見本の Workspace の ID: 依頼にあった e88b11a7da5b・ae50416b4932・5e2f97bb845f は、サーバの起動し直しで見本が作り直されたため存在しなかった（`/workspaces/e88b11a7da5b` は「Workspace が見つかりません」）。今の見本の ID で同じ役の Workspace を見た: リポジトリ本体 `0497b9724369`、要対応 demo-02 `4d22a024dbe4`、競合 demo-01 `c1dd551efb61`、停止 demo-05 `8f06c789f99f`、入力待ち demo-03 `dfe1dd15d8ec`
- 正とするもの: 設計 v3（`docs/design/design-spec.md`）、前回 `review-r6.md`、対応表 `review-r6-fixes.md`
- 比べた相手: Linear・Raycast・Cursor・Vercel ダッシュボード・GitHub（ライトとダーク。2026-12 時点）。今回は奥の画面ごとに VS Code（Source Control・Markdown Preview・Merge Editor）と GitHub Desktop（Summary／Description の Commit 欄）とも比べた
- 画像: `r7/`（262 枚）。素の画面は `{画面}-{light|dark}-{幅}.png`（17 画面＋Workspace 4 種 × 4）、操作は `i-*`、拡大は `z-*`
- 今回は奥のダイアログと入力欄をすべて操作した: Agent を起動、Commit メッセージ（複数行・下書き・72 字）、Markdown（ソース／プレビュー／並べる）、競合の画面と Diff と「Workspace で直す」、Merge・もう一度 Merge・Discard・Workspace の Merge・塊の取り消し・Agent の停止、`?`（6 画面）、C の浮く入力欄（6 画面）、Settings の 5 区分、Stats（種類ごと・すべて・下の表）
- サーバ・データ: 4330 のサーバは止めていない・起動し直していない。確認ダイアログはすべて Esc で閉じ、Merge・Discard・Commit は実行していない。**見本のデータが2か所変わった**（下の「見本データへの影響」）

## 総評: 67 点 / 100（前回 73 点から −6）

| 観点 | 配点 | 第1回 | 第2回 | 第3回 | 第4回 | 第5回 | 第6回 | 今回 | 理由（要点） |
|---|---|---|---|---|---|---|---|---|---|
| 視覚の一貫性 | 15 | 7 | 9 | 9 | 10 | 11 | 12 | 11 | 区切りボタンが**3種類**になった（Settings の外観のチップ、Merge の方式の下線つき `seg-control`、Markdown の「ソース／プレビュー／並べる」の枠つきボタン3つ）。Workspace に変更があると、Editor と Terminal の間に v1 の「未 Stage の変更」欄が出て、色も行番号も無い素の unified diff（`@@ -1 +1,4 @@`・`\ No newline at end of file`）を出す。Agent を起動のダイアログだけ Agent を色つきの頭文字（C・G・A・X・O）で表し、ほかの画面の bot の印と違う |
| 情報の優先順位 | 15 | 9 | 10 | 10 | 11 | 11 | 11 | 10 | Stats に同じ推奨の表が2つ（「種類ごとの推奨」と「定額の推奨」で、推奨とトークンの数が同じ）。解消済みの競合でタスク画面の上に帯が2段（「解消済み · もう一度 Merge できます」「Agent が停止しています」）。停止の帯は今も出力4行。Workspace の Commit 欄は幅 235px で、件名が 17 字ごとに折り返し、件名と本文の境目が見えない。1024 の Workspace は Editor が約 450px |
| 操作の分かりやすさと手数 | 15 | 6 | 9 | 10 | 11 | 11 | 11 | 11 | Commit の複数行・下書き、Markdown のプレビュー、Agent を起動が入った。一方、**競合を直す場面に VS Code の「Accept Current / Incoming / Both」に当たる操作が無く**、Workspace の Editor は `<<<<<<<` に赤い波線が出るだけ。作業中のタスクで「Agent を停止」が押せず、理由も出ない。Agent を起動でモデルを選べない（New task では選べる） |
| 状態の見え方 | 15 | 6 | 8 | 10 | 10 | 11 | 11 | 9 | **「Workspace で直す」を押して Workspace を開いただけで、ファイルに競合の印が残ったまま「解消済み · もう一度 Merge」になる**（N95）。**競合の Diff は1枚の表示になったのに、帯は「左 main 側 · 右 タスク側」のまま**で、競合の両側を足した行の緑で塗る（N96）。Workspace へ移った直後の偽の空（「変更はありません」・Merge が押せる・木が空・「Terminal がありません」）は残った（N76）。**費用が画面で食い違う**: Stats は全 Agent が「定額」で費用「—」なのに、一覧・タスク画面・左下は同じタスクを費用 $0.18・今日 $9.93 と出す（N100） |
| フィードバック | 10 | 5 | 6 | 6 | 7 | 7 | 7 | 6 | 確認ダイアログを閉じた後のフォーカスが押したボタンへ戻るようになった（N56 直った）。一方、**Workspace の塊の「取り消す」は確認なしで即座に実行され、元に戻せない**（N97。設計 7.15 の確認ダイアログが無い）。取り消した後も右の欄に「Base との差 1 · README.md 変更」が残る。「保存しました」のトーストが「main へ Merge」の上に重なる |
| キーボード・フォーカス・a11y | 15 | 7 | 8 | 8 | 9 | 10 | 10 | 10 | `?` の表がタスク画面・Stats・Workspace で画面ごとになった（N81 一部）。一方、Settings と Workspaces の一覧では今もホームの中身（J/K・↵・/）を出す。Agent を起動の Agent の一覧は `role="radio"` なのに5つとも `tabindex=0` で、↑↓ で選べない。Workspace の Merge の確認は最初のフォーカスが「早送り」（設計はキャンセル） |
| 文言・仕上げ・幅 | 15 | 10 | 10 | 9 | 10 | 11 | 11 | 10 | 浮く入力欄の Base branch が切れなくなった（N77 直った）。一方、**72 字の数「94/72」が Commit メッセージの文字に重なる**（N99）。日本語の件名は 68 字（表示幅 136）でも警告が出ない。「Stage 済みの 1 file を Commit します」「Create PR」「早送り／マージコミット」「claude · subscription」と英語と訳語が混ざる。1024 の Stats で上の数字の補足が右で切れる |

テーマ別の印象（同じ物差しで）: **ダーク 66 点・ライト 67 点**（前回 ダーク 72・ライト 73）。下がった分はテーマに関係なく、奥の画面の事実の食い違い（競合・費用）と確認の抜け（塊の取り消し）による。静止画の見た目は前回とほぼ同じ: ライトの Tasks の一覧・⌘K・Settings は Linear・GitHub のライトに近く（80〜85 点）、ダークの Diff は文字の地の2段・括弧の金色・斜線が残る（65 点前後）。比べた相手との距離は、Linear・Raycast を 95、Vercel 92、GitHub 88、Cursor 85 として、Workspace の画面 65 点前後（前回 70）、Commit 欄は GitHub Desktop を 90 として 60 点前後、Markdown のプレビューは VS Code を 85 として 65 点前後。

## 見本データへの影響（このレビューで変わったもの）

| 何をしたか | 変わったこと | 今の状態 |
|---|---|---|
| demo-05 の Workspace で README.md に1行足して ⌘S、Stage・Stage 外しを繰り返し、塊の「取り消す」で戻した（Commit 欄を見るため） | 確認なしで戻った（N97） | ファイル・index とも元どおり（`git status` 0 行・main との差 0 を読み取りで確認） |
| demo-01（競合）のタスク画面で「Workspace で直す」を押した | タスクが「競合」から「解消済み · もう一度 Merge」（停止）に変わった（N95） | **戻していない**。サーバを起動し直すまで、ホームの「競合」の群は無くなり、demo-01 は「停止」の群に出る。次に撮る人は注意 |

## CEO が直させた所（崩れていないか・ライトとダーク）

| 項目 | ダーク | ライト | 確かめたこと（画像） |
|---|---|---|---|
| Agent を起動のダイアログ（Kbd・未導入・見出し） | 保たれている | 保たれている | 440×463、見出し「Agent を起動」、下に「キャンセル Esc」「起動 ⌘↵」。最初のフォーカスは「最初の指示」の欄（`i-launch-main-*`）。気になる所は N101 |
| Commit メッセージの複数行 | 入った | 入った | textarea（2 行から伸びる。158px まで確認）、placeholder「件名（1 行目）／本文：何を・なぜ変えたか」、「下書き」ボタン、件名が 72 字を超えると「94/72」（`i-commit-multi-*`・`z-commit-72-*`）。気になる所は N99・N103 |
| Markdown のプレビュー | 入った | 入った | ソース／プレビュー／並べる。見出し・表・タスクの印・引用・コード・リンクが出る。`<script>`・`onerror` の画像は 0 件（無害化は効いている）（`i-md-rich-*`）。気になる所は N98 |
| Stats の図の名前の重なり | 一部 | 一部 | 文字どうしは重ならなくなった。ただし名前と点の対応が分かりにくく、基準線が名前を横切る（N102・`z-stats-chart-*`） |
| ダイアログの部品（Button と Modal の footer） | 保たれている | 保たれている | Discard・Merge・もう一度 Merge・Workspace の Merge で、右下に「キャンセル Esc」＋動詞のボタン。角丸 8px、幅 440px |
| 確認を閉じた後のフォーカス | **直った** | **直った** | Esc で閉じると押したボタンへ戻る（Discard・Merge・もう一度 Merge・Workspace の Merge） |
| 選択の箱の行の角・青い輪、Mac の窓のボタン、トグル・stepper、左下の Settings | 保たれている | 保たれている | 前回と同じ値 |

## 開発側の対応表と画面が食い違う所

| 対応表の記述 | 画面で確かめたこと | 画像 |
|---|---|---|
| r6-fixes N53「88867c7 で停止の出力の 1 行化」 | 停止のタスク（demo-05）の帯は、見出し「Agent が停止しています（終了コード 1）」の下に出力 **4 行**（`> README の導入手順を更新`・`npm install を実行しています…`・`npm ERR! code ENOTFOUND`・`Agent が終了コード 1 で終了しました`）のまま。高さ約 104px。下の Terminal は「Agent は動いていません」 | `task-stopped-light-1440` |
| r6-fixes N75「639e1ec で左右と帯の文言を同じ定義から作る」 | Diff は左右に分かれず、競合の印つきの1枚になった。**帯の文言は「競合 · 左 main 側 · 右 タスク側」のまま**。6 行すべてが足された行の緑 | `z-conflict-*`・`task-conflict-*` |
| r6-fixes N81「キー表の画面別化」 | タスク画面・Stats・Workspace は別の中身になった。**Settings と Workspaces の一覧は今もホームの中身**（J/K 移動・↵ 開く・/ 絞り込み）。Workspaces で J/K・/ は効かない（N80）。タスク画面に ⌘↵（追加の指示を送る）・F2 が無い。「どこでも」に G T／G S／G W・`[` が無い | `i-keyhelp-settings-*`・`i-keyhelp-workspaces-*`・`i-keyhelp-task-*` |
| r6-fixes N69「変更 0 で Merge を disabled（タスク画面と Workspace）」 | 変更 0 の demo-05 は両方で押せない・理由「変更がないので Merge するものがありません」が出る（直った）。ただし**競合が残る Workspace（demo-01）の「main へ Merge」は押せ、確認にも競合のことが書かれない**（N104） | `ws-conflict-light-1440`・`z-confirm-ws-merge-*` |
| 設計 9.9「Agent を起動はタスクの無い Workspace だけ」「Terminal の帯に Agent〔タスクの Agent・状態の印〕」 | タスクの Workspace（demo-02）にも「Agent を起動」が出る。タスクの Agent のタブは無く「Terminal 1」だけ | `ws-task-light-1440` |
| 設計 9.9「v1 の『未 stage の変更』の欄は無くし、塊の操作を Diff の見出しに集める」・「素のチェックボックスは使わない」 | 変更があると Editor の下に「未 Stage の変更」の欄が出る（素の diff、Stage・取り消すボタン）。変更の欄の行は素のチェックボックス | `i-commit-multi-light-1440`・`i-commit-72-light-1024` |
| 設計 7.15「塊を取り消す（Workspace）は確認を出す」 | 確認なしで即座に取り消す（N97） | `i-confirm-hunk-light-1440` |

## 第6回の指摘の判定

判定（下の表の 37 行。同じ直しで片づく番号は1行にまとめた）: **直った 4行**／**一部 4行**／**残った 27行**／確かめられず 2行（第6回の判定表で残った L2〜L10・N46〜N74 ほかと、第6回の新しい指摘 N75〜N94）。

| # | 指摘 | 判定 | 今の状態・残っていること |
|---|---|---|---|
| L2・N90 | 乗る／選ぶの差（ダーク 1.09:1） | 残った | 配色の変更なし |
| L3 | Diff の文字の地が2段（ダーク） | 残った | `task-done-failed-dark-1440` |
| L4 | 括弧の色・`;` の色 | 残った | ダークの `{}` 金、ライト青 |
| L6 | 帯・札の地がダークの色の直書き | 残った | — |
| L7 | Stats の合格率の棒が状態の色 | 残った | 71% の棒が入力待ちの黄（`i-stats-all-bottom-light-1440`） |
| L8・N85 | 区切りボタンが2つの見た目 | 残った（悪化） | Markdown の切り替えで3つ目の形が増えた |
| L10 | Diff の斜線 | 残った | `task-working-dark-1440` |
| N46・N67・N76・N88 | Workspace へ移った直後の偽の空 | 残った | 120〜800ms で木が空・「変更はありません」・Merge（800ms までは「main へ」も無い）が押せる・`aria-busy` なし・骨組み 0。Terminal は「Terminal がありません。帯の ＋ で追加できます」（`i-ws-load-120ms`〜`-3000ms-light-1440`） |
| N47 | ホームの C で浮く入力欄 | 残った | `i-c-home-light-1440` |
| N48 | Base branch の書き方 | 残った | ホーム「Base branch main」、浮く入力欄「main」。浮く入力欄は「Agent 3 / 4」（ホームは「… 実行中」） |
| N53・N82 | 停止の出力・文の重なり | 残った | 上の表。要対応も見出しの札・下の行・帯の3回のまま |
| N54 | Discard 済みの Diff の一覧の地 | 残った | — |
| N56 | 閉じた後のフォーカス | 直った | 確認ダイアログも押したボタンへ戻る |
| N57 | Agents の並び・未導入が開く | 残った | Claude Code・Gemini CLI・Aider（開く）・Codex CLI・Ollama（開く）（`settings-agents-dark-1440`） |
| N58 | 1024 で `[` が本文を押す | 確かめられず | 今回は操作していない |
| N59 | Settings の説明が実装の説明 | 一部 | バッククォートは消えた。「−・＋ か ↑↓ で変えるとすぐ保存します。直接入れた数は範囲内に収めて…」は残る |
| N60 | Stats の期間の表記 | 残った | 期間の箱は「すべて」だけで clock の印なし（設計は「過去 30 日」が初期値） |
| N62 | CSS に2つの配色 | 残った | — |
| N63 | 絞り込み0件 | 残った | — |
| N64 | 「…」のメニュー | 残った | 区切り 0・キーの表示 0。作業中でも「Agent を停止」が灰色で、title も無い（`i-menu-working-dark-1440`） |
| N65・N66・N74・N93 | 一覧の細部 | 残った | Workspaces の見出し x=264・表 x=252、状態の列が 2px 上（`z-workspaces-rows-*`） |
| N68 | 確認に Workspace の ID | 直った | 「Workspace（ブランチ demo/demo-02）と、…」 |
| N69 | 変更 0 で Merge が押せる | 直った | 上の表。競合は N104 |
| N75 | 競合の左右と帯が逆 | 一部 | 中身は1枚の表示になった。帯の文言が合わない（N96） |
| N77 | 浮く入力欄の Base branch が切れる | 直った | 1440・1024 とも「main」が見える（`z-compose-light`） |
| N78・N20 | 同じファイルの状態が画面で違う | 残った | 競合の demo-01: タスク画面「U 競合」、Workspace「新規」。demo-02: タスク画面「M 変更」、Workspace「新規」（`z-ws-changes-*`） |
| N79・N6 | 1024 で Diff が 9 行・Terminal の空き | 残った | `task-attention-light-1024`（Diff y=165〜340） |
| N80 | Workspaces の行を押しても開かない | 残った | — |
| N81・N71 | キー表 | 一部 | 上の表。キーの見た目は1種類になった。「この画面」と「どこでも」で説明の列の左端が 9px ずれる（x=583 と 574） |
| N83 | Diff の `+`・`−` が行番号に付く | 残った | `z-diff-*` |
| N84 | 検証失敗のまま取り込んで緑の「完了」 | 残った | 検証の出力は今も「demo」1語（`task-done-failed-dark-1440`） |
| N86・N87・N89 | 選択の箱の枠・メニューの輪・ダークの線 | 残った | — |
| N91 | 左の「要対応 3」に競合・入力待ち | 一部 | 解消済みの競合は今「入力待ち」の印で要対応に入る（ホームでは「停止」の群）（`i-after-fix-home-light-1440`） |
| N92 | Terminal の先頭に反転した「%」 | 残った | `i-md-split-dark-1024`・`ws-task-light-1024` |
| N94 | ⌘K のキー表示 | 残った | — |
| 18・19 | 一覧の理由が長文・「$0.925」 | 残った | — |
| N70 | 同じトーストが重なる | 確かめられず | 今回出たトーストは「保存しました」1件だけ |

## 新しい指摘

番号は前回から続けて N95〜。重さ: **S1** 使えない・誤解させる／**S2** プロの水準を明らかに下回る／**S3** 目に付く仕上げの粗さ／**S4** 細部。

### S1

**N95. 「Workspace で直す」を押すと、競合の印が残ったまま「解消済み」になる**
- 再現: `/tasks/demo-01`（競合）で「Workspace で直す」を押す → Workspace（`?file=src/router.ts`）が開く。Editor には `<<<<<<< HEAD`〜`>>>>>>> demo-01` が残る。タスク画面へ戻ると帯「解消済み · もう一度 Merge できます」と「Agent が停止しています」、見出しの札は「停止」、左の一覧は `A`（新規）。ホームでは「停止」の群に「解消済み · もう一度 Merge」（赤）、左の欄では入力待ちの印（`i-conflict-fix-in-ws-light-1440`・`i-after-fix-task-light-1440`・`i-after-fix-home-light-1440`）
- 何が悪いか: 解消の判定が「未マージの index が無く MERGE_HEAD も無い」だけで、ファイルの中身を見ていない（`unresolvedConflicts`）。見本では競合の印がふつうの中身として Commit されているので、直す前から「解消済み」になる。実データでも、印を残したまま `git add` すると同じになる。その状態で「もう一度 Merge」を押すと、`<<<<<<<` が main に入る
- 直し方: 判定に「変わったファイルに `^<{7} `・`^={7}$`・`^>{7} ` の行が無いこと」を足す（`git diff --check <base>...HEAD` か、変わったファイルを読んで数える）。残っていれば「競合の印が 2 ファイルに残っています」の帯（`--status-conflict`）とファイル名、「もう一度 Merge」は `disabled`・title にその文。状態の名前は1つにする（ホーム・左の欄・見出しとも「競合 · 解消済み」か「競合」）。e2e に「印が残るファイルがあるとき解消済みにならない」を足す（実データでは確かめていない）
- 優先度: 最優先

**N96. 競合の Diff は1枚なのに、帯が「左 main 側 · 右 タスク側」、色は足した行の緑**
- 再現: `/tasks/demo-01`（`z-conflict-dark`・`task-conflict-light-1024`）。Diff の帯「app.ts 競合 +5 −0 競合 · 左 main 側 · 右 タスク側」。本文は1枚で、6 行すべて緑（足した行の色）
- 何が悪いか: 帯が教える左右が画面に無い。競合の両側を「足した行」と見せる。VS Code は「Current Change（自分の側）」「Incoming Change（取り込む側）」を見出しと別の色で示し、各塊の上に「Accept Current / Accept Incoming / Accept Both / Compare」を出す
- 直し方: 競合のファイルは Diff Editor を使わず、Monaco の1枚の表示に `merge.*` の装飾を付ける（`<<<<<<<`〜`=======` を `--status-conflict` の 10%＋見出しの行に「main 側」、`=======`〜`>>>>>>>` を `--accent` の 8%＋「タスク側（demo/demo-01）」）。帯の文言は「競合 · 2 か所」にし、左右の言葉を消す。`+5 −0` は競合のファイルでは出さない。Workspace で開いたときも同じ装飾と、塊の上に「main 側を使う」「タスク側を使う」「両方」（ghost sm）を出す
- 優先度: 最優先

**N97. Workspace の塊の「取り消す」が確認なしで実行される**
- 再現: 変更のある Workspace（demo-05 で README に1行足した）の「未 Stage の変更」欄で「取り消す」を押す → ダイアログもトーストも出ず、ファイルが元に戻る。フォーカスは `<body>`。右の欄は「変更 0」なのに「Base との差 1 · README.md 変更」が残る（`i-confirm-hunk-light-1440`）
- 何が悪いか: 保存した編集を元に戻せない形で消す。設計 7.15 は「この変更を取り消しますか ／ {ファイル} の {行} の変更を、最後の Commit の状態に戻します。元に戻せません。 ／ キャンセル・取り消す（danger-solid）」の確認を決めている。VS Code の Discard Changes も確認を出す
- 直し方: `ConfirmDialog` を通す（初めのフォーカスはキャンセル）。取り消したら変更と Base との差を取り直し、トースト「{ファイル} の変更を取り消しました」。e2e に「取り消すで確認が出る・キャンセルで中身が変わらない」を足す
- 優先度: 最優先

**N98. Markdown のコードの塊が、表示を切り替えると1行につながる**
- 再現: Workspace で README.md を開き、ソースでコードの塊（` ```ts ` ＋2行）を書く → プレビューでは2行。並べる → もう一度プレビューにすると `const a = 1;const b = 2;` の1行（`<br>` が消える）（`i-md-rich-preview-dark-1440`・`i-md-rich-split-light-1440`）
- 何が悪いか: 書いた中身と違うものを見せる。2回目の色付けで、行の区切りが落ちている（1回目と2回目で `mtk` の class も違う）
- 直し方: コードの色付けを、行ごとに `monaco.editor.colorizeElement` ではなく `tokenize` の結果から `<span>` を作り、行の間に `\n` を入れて `white-space: pre` の中で出す。表示を切り替えるたびに作り直さず、中身が変わったときだけ作る。単体テストに「2回描いても行の数が同じ」を足す
- 優先度: 高

### S2

**N99. Commit メッセージの「94/72」が文字に重なる・日本語の件名で警告が出ない**
- 再現: Workspace の Commit 欄で英語 94 字の件名（`z-commit-72-dark-1440`）。数は textarea の右下に絶対配置で、3行目の「networks」の上に乗る。日本語 68 字の件名（表示幅 136）では数が出ない
- 直し方: 数は textarea の外、下の行の右（12px `--text-tertiary`、超えたら `--status-attention`）に置き、textarea の中に重ねない。数えるのは表示幅（全角を 2）で、目安は 72 桁（日本語で 36 字）。表記は「件名 94 / 72 桁」
- 優先度: 高

**N100. 費用が画面で食い違う（定額なのに一覧・タスク画面・左下が費用を出す）**
- 再現: 見本のタスクは 59 件すべて `billing: subscription`。Stats は全組み合わせに「定額」の札、費用「—」、上の数字は「API 換算の合計（参考）≈$0.55 · 費用に含めない」。一方、ホームの一覧の「費用」列は $0.18・$0.46…、タスク画面の「費用 $0.18 途中」、左下は「今日 $9.93 ／ 定額 ≈$0.55」。さらに Stats の「API 換算」列は 5 組み合わせのうち claude-max だけ $0.55 で、ほかは「—」（`i-stats-all-bottom-light-1440`・`home-light-1440`）
- 何が悪いか: 使った人は「今日 $9.93 払った」と読む。Stats だけが「費用に含めない」と言う
- 直し方: 費用の出し方を1つの関数（`costView(task)` → `{ kind: 'api', usd } | { kind: 'subscription', apiEquivalentUsd }`）にまとめ、一覧・タスク画面・左下・Stats で同じものを使う。定額のタスクは一覧の列を「≈$0.18」（`--text-tertiary`、title「定額。API で払った場合の目安」）、タスク画面は「費用 定額（API 換算 ≈$0.18）」、左下は「今日 $0.00 · 定額 ≈$9.93」。Stats の「API 換算」列は定額の全組み合わせに値を出す
- 優先度: 高

**N101. Agent を起動のダイアログ: モデルが選べない・↑↓ が効かない・どこで起動するか書いていない**
- 再現: Workspace の「Agent を起動」（`i-launch-main-light-1440`・`z-launch-main-dark`）。Agent は5行（各 32px・頭文字の色つき四角）、モデルの選択なし。5行とも `tabindex=0` で、Tab で5回止まり、↑↓ で選べない。「最初の指示」の textarea にリサイズの印。リポジトリ本体（main）で起動するときも注意が無い
- 直し方: Agent の一覧は New task と同じ `AgentModelList`（Agent · モデル、未導入は灰＋「Settings で入れる」）。radiogroup は今選んでいる1つだけ `tabindex=0`、↑↓ で移る。見出しの下に「demo-repo · main で起動します（タスクにはならず Stats に数えません）」（12px `--text-secondary`）、main のときは `--status-attention` の印つき。textarea は `resize: none`、最小 3 行・最大 8 行で伸ばす。頭文字の四角はやめ、ほかの画面と同じ bot の印＋名前
- 優先度: 高

**N102. Stats の図で、名前と点の対応が分からない**
- 再現: `/stats?kind=all`（`z-stats-chart-all-dark`）。Codex（197,700・83%）の点のすぐ左上に「Gemini CLI · gemini-2.5-pro 12件」、すぐ下に「Codex CLI · gpt-5 12件」。Gemini（229,444・82%）の点からは短い線が上へ出るが、その先に名前が無い。80% の基準線が「Codex CLI · gpt-5」の文字を横切る。`/stats`（不具合修正）では claude-max の点から右下へ線が出て、名前は左にある（`z-stats-chart-bug-*`）
- 直し方: 名前を置く位置は「点の右 8px → 左 8px → 上 → 下」の順で、点に一番近い名前がその点のものになるように決める（ほかの点の 24px 以内に入る位置は使わない）。線を引くときは名前の端から点まで。基準線と文字が重なるときは文字の下に地 `--bg-elevated` を敷く。入らない名前は凡例の下に「Gemini CLI · gemini-2.5-pro（229,444・82%）」の表で出す
- 優先度: 高

**N103. Commit 欄が狭く、件名と本文の区別が無い。「未 Stage の変更」欄が素の diff**
- 再現: 1440 で Commit の textarea は幅 235px、13px。件名が 17 字ごとに折り返す。変更があると Editor の下に「未 Stage の変更」欄（`@@ -1 +1,4 @@`、`+` だけの行、`\ No newline at end of file`、色・行番号なし）（`i-commit-multi-light-1440`）。下書きは「README の導入手順を更新 ／ README の導入手順を更新。関連するテストも確認してください。」で、本文がタスクの指示の写し
- 比べた相手: GitHub Desktop は Summary（1行）と Description（複数行）の2つの欄、VS Code は1つの欄だが Source Control の幅を広げられ、Diff は Editor で色つき
- 直し方: 1行目（件名）を太さ 500、2行目を空けて本文とする見た目にする（textarea の上に重ねた `pre` で1行目だけ太くする、または件名 `input`＋本文 `textarea` の2つ。どちらでも ⌘↵ で Commit）。変更の欄の幅は 300px（設計 3.1）にし、境目でドラッグできるように。「未 Stage の変更」欄はやめ、行を押すと Editor に Diff を開き、塊の見出しの行に「Stage」「取り消す」（設計 9.9）。下書きの本文は「変えたファイル: src/settings.ts、tests/settings.test.ts」とファイルの一覧にする
- 優先度: 高

**N104. 競合が残る Merge の確認に、競合のことが書かれない**
- 再現: 競合の Workspace（demo-01）の「main へ Merge」、タスク画面の「もう一度 Merge」→ どちらも「検証を実行せずに Merge しますか ／ 検証コマンド npm test はまだ実行していません。Merge すると、2 ファイルの変更が main に入ります。」（`z-confirm-ws-merge-*`・`z-confirm-remerge-*`）。Workspace の確認は最初のフォーカスが「早送り」
- 直し方: 競合の印が残る間は Merge を `disabled`（N95）。解消した後の確認は、見出し「競合を直した変更を Merge しますか」、本文に直したファイルの数。初めのフォーカスはキャンセル（7.16）。「早送り／マージコミット」は Git の言葉のまま「Fast-forward／Merge commit」にし（技術用語は無理に訳さない）、選んだ方の説明を下に 12px で
- 優先度: 高

**N105. Settings と Workspaces の一覧で `?` がホームの中身・Settings › キーと `?` の表の形が違う**
- 再現: `/settings/general`・`/workspaces` で `?`（`i-keyhelp-settings-light-1440`・`i-keyhelp-workspaces-light-1440`）。Settings › キーは 13 行の1枚の表（行 60px、画面の区別なし）、`?` は「この画面／どこでも」の2段（`settings-keys-light-1440`）
- 直し方: Settings は「この画面」を出さない（「この画面だけで効くキーはありません」・Stats と同じ）。Workspaces は N80 で J/K・↵ を効かせてから載せる。Settings › キーは `?` と同じ `ShortcutTable` で「画面」の列（Tasks・タスク・Workspace・どこでも）を足し、行は 36px。G T／G S／G W・`[`・⌘↵・F2・⌘\ を両方に足す
- 優先度: 中

**N106. 作業中のタスクで「Agent を停止」が押せず、理由が出ない**
- 再現: `/tasks/demo-04`（作業中）の「…」→「Agent を停止」が灰色、title なし（`i-menu-working-dark-1440`）。Terminal の帯にも停止のボタンが無い
- 何が悪いか: 見本で止められない作りなら、そう書かないと壊れて見える。Cursor・VS Code の Chat は作業中に停止のボタンを入力欄の横に出す
- 直し方: Terminal の帯の右に「停止」（ghost sm・square の印・title「Agent を停止 ⌘.」）を出し、メニューと同じ確認を通す。見本で止められないときは title「見本データでは止められません」（確認ダイアログは見本で確かめられず）
- 優先度: 中

### S3

**N107. 1024 の Workspace で Editor が約 450px** — `i-md-split-dark-1024`。木 240＋変更 260 で、並べるの各面が約 225px。1200px 未満では木を 200px、変更の欄を畳める（`[` と同じ扱いで右の欄に「変更 2」の縦の帯）にする
**N108. Markdown のプレビューの細部** — `i-md-rich-preview-*`。詰めて書いた番号つきの一覧が 1 行 34px 空く（GitHub は 24px 前後）。`pre` が `monospace` 14px、中の `code` は SF Mono 11.9px で書体が2つ。表の見出しが中央、本文が左。タスクの印が素のチェックボックス（ライトで薄い灰）。`li + li { margin-top: 4px }`・`li > p { margin: 0 }`、`pre` に `font: 12px/1.6 var(--font-mono)`、`th { text-align: left }`（`align` 指定があればそれ）
**N109. 解消済みの競合でタスク画面に帯が2段** — `i-after-fix-task-light-1440`。「解消済み · もう一度 Merge できます」（44px）と「Agent が停止しています」（44px）。1本の帯（解消済みの印＋文＋右に「もう一度 Merge」）にまとめ、Agent の停止は Terminal の帯の印だけ
**N110. 英語と訳語が混ざる** — 「Stage 済みの 1 file を Commit します」（設計は「1 ファイル」）、「Create PR」（設計は「PR を作る」）、「早送り／マージコミット」（N104）、Settings › Agents の「claude · subscription」（ほかの画面は「定額」）、「Unstage」と「Stage から外す」。`docs/design/design-spec.md` 11 の表に足して1か所から出す
**N111. 浮く入力欄の見出しでリポジトリ名に git-branch の印** — `z-compose-light`。「New task ⎇ demo-repo」。リポジトリは `folder-git-2`（左上のリポジトリ切り替えと同じ）にする
**N112. 「保存しました」のトーストが「main へ Merge」の上に重なる** — `i-commit-changed-light-1440`。Workspace の画面ではトーストを Terminal の帯の上（右の欄より左）に出すか、右下から 320px 左へずらす
**N113. 1024 の Stats で上の数字の補足が切れる** — `stats-dark-1024`。「重み付き · cache_read は 0.1 倍」が右端で切れる。5区画は 1200px 未満で 3＋2 の2段に。図の左に約 220px の空き（縦軸の文字の外の余白）があるので、図の左の余白を 56px に

### S4

**N114. 「Workspace の空」の文が場所を指すだけ** — 「Agent の起動は下の帯、最近の変更は右の欄から」。ボタンにする（「Agent を起動」「変更を見る（2）」）か消す
**N115. 未知の種類の Stats で ID がそのまま** — `/stats?kind=feature` で「featureの実績はありません」（`i-stats-feat-light-1440`）。表示名を引けないときは「この種類の実績はありません」＋「すべてを見る」
**N116. `?` の表で説明の列の左端が2段でずれる** — `i-keyhelp-ws-dark-1440`。キーの列を `grid-template-columns: 64px 1fr` で両段そろえる

## 画面ごとの「道具として足りるか」（VS Code・GitHub Desktop と比べて）

| 画面 | 足りる所 | 足りない所 | 判定 |
|---|---|---|---|
| Workspace（ファイル・Editor・Terminal） | 木・タブ・⌘P・⌘⇧F・分割・Terminal の追加。保存のトースト | 移った直後の偽の空（N76）。1024 で Editor が狭い（N107）。競合の解決の操作が無い（N96）。塊の操作が Editor でなく下の欄（N103） | VS Code の半分ほど。読むには足りるが、直す道具としては足りない |
| Commit メッセージ欄 | 複数行・下書き・72 字の数・押せない理由・⌘↵ | 数が文字に重なる・日本語の幅（N99）、件名と本文の区別・幅（N103）、Amend・Commit して Push が無い | GitHub Desktop の Summary／Description に届かない |
| Markdown のプレビュー | 3つの表示・無害化・リンク・表・タスクの印 | コードの改行が消える（N98）、詰めた一覧の間・書体（N108）、並べたときのスクロールの同期は見出し単位 | VS Code の Preview に近いが、N98 は使えない水準 |
| 競合の画面と Diff | 帯に「Workspace で直す」「Agent に直させる」 | 帯の左右が合わない（N96）、開いただけで解消済み（N95）、Merge の確認に競合が無い（N104） | VS Code の Merge Editor・GitHub の競合の画面に届かない。最優先 |
| Merge・Discard・停止の確認 | 問いの見出し・結果だけの本文・キャンセルが初め・Esc でボタンへ戻る | 塊の取り消しに確認が無い（N97）、停止が押せない（N106）、Workspace の Merge の初めのフォーカス（N104） | GitHub Desktop と同じ水準まであと一歩 |
| Agent を起動 | 見出し・キー・最初の指示が任意 | モデル・起動する場所・↑↓（N101） | Cursor の Agent の起動に届かない |
| `?` のキー表 | 画面ごとの2段 | Settings・Workspaces が違う中身、抜けたキー（N105） | VS Code の Keyboard Shortcuts（探せる・変えられる）には届かない。読むだけの表としては足りる |
| 浮く入力欄（C） | Base branch が切れない、⌘⇧↵・Esc の案内 | ホームでも浮く（N47）、見出しの印（N111） | 足りる |
| Settings | 区分・トグル・stepper・Agents の導入手順のコピーと実行 | 説明が実装の言葉（N59）、Agents の並び（N57）、キーの区分が `?` と違う（N105）、検証コマンドの設定の行が無い（「タスクの種類と検証」の見出しの下に種類と上限だけ） | VS Code の Settings の検索が無いが、項目が少ないので足りる |
| Stats | 定額と API 換算の分け方・凡例・下の表 | 費用の食い違い（N100）、名前と点（N102）、推奨の表が2つ、1024 の切れ（N113）、期間の初期値（N60） | 判断に使うには N100 を直す必要がある |

## 直す順番（上位10件）

1. **N95・N96・N104 競合を事実どおりに**（解消の判定にファイルの中の競合の印を足す、印が残る間は Merge を `disabled`、1枚の表示に `merge.*` の装飾と「main 側を使う／タスク側を使う／両方」、帯から左右の言葉を消す、Merge の確認に競合を書く・初めのフォーカスはキャンセル）— `r7/i-after-fix-task-light-1440.png`・`r7/z-conflict-dark.png`・`r7/z-confirm-ws-merge-light.png`
2. **N97 塊の取り消しに確認**（`ConfirmDialog` を通す、取り消した後に変更と Base との差を取り直す、トースト）— `r7/i-confirm-hunk-light-1440.png`
3. **N100 費用の出し方を1つに**（`costView(task)` を一覧・タスク画面・左下・Stats で使う、定額は「≈$」と API 換算の言葉、Stats の API 換算を全組み合わせに）— `r7/i-stats-all-bottom-light-1440.png`・`r7/home-light-1440.png`
4. **N76・N46・N88 Workspace の読み込み中**（木・変更・Terminal・Merge の場所に骨組み、Merge は `disabled`・`aria-busy`、「変更はありません」「Terminal がありません」は届いて 0 のときだけ）— `r7/i-ws-load-300ms-light-1440.png`
5. **N98 Markdown のコードの改行**（行ごとの `tokenize` から作る、中身が変わったときだけ作り直す）— `r7/i-md-rich-preview-dark-1440.png`
6. **N99・N103 Commit 欄**（数は欄の外、表示幅で数える、件名と本文の区別、変更の欄 300px、「未 Stage の変更」欄をやめて塊の操作を Editor の Diff へ、素のチェックボックスをやめる）— `r7/z-commit-72-dark-1440.png`・`r7/i-commit-multi-light-1440.png`
7. **N78・N20 変更の状態の表記を1か所に**（両画面で `changedEntries.status`、M→変更・A→新規・D→削除・U→競合）— `r7/z-ws-changes-light.png`
8. **N101・N106 Agent の起動と停止**（起動はモデルまで選べて ↑↓、起動する場所を書く、停止は Terminal の帯にボタンと理由）— `r7/i-launch-main-light-1440.png`・`r7/i-menu-working-dark-1440.png`
9. **N102・N113・N60 Stats の図と幅**（名前は点に一番近い位置・基準線の上は地を敷く、1024 で 3＋2 の2段、期間の初期値「過去 30 日」、推奨の表を1つに）— `r7/z-stats-chart-all-dark.png`・`r7/stats-dark-1024.png`
10. **N105・N81・N85・L8 キー表と区切りボタン**（Settings・Workspaces の中身、Settings › キーを `ShortcutTable` に、区切りボタンを1つの形にして Markdown の切り替え・Merge の方式・外観に使う）— `r7/i-keyhelp-settings-light-1440.png`・`r7/i-md-rich-split-light-1440.png`

## 数えたもの・測った値

- 横スクロール: 1024・1440 × ライト・ダークの 17 画面（68 枚）と Workspace 4 種（16 枚）で 0
- `data-theme` が OS の設定どおり: 68 枚すべて一致
- console error・pageerror: `/stats?kind=feature`（存在しない種類）で 400 が2件。ほかは 0
- Workspace へ移った直後: 120・300・800ms で骨組み 0・Merge `enabled`・`aria-busy` なし。1500ms で「Base との差 1 · search.ts 新規」が届く
- Agent を起動: Tab の順は 最初の指示 → キャンセル → 起動 → Agent 5 行（各行で止まる）。↓ を押しても選択は変わらない
- Commit 欄: 1440 で textarea 235×78px（2 行）→ 本文を足すと 158px。13px/20px。72 字の数は 60 字では出ず、94 字で「94/72」（ライト #ad4608・ダーク #f2884b）。日本語 68 字では出ない
- 確認ダイアログ: 出せたのは 4 種（Discard・Merge・もう一度 Merge・Workspace の Merge）。塊の取り消しは確認が出ない（N97）、Agent の停止は押せない（N106）。初めのフォーカスはキャンセル 3／「早送り」1。Esc の後、押したボタンへ戻る 4／4
- `?` の表: 6 画面のうち中身が画面に合うのは 4（ホーム・タスク・Workspace・Stats）。Settings・Workspaces はホームと同じ
- Markdown のプレビュー: `<script>` 0・`<img onerror>` 0。本文 14px/22.4px、h1 28px、h2 21px、h3 17.5px、`code` 11.9px、`pre` の書体 `monospace`

対比（ライトは白地＝`--bg-canvas`、ダークは `--bg-canvas` #131417）: 前回の表から値の変わった組み合わせは無い（配色の変更が無いため）。今回足したもの:

| 組み合わせ | ライト | ダーク | 判定 |
|---|---|---|---|
| 72 字の数 / textarea の地（#ffffff・#1a1b1f） | #ad4608 5.74:1 | #f2884b 6.88:1 | 読めるが、文字に重なる（N99） |
| Stats の基準線 / 名前の文字 | 重なる | 重なる | 地を敷く（N102） |

## 撮った画像（`r7/`）

- 素の画面（`-light-`・`-dark-` × `1024`・`1440`）: `home`・`compose`・`task-attention`（demo-02）・`task-waiting`（demo-03）・`task-working`（demo-04）・`task-stopped`（demo-05）・`task-conflict`（demo-01）・`task-done`（demo-06）・`task-done-failed`（demo-08）・`task-discarded`（demo-10）・`stats`・`workspaces`・`settings-{general,agents,tasks,config,keys}`・`ws-{task,main,conflict,stopped}`
- 操作（`i-*`）: Agent を起動（`i-launch-*`）、Commit 欄（`i-commit-{changed,staged,draft,long,multi,72}-*`）、Markdown（`i-md-{default,source,preview,split}-*`・`i-md-rich-{split,preview,source}-*`）、確認（`i-confirm-{discard,merge,remerge,ws-merge}-*`、`i-confirm-hunk-light-1440` は確認が出なかったときの画面、`i-confirm-stop-*`・`i-confirm-ws-delete-*` はダイアログが出ず「…」のメニューのまま）、メニュー（`i-menu-working-*`・`i-menu-wsmain-*`）、`?`（`i-keyhelp-{home,task,ws,stats,settings,workspaces}-*`）、C（`i-c-{home,task,ws,stats,settings,workspaces}-*`）、Workspace へ移った直後（`i-ws-load-{120,300,800,1500,3000}ms-light-1440`）、競合を直す流れ（`i-conflict-fix-in-ws-light-1440`・`i-after-fix-{task,home}-light-1440`）、Stats（`i-stats-{all,def,feat}[-bottom]-*`）
- 拡大（`z-*`、2倍）: Stats の図（すべて・不具合修正）と上の数字、競合の帯と Diff、Diff、浮く入力欄、ホームの入力欄、Workspace の変更の欄、Workspaces の行、確認ダイアログ4種、Commit 欄（72 字・日本語）、Agent を起動の一覧

確かめられなかったもの: Agent の停止の確認（見本で「Agent を停止」が押せない）、保存していないタブを閉じる確認（タブの閉じるボタンを押せなかった）、空の Workspace の削除の確認（見本に該当なし）、実データでの競合の解消の判定（N95）、初回（使える Agent が0）・承認待ちの画面、開始した後の行とトースト、実データの xterm での ⌘J、WebKit、Electron の実機、ハイコントラスト（`prefers-contrast: more`）。
