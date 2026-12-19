# Lineup 画面レビュー 第6回（デザイン部・2026-12-19）

- 対象: main の `3f4cbf8`（第5版M T1〜T5・第5版N・Workspace 画面の作り直し `223da2d`・リポジトリ切り替え `0b91563` を含む）。ソースは変更していない
- 見た画面: 見本データの開発サーバ（ポート 4330。起動 02:00:42 は最後のコミット 02:00:35 より後）。1024×700 と 1440×900（細部は deviceScaleFactor 2 で切り抜き）。playwright-core＋Chrome（channel chrome・headless）。外観は `colorScheme` で light / dark。Mac アプリの見た目は Electron の UA と、`lineupElectron`（`listRepos`・`openRepo`）の代わりを `addInitScript` で入れて確かめた
- 正とするもの: 設計 v3（`docs/design/design-spec.md`）、前回 `review-r5.md`、対応表 `review-r5-fixes.md`・`docs/eval/review-r11-fixes.md`
- 比べた相手: Linear・Raycast・Cursor・Vercel ダッシュボード・GitHub（ライトとダーク。2026-12 時点）
- 画像: `r6/`（189 枚）。素の画面は `{画面}-{light|dark}-{幅}.png`（20 画面×4＝80 枚）、操作は `i-*`、拡大は `z-*`
- サーバ・データ: 4330 のサーバは止めていない。確認ダイアログはすべて Esc で閉じ、Merge・Discard は実行していない。Workspace の Merge は押したが、そのとき何も起きなかった（N76）

## 総評: 73 点 / 100（前回 72 点から +1）

| 観点 | 配点 | 第1回 | 第2回 | 第3回 | 第4回 | 第5回 | 今回 | 理由（要点） |
|---|---|---|---|---|---|---|---|---|
| 視覚の一貫性 | 15 | 7 | 9 | 9 | 10 | 11 | 12 | **Workspace の画面が新しい見た目になった**（上の帯・ファイルの木・変更の欄・Terminal）。ライトの線（L1）と幕・影（L5）が直った。一方、区切りボタンが2種類（Settings の外観は離れたチップ3つ、Workspace の Merge の方式は青い下線つきの `seg-control`）、`?` のキー表のキーが白地と灰の塗りの2種類、Diff の `{}` が Monaco 既定の括弧の色（ダーク 金 `#ffd700`、ライト `#0431fa`） |
| 情報の優先順位 | 15 | 9 | 10 | 10 | 11 | 11 | 11 | 要対応のタスクは同じ文が3回（見出しの札「要対応」、下の行「Agent が確認画面で止まっています…」、帯「確認画面が出ています…」）。停止は今も帯に出力4行。**1024×700 では Diff が 9 行（高さ 175px）しか見えず、Terminal に 360px を取られ、そのうち約 190px が空き** |
| 操作の分かりやすさと手数 | 15 | 6 | 9 | 10 | 11 | 11 | 11 | Mac のリポジトリ切り替えは良い（↑↓・Esc でボタンへ戻る・⌘O 表示）。**Workspaces の一覧は行に乗ると地が変わるのに、押しても開かない**（開くのは名前とブランチの文字だけ。J/K・↵ も効かない）。ホームの C・`?compose=1` は今も浮く入力欄 |
| 状態の見え方 | 15 | 6 | 8 | 10 | 10 | 11 | 11 | 構文の色が付き、タスク画面の読み込み中に骨組みが出るようになった。一方、**競合の Diff の帯が「左 main 側 · 右 タスク側」なのに、左にタスクの変更、右に main 側の文が出る**（逆）。**Workspace へ移った直後 1.5〜3 秒、ファイルの木が空・変更の欄が「変更はありません」・Merge が押せる**（偽の空の状態）。同じファイルがタスク画面では「M 変更」、Workspace では「新規」 |
| フィードバック | 10 | 5 | 6 | 6 | 7 | 7 | 7 | 上の偽の空の状態で Merge を押すと何も起きない（ダイアログもトーストも出ず、フォーカスがボタンに残るだけ）。確認ダイアログを閉じた後のフォーカスは今も `<body>` |
| キーボード・フォーカス・a11y | 15 | 7 | 8 | 8 | 9 | 10 | 10 | ライトの乗った行と選んだ行の差は 1.12:1 になった（前回 1.04）。選択の箱を押して開いたときの青い輪が消えた（N72 直った）。**`?` のキー表はホームと Workspace の2種類だけで、タスク画面・Stats でもホームのキー（J/K 移動・↵ 開く・C・/）を出す**。ダークの `--border-control` #5a5e66 は地に 2.83:1 で 3:1 に足りない。ダークの乗った行と選んだ行は 1.09:1 のまま |
| 文言・仕上げ・幅 | 15 | 10 | 10 | 9 | 10 | 11 | 11 | **1440 の浮く入力欄で Base branch が「ma」で切れる**（ボタン 48px、要る幅 87px）。Diff の `+`・`−` が行番号に付いて本文に食い込む（`3−// src`）。Settings の説明文・バッククォート、Workspaces の行の高さ・左端、「もっと見る」の位置は前回のまま |

テーマ別の印象（同じ物差しで）: **ダーク 72 点・ライト 73 点**（前回 ダーク 73・ライト 70）。ライトは L1・L2・L5・L7 の値が入り、Tasks の一覧・⌘K・メニュー・Settings の静止画は Linear・GitHub のライトに近づいた（80〜85 点）。逆にダークで目立つものが増えた: Diff の文字の地が行の地より 1.43:1 濃い2段（ライトは 1.17:1 まで下がった）、括弧が金色、操作の部品の輪郭が 3:1 未満、区分の乗る／選ぶが 1.09:1。比べた相手との距離は、Linear・Raycast を 95、Vercel 92、GitHub 88、Cursor 85 として、Workspace の画面は今回 70 点前後まで上がった（前回 55 点）。Diff を読む所はライト 70・ダーク 65 前後。

## CEO が直させた所（崩れていないか・ライトとダーク）

| 項目 | ダーク | ライト | 確かめたこと（画像） |
|---|---|---|---|
| ⌘K の幕と角 | 保たれている | **直った** | ライトの枠は `--border` #d5d9e0、影2層 `0 0 0 1px rgb(16 24 40/.04), 0 12px 32px rgb(16 24 40/.14)`、幕 .12（白が #e2e2e3）。角丸 8px、560×500（`i-cmdk-light-1440`） |
| 一覧の字下げ | 保たれている | 保たれている | 題名 x=322。「もっと見る」は x=286 のまま（N65） |
| 選択の箱の行の角・青い輪 | **直った** | **直った** | 押して開いても `:focus-visible` が付かない（`i-home-agentmenu-*`）。ただしダークでは選んでいる行に 1px の明るい枠が出る（N86） |
| Mac の窓のボタンと左上 | 保たれている | 保たれている | `.mac-app` で左 76px、ボタン 113×28、「demo-repo」75px が全部見える |
| リポジトリ切り替え（新） | 良い | 良い | 300×255 のメニュー、最近のリポジトリ4件（44px・名前と親フォルダの2行・長い名前は「…」）、「リポジトリを開く… ⌘O」。↑↓ で移り、Esc でボタンへ戻る。Web 単体では押せる見た目にしない（`i-mac-repo-menu-*`）。気になる所は N87 |
| トグル・数値の stepper | 保たれている | 保たれている | 32×18、116×32。Tab で 2px の輪（`i-settings-tab4-*`） |
| Settings › Agents の行と詳細 | 保たれている | 保たれている | 並び順と未導入が開く件は N57 のまま |
| 左下の Settings | 保たれている | 保たれている | 92×28、Settings 表示中は地 `--bg-active` |

## 開発側の対応表と画面が食い違う所

| 対応表の記述 | 画面で確かめたこと | 画像 |
|---|---|---|
| r5-fixes N67「左の欄は件数到着まで『Tasks 0』『Workspaces 0』を出さない」 | 件数は出なくなった。ただし Workspace を直接開いて 250ms では、左下に **「Agent 0 / 4 実行中」**（4本の棒が全部灰）が出る | `i-direct-ws-250ms-light-1440` |
| r5-fixes r4-#5「120ms で `.diff-skeleton` がある・パンくずと上の帯が消えない」 | `.diff-skeleton` と `.task-head` はある。しかし骨組みは**左の情報欄の位置**（x=252〜503）に出て、右の Diff・Terminal の場所は白いまま。250ms で状態の帯（74px）と Discard・Merge が後から入り、本文が下へずれる | `i-nav-task-120ms-light-1440` |
| r11-fixes FR-3「`?` のキー表を画面ごとの定義から生成（ホームに C・/・↵・⌘K）」 | ホームと Workspace は別の中身になった。タスク画面・Stats・Settings はホームと同じ中身（J/K 移動・↵ 開く・C・/）で、タスク画面で効く ⌘J・⌘↵ が無い。Workspace の表には ⌘K が無い | `i-keyhelp-task-light-1440`・`i-keyhelp-stats-*` |
| r11-fixes FR-9・FR-10 Workspace の Merge | main では Merge を出さない、は確かめた。一方、読み込み中に「Merge」が押せて、押しても何も起きない（N76）。停止（変更 0）の Workspace でも「main へ Merge」が押せる | `i-ws-load-800ms-light-1440`・`ws-25a42ae1c0ae-light-1440` |
| `appKeys.ts` の `composeTarget` の注記「ホームは入力欄へフォーカス」 | 関数は常に `'float'` を返す。ホームで C を押すと浮く入力欄が開く（N47 のまま） | `i-home-c-light-1440` |

## 第5回の指摘の判定

判定: **直った 6件**／**一部 11件**／**残った 21件**／確かめられず 1件（ライト L1〜L10、N67〜N74、前回の判定表で残った N46〜N66・9・N6・18・19・N20 の 39 件）。

| # | 指摘 | 判定 | 今の状態・残っていること |
|---|---|---|---|
| L1 | ライトの `--border-strong` が濃い | 直った | `--border-strong` #b8bec8（白に 1.87:1）、新しい `--border-control` #8c939e（3.10:1）。⌘K・選択の箱の枠は `--border` |
| L2 | ライトの乗る／選ぶが 1.04:1 | 一部 | ライトは `--bg-hover` #f3f4f6・`--bg-active` #e4e8ee で 1.12:1、選んだ行の文字が `--text-primary`。**ダークは 1.09:1 のままで、乗った区分の文字も `--text-primary` になり、選んだ区分と同じに見える**（`i-subnav-hover-dark-1440`） |
| L3 | ライトの Diff の緑が2段 | 一部 | ライトは文字の地 12% で 2段の差 1.17:1。**ダークは文字の地 18%（行の地 13%）で 1.43:1**。行全体が足された行でも文字の地が行末まで付く（`z-diff-dark`）。`renderLineHighlight` は消えた |
| L4 | 構文の色が無い | 一部 | キーワード・コメント・関数に色が付いた。**括弧の色付け（bracketPairColorization）が有効のままで、ダークの `{}` が金 #ffd700、ライトが #0431fa**。`;` の色がライト #000000・ダーク #dcdcdc で `--text-primary` でない（テーマの `editor.foreground` 未設定） |
| L5 | ライトの幕と影 | 直った | `--overlay` .32・`--overlay-soft` .12・影2層 |
| L6 | 帯・札の地がダークの色の直書き | 残った | `.band.attention` 等 4 行、`.fstat.*` 5 行が `rgb(242 136 75/.10)` など。停止の帯は今も色なし |
| L7 | ライトの要対応と入力待ちが近い | 一部 | `--status-waiting` #7a6300 で離れた。Stats の合格率の棒は今も状態の色（75%・67% が入力待ちの黄） |
| L8 | 外観の切り替えがチップ3つ | 残った | `.chip`＋`aria-pressed`、`role=radiogroup` なし。一方 Workspace には `.seg-control`（`role=radiogroup`）があり、同じ形の部品が2つの見た目になった（N85） |
| L9 | Workspace の画面が旧い見た目 | 直った | 9.9 の形（上の帯・木・変更・Terminal）。新しい指摘は N75〜N78 |
| L10 | Diff の斜線 | 残った | `diffEditor.diagonalFill` の地は透明になったが、斜線の模様は左右表示の空き側に全面で残る（`task-done-light-1440`） |
| N67 | 読み込み中が素の文字と偽の値 | 一部 | 上の表。加えて Workspace で開いたファイルは「読み込み中…」が余白なしで左上（x=480・y=108）に出る（`i-ws-file-dark-1440`） |
| N68 | 確認ダイアログに Workspace の ID | 残った | 「Workspace c8841c9c5a4b と、まだ Merge していない変更（2 ファイル）を削除します。」 |
| N69 | 変更 0 で Merge が押せる | 残った | タスク画面（demo-05）も Workspace（demo-05）も押せる |
| N70 | 同じトーストが重なる | 確かめられず | 今回の 189 枚でトースト 0 |
| N71 | キー表の中身とキーの見た目 | 一部 | ホームと Workspace は分かれた。ほかの画面はホームの中身、キーの見た目は2種類（J・K は白地 `--bg-canvas`、ほかは灰 #d5d9e0 の塗り）、「閉じる (Esc)」は素のボタンに四角い輪 |
| N72 | 押して開くと青い輪 | 直った | — |
| N73 | Settings › キーの「Settings」が太字 | 直った | どの行も 400。英字が太く見えるのは字体の違い |
| N74 | Workspaces の表の左端 | 残った | 見出し x=264、表 x=252 |
| N46 | 読み込み直後の偽の空 | 一部 | タスク画面は直った。Workspace に同じ問題が出た（N75） |
| N47 | ホームの C で浮く入力欄 | 残った | 上の表 |
| N48 | Base branch の書き方 | 残った | ホーム「Base branch main」、浮く入力欄は「ma…」で切れる（N77） |
| N50 | 左下の「Lineup」 | 残った | — |
| N52 | Monaco の配色 | 一部 | L3・L4 |
| N53 | 停止・競合の追加の指示・停止の出力 | 一部 | 停止の画面から追加の指示の欄が消えた。**競合では「Agent は動いていません」の下に「Agent に追加の指示を送る」が残る**。停止の帯は今も出力4行・128px・印が縦中央 |
| N54 | Discard 済みの Diff の一覧 | 残った | `src/export.ts` の行に `--bg-active` の地 |
| N56 | 閉じた後のフォーカス | 一部 | ⌘K・メニューは戻る。確認ダイアログ（Discard・Merge）は `<body>` |
| N57 | Agents の並び・未導入が開く | 残った | Claude Code・Gemini CLI・Aider（開く）・Codex CLI・Ollama（開く） |
| N58 | 1024 で `[` が本文を押す | 残った | 本文が x=240 に押され、経過・費用の列が切れる（`i-rail-open-light-1024`） |
| N59 | Settings の説明が実装の説明 | 残った | 「−・＋ か ↑↓ で変えるとすぐ保存します。直接入れた数は…」、`` `workbench.config.json` `` がそのまま |
| N60 | Stats の期間の表記 | 残った | 「7日 / 30日 / 90日 / すべて」 |
| N62 | CSS に2つの配色 | 一部 | 旧い名前（`--state-*`・`--bg`・`--text`・`--focus`・`--replace-*`）がライトの節にも残る。`styles.css` の `rgb(数字` 直書き 41 か所 |
| N63 | 絞り込み0件 | 残った | 列見出しの下に1行だけ。上の「すべて 57」も 57 のまま |
| N64 | 「…」のメニュー | 残った | 220px・区切り 0・F2 の表示なし・F2 で何も起きない |
| N65 | 「もっと見る」の位置 | 残った | x=286（題名 x=322） |
| N66 | Workspaces の行の高さ | 残った | 36.5px と 38.5px |
| 9・N23 | Workspace の画面 | 直った | L9 |
| N6 | Terminal の上の空き | 残った | 出力3行が下に寄り、上に約 190px の空き。1024×700 で特に重い（N79） |
| 18・19 | 一覧の理由が長文・「$0.925」 | 残った | 「確認画面が出ています。…」は 1440 でも題名と理由の両方が「…」で切れる。Stats「$0.925」 |
| N20 | Diff の一覧が `M`・`U` | 残った | 帯は「変更」「競合」の札、左の一覧は `M`・`U`、Workspace の変更の欄は「新規」（N78） |

## 新しい指摘

番号は前回から続けて N75〜。重さ: **S1** 使えない・誤解させる／**S2** プロの水準を明らかに下回る／**S3** 目に付く仕上げの粗さ／**S4** 細部。

### S1

**N75. 競合の Diff の左右（上下）と帯の説明が逆**
- 再現: `/tasks/demo-01`（`task-conflict-light-1440`・`-1024`）。帯は「競合 · 左 main 側 · 右 タスク側」（1024 では「上 main 側 · 下 タスク側」）。左（上）に「// ルーティングの見直し の変更」が赤（削除の色）で、右（下）に「// base 側の src/app.ts」が緑（追加の色）で出る
- 何が悪いか: 競合で一番大事な「どちらが自分の変更か」を逆に教える。さらに競合の両側を削除／追加の色で塗るので、「タスクの変更を消して main を足す」と読める
- 直し方: original（左・上）に Base branch（main）側の版、modified（右・下）にタスクのブランチ側の版を入れる（今は逆に入っている）。帯の文言はモデルの組み立てと同じ関数から作る（`conflictSideLabel(orientation)`）。競合のときは `diffEditor.removedTextBackground`・`insertedTextBackground` を使わず、両側とも `--status-conflict` の 10%（`color-mix(in srgb, var(--status-conflict) 10%, transparent)`）、左右の見出しに「main」「demo/demo-01」の札（等幅 12px）を付ける。e2e に「左の本文に main の版の文字列がある」を足す
- 優先度: 最優先

**N76. Workspace へ移った直後、ファイルの木が空・「変更はありません」・Merge が押せる（押しても何も起きない）**
- 再現: Workspaces の一覧で「検索結果のページ送りを追加」の名前を押し、120／300／800／1500ms で撮る（`i-ws-load-*-light-1440`）。1.5〜3 秒の間、木は「ファイル」の見出しだけ、右は「変更 0 ／ 変更はありません。ファイルを編集するとここに表示されます」、下に「Merge」（「main へ」なし）が押せる。押すとダイアログもトーストも出ず、フォーカスがボタンに残る。届くと「Base との差 1 ／ search.ts 新規」「main へ Merge」に変わる
- 何が悪いか: N46 と同じ「偽の空の状態」が新しい画面で再発した。押せるのに何も起きないボタンは、壊れていると思わせる
- 直し方: `WorkspaceSkeleton` を、届くまで木・変更の欄・Merge の場所に出す（木: 高さ 12px・幅 60〜140px の棒 5 本・行の間 14px、変更の欄: 同じ棒 3 本、Merge: `disabled`・`aria-busy="true"`）。「変更はありません」は changes が届いて 0 件だったときだけ。Merge は `changes == null` の間 `disabled`、title「読み込み中」
- 優先度: 最優先

### S2

**N77. 浮く入力欄（1440）で Base branch が「ma」で切れる**
- 再現: `/?compose=1`（`compose-light-1440`・`z-compose-base-light`）。ボタン幅 47.9px、中身 87px。「Agent 3 / 4 実行中」に幅を取られる。1024 では「Agent 3 / 4 実行中」が消えて「main」が出る
- 直し方: Base branch のボタンを `flex: none`（縮めない）、縮めるのは「Agent n / m 実行中」の方（`min-width: 0; overflow: hidden; text-overflow: ellipsis`、640px 未満の箱では隠す）。ホームの入力欄と同じ「Base branch main」の形にそろえる（N48）
- 優先度: 高

**N78. 同じファイルの状態が画面で違う（タスク「M 変更」・Workspace「新規」）**
- 再現: demo-02 の `src/settings.ts`。タスク画面の左の一覧 `M`、Diff の帯「変更」。Workspace の変更の欄「新規」（`workspace-task-light-1440`）。競合の demo-01 も、タスク画面は `U` 競合、Workspace は「新規」で競合の印が無い（`workspace-conflict-dark-1440`）
- 何が悪いか: Base との差の状態を `git diff --name-status <base>...HEAD` でなく、ファイルの有無か worktree の中だけで判定していると思われる。利用者は Merge してよいかを Workspace の欄で判断する
- 直し方: 両方の画面で同じ `changedEntries`（`status: 'M'|'A'|'D'|'R'|'U'`）を使い、表記は `changeLabel.ts` の1か所から（M→「変更」、A→「新規」、D→「削除」、U→「競合」）。左の一覧の `M`・`U` も同じ札にする（N20 と同時）
- 優先度: 高

**N79. 1024×700 のタスク画面で Diff が 9 行しか見えない**
- 再現: `task-attention-light-1024`。Diff の本文 y=165〜340（175px・9 行）、Terminal y=341〜700（359px）のうち出力 3 行と入力欄以外の約 190px が空き
- 何が悪いか: タスク画面で一番読むのは Diff。Cursor・GitHub は Diff を主にし、ログは折りたためる下の欄に置く
- 直し方: 縦の分け方を固定 50% でなく「Diff 62%・Terminal 38%」に、Terminal は最低 160px。Terminal の出力は上から詰めて表示（xterm の `rows` を高さから計算し、空きの行を上に作らない。デモの `DemoTerminal` は `justify-content: flex-start`）。境目は今の `pane-handle` でドラッグでき、高さを保存する
- 優先度: 高

**N80. Workspaces の一覧で、乗ると変わる行を押しても開かない**
- 再現: `/workspaces` で行の「状態」や「変更数」の所を押す（`i-ws-load-4000ms-light-1440`）。行の地は `--bg-hover` に変わり、`cursor: auto`。開くのは名前とブランチの `<a>` だけ。J/K・↵ も効かない（Tasks の一覧では効く）
- 直し方: 行全体を押せるようにする（`tr` に `onClick`、`cursor: pointer`、名前の `<a>` は残して中ボタン・⌘ クリックに対応）。Tasks と同じ `taskListState` の J/K・↵・選んだ行の左 2px の線を使う
- 優先度: 高

**N81. `?` のキー表がタスク画面・Stats でホームの中身**
- 再現: `/tasks/demo-02` で `?`（`i-keyhelp-task-light-1440`）。「J K 移動・↵ 開く・C 指示を書く・/ 絞り込み・⌘K・?・Esc」。タスク画面で J・↵・/ は何もしない。⌘J（Terminal で答える）・⌘↵（追加の指示を送る）が無い
- 直し方: `keyDefs.ts` の `help` に画面の種類を足す（`HOME`・`TASK`・`STATS`・`SETTINGS`・`WORKSPACE`・`GLOBAL`）。表は「この画面」と「どこでも」（⌘K・⌘,・?・Esc）の2段、見出し 12px `--text-tertiary`。キーはすべて `<Kbd>` の1種類（白地＋1px `--border`、ダークは `--bg-active` の地＋`--border`）。閉じるは見出しの右に ghost sm のアイコンボタン（lucide `X` 14px・`aria-label="閉じる"`）
- 優先度: 高

**N82. タスク画面の文が3回重なる（要対応・停止）**
- 再現: `/tasks/demo-02`（`task-attention-light-1440`）。見出しの札「要対応」、その下の行「Agent が確認画面で止まっています。Terminal で答えてから Merge します」（24px）、帯「確認画面が出ています。Terminal で答えてください」（44px）。停止（demo-05）は帯に出力 4 行（128px）と Terminal の「Agent は動いていません」
- 直し方: 下の行（Merge できない理由）は帯があるときは出さず、Merge ボタンの title に移す。帯は1行（44px）：印・理由・右にボタン。停止は帯に「Agent が終了コード 1 で止まりました」1行と「再開」「出力を見る」（Terminal へ ⌘J）、出力は Terminal にだけ出す
- 優先度: 中

### S3

**N83. Diff の `+`・`−` が行番号に付き、本文と間が無い** — `z-diff-dark`。「3−// src/login.ts」と読める。Monaco の `renderIndicators` の列は残し、`lineDecorationsWidth: 14`、行番号の右に 8px（`lineNumbersMinChars: 3` と `.line-numbers { padding-right: 8px }`）。文字の地が行全体のときは付けない（L3）
**N84. 検証に失敗したまま取り込んだタスクが緑の「完了」** — `/tasks/demo-08`（`task-done-failed-light-1440`）。見出しの札は緑の「完了」、Workspace「取り込み済み」、検証は「失敗」。一覧では検証の列に「失敗」が出るが、タスク画面の上では分からない。札を「完了 · 検証失敗」（印は `--status-stopped`）にし、検証の欄の出力（今は「demo」1語）を最後の 20 行まで出す
**N85. 区切りボタンが2つの見た目** — Settings › 外観はチップ3つ（4px 空き・`aria-pressed`）、Workspace の Merge の方式は `.seg-control`（選んだ方に下 2px の青い線）。両方を L8 の形（外枠 `--border`・角丸 `--radius-md`・高さ 28px・内側 2px、選んだ項目は地 `--bg-elevated`＋影 `0 1px 2px rgb(16 24 40/.08)`、ダークは `--bg-active`。下線なし）に統一し、`role="radiogroup"`・←→ で動かす。Merge の方式は選んだ方の説明（「履歴を一直線にする…」）を下に 12px `--text-tertiary` で出す（今は title だけ）
**N86. ダークで選択の箱の選んだ行に 1px の明るい枠** — `i-home-agentmenu-dark-1440`。輪は消えたが、選んだ行に枠が残りフォーカスの輪に見える。選んだ行は地 `--bg-active`＋左の ✓ だけにし、枠は付けない
**N87. リポジトリのメニューでキーで動かすと 2px の輪だけ** — `i-mac-repo-menu-kbd-dark-1440`。今いる行は地で示す（`[role=menuitem]:focus { background: var(--bg-active); outline: none }`。⌘K・「…」のメニューと同じ）。行の高さ 44px は 36px（名前 13px＋親フォルダ 11px・行間 1.2）に
**N88. Workspace で開いたファイルの「読み込み中…」が左上に余白なし** — `i-ws-file-dark-1440`（x=480・y=108）。エディタの場所に骨組み（N76 と同じ棒）を出し、文字は 400ms を超えたときだけ中央に `--text-tertiary`
**N89. ダークの `--border-control` が 3:1 未満** — #5a5e66 は `--bg-canvas` に 2.83:1。`#6b707a`（3.6:1）に。4.1 の表に測定比を書く
**N90. ダークの区分の乗る／選ぶ** — L2 のダーク側。`--bg-hover` #1a1c20・`--bg-active` #262930（差 1.15:1）、乗った区分の文字は `--text-secondary` のまま（`.subnav a:hover { color: var(--text-secondary) }`）

### S4

**N91. 左の欄の「要対応 3」に競合・入力待ちも入る** — 一覧の群は「要対応 1・競合 1・入力待ち 1」、左の欄は「要対応 3」（橙の札）。左の見出しを「あなたの番」にするか、一覧と同じ3つの印の数を並べる
**N92. Terminal の先頭に反転した「%」** — `z-term-glyph-dark-1024`。zsh の `PROMPT_EOL_MARK`。Terminal を起こすときの環境変数に `PROMPT_EOL_MARK=''` を入れる
**N93. Workspaces の状態の列が 2px 上にずれる** — `z-ws-row-light`。名前 y=128、状態の文字 y=126（印 14px と文字を `align-items: center` で並べた箱が 18px）。`.status { line-height: 16px }`
**N94. ⌘K の操作の行にキーの表示が New task だけ** — 「Settings を開く ⌘,」「キーの一覧 ?」も右に `<Kbd>` を出す

## 直す順番（上位10件）

1. **N75 競合の左右を正しく**（original＝Base branch の版、modified＝タスクのブランチ。帯の文言をモデルと同じ関数から。競合の地は `--status-conflict` 10%、左右に「main」「demo/demo-01」の札）
2. **N76・N88・N67 Workspace の読み込み中**（`WorkspaceSkeleton` を木・変更・Merge の場所へ。棒は高さ 12px・幅 60〜140px・行の間 14px。「変更はありません」は届いて 0 件のときだけ。読み込み中の Merge は `disabled`・`aria-busy`。左下の「Agent 0 / 4」も届くまで棒だけ）
3. **N78・N20 変更の状態の表記を1か所に**（`changedEntries.status` を両画面で使い、`changeLabel.ts` で M→変更・A→新規・D→削除・U→競合。`M`・`U` の1文字表記をやめる）
4. **L4・L3・N83 Diff を読める道具に**（`bracketPairColorization: { enabled: false }`、テーマの `editor.foreground`＝`--text-primary`、ダークの文字の地を 18%→10%（`#4cc38a1a`・`#f0717a1a`）、行全体が変わった行は文字の地を付けない、`lineDecorationsWidth: 14`、行番号の右 8px、斜線をやめ空き側は `--bg-app` の無地）
5. **N79・N6・N82 タスク画面の縦の配分**（Diff 62%・Terminal 38%・最低 160px、出力は上から、帯は1行、Merge できない理由は title へ、停止の出力は Terminal だけ）
6. **N77・N48・N47 New task の入力欄**（Base branch は縮めない、「Agent n/m 実行中」を縮める側に、表記は「Base branch main」でそろえる。ホームの C・`?compose=1` は上の入力欄へ（`composeTarget('home')` を `'inline'` に））
7. **N81・N71 キー表**（画面の種類ごと、「この画面」「どこでも」の2段、`<Kbd>` 1種類、閉じるはアイコンボタン）
8. **N80・N74・N66・N93 Workspaces の一覧**（行全体を押せる・J/K・↵、表の左の余白 24px、行の高さ 40px にそろえる、状態の列の行の高さ 16px）
9. **N85・L8・N89・N90 部品と段差**（区切りボタンを1つの形に、ダークの `--border-control` #6b707a、ダークの `--bg-hover` #1a1c20・`--bg-active` #262930、L6 の `color-mix` 化）
10. **N56・N68・N69・N84 ダイアログと Merge の条件**（確認を閉じたらフォーカスを押したボタンへ戻す、ID でなくブランチ名、変更 0 では Merge を `disabled`（タスク画面と Workspace の両方）、検証失敗のまま取り込んだら札に「検証失敗」）

## 数えたもの・測った値

- 横スクロール: 1024・1440 × ライト・ダークの 20 画面（80 枚）で 0。console error・pageerror 0。トースト 0
- `data-theme` が OS の設定どおり: 80 枚すべて一致
- `styles.css` の `rgb(数字` 直書き: 41 か所（変数の定義を含む）。`.band.*` 4 行・`.fstat.*` 5 行がダークの色
- 読み込み: タスク画面へ移って 60・120ms は `.diff-skeleton`・`.task-head` あり、帯・ボタン・Terminal なし。250ms で揃う。Workspace は 1.5〜3 秒の偽の空の状態（N76）
- ⌘J: 見本データのタスク画面では `.xterm-helper-textarea` が無いため、フォーカスが `<body>` のまま（実データの xterm では確かめていない）

対比（ライトは白地＝`--bg-canvas`、ダークは `--bg-canvas` #131417。半透明は地に重ねて測った）:

| 組み合わせ | ライト | ダーク | 判定 |
|---|---|---|---|
| `--bg-active` / `--bg-hover` | 1.12:1 | 1.09:1 | ライトは区別できる。ダークは足りない（N90） |
| `--border-strong` / 地 | 1.87:1 | 1.72:1 | 飾りの線として良い |
| `--border-control` / 地 | 3.10:1 | **2.83:1** | ダークは 3:1 未満（N89） |
| Diff 追加の文字の地 / 行の地 | 1.17:1 | **1.43:1** | ダークが2段に見える（L3） |
| 括弧の色 / 地 | #0431fa 7.43:1 | #ffd700 13.1:1 | 読めるが、構文の色の体系の外（L4） |
| `--text-tertiary` / キーの灰の塗り（#d5d9e0・#2a2c31） | 4.53:1 | 4.42:1 | AA ぎりぎり（N81 で白地に） |
| `--text-disabled` / `--bg-active` | 3.22:1 | 3.77:1 | 3:1 以上 |
| `--status-attention` / 帯の地 | 5.27:1 | — | AA。ただし地の色相はダークの値（L6） |
| フォーカスの輪 / 地 | 5.73:1 | 8.54:1 | 良い |
| 幕 .12 / .32 を白に重ねた色 | #e2e2e3 / #b2b3b4 | — | 良い（L5） |

## 撮った画像（`r6/`）

- 素の画面（`-light-`・`-dark-` × `1024`・`1440`）: `home`・`compose`・`task-attention`（demo-02）・`task-waiting`（demo-03）・`task-working`（demo-04）・`task-stopped`（demo-05）・`task-conflict`（demo-01）・`task-done`（demo-06）・`task-done-failed`（demo-08）・`task-discarded`（demo-10）・`stats`・`workspaces`・`workspace-task`・`workspace-main`・`workspace-conflict`・`settings-{general,agents,tasks,config,keys}`。ほかに `ws-{id}-light-1440`（Workspace を 5 秒待って）
- 操作（`i-*`）: ⌘K（開く・検索・0件）、`?`（ホーム・タスク・Workspace・Stats）、Mac のリポジトリ切り替え（乗る・開く・キーで移る・Esc 後）、移った直後（タスク 120・180ms、Stats・Workspaces 120ms、Workspace 120〜3000ms）、直接開いて 250ms（タスク・Workspace・Stats・ホーム）、ホームの乗る・J、区分の乗る、Settings の Tab、Stats の期間、Discard・Merge の確認、「…」、File、⌘J、ホームの C、Agent · モデルの箱、絞り込み0件、Workspace のファイル、1024 の `[`
- 拡大（`z-*`、2倍）: Diff（ライト・ダーク）、浮く入力欄の Base branch、Workspaces の行、キーの表、キー表のキー、Terminal の「%」

確かめられなかったもの: 初回（使える Agent が0）・承認待ちの画面、開始した後の行とトースト（Agent を起動しないため）、実データの xterm での ⌘J、WebKit、Electron の実機、ハイコントラスト（`prefers-contrast: more`）。
