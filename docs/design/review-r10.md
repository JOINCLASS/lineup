# Lineup 画面レビュー 第10回（デザイン部・2026-12-22）

**見本データへの影響（先に読む）**: このレビューの後も、見本のデータは始める前と同じ状態に戻っている。

| 何をしたか | 変わったこと | 今の状態 |
|---|---|---|
| demo-05 の Workspace で README.md に1行足して ⌘S、Stage した（Commit 欄・Merge の押せる条件を見るため） | 自動入力の都合で足した行は「レーの」になった。Stage 済みの版が index に残った（`M `） | 画面で中身を元の1行（`# Lineup 見本` と改行、16 バイト）に戻して ⌘S、「すべて外す」で外した。作業ツリーの差 0、`/api/workspaces` で demo-05 の changedCount 0・ahead 0 を確かめた |
| demo-05 の README.md に1文字足して、タブの × を押した | 保存していない | 確認を Esc で閉じ、⌘S を押さずにページを離れた。ファイルは変わっていない |
| demo-03 の Workspace の Terminal 1 に、C のつもりで「c」を1文字打った（押した場所が Terminal だった） | Terminal の表示に「$ c」が残った | Backspace と Ctrl+U を送った。シェルはベルを返した（入力の行は空）。Enter は押していない。表示の「$ c」は前の出力の名残で、次に開いた人の画面にも出る |
| demo-01（競合）の Workspace で「main へ Merge」を押した | 確認ダイアログが出ただけ | Esc で閉じた。Merge は実行していない |

- 対象: main の `a53489d`（第5版T の T1〜T2、第5版T2 の T1〜T8。対応表 `review-r9-fixes.md` を含む）。ソース・テスト・設定は変えていない。git の操作もしていない
- 見た画面: 見本データの開発サーバ（ポート 4330。起動 12/22 16:11 は最後のコミット 16:02 より後）。止めていない・起動し直していない。自分のサーバ（4361）は使わなかった
- 幅と外観: 1024×700 と 1440×900、`colorScheme` で light / dark。細部は deviceScaleFactor 2 で切り抜き。playwright-core＋Chrome（channel chrome・headless。毎回 close）
- 見本の Workspace の ID（今のもの。サーバの起動し直しで変わった）: リポジトリ本体 `236ffb707d67`、競合 demo-01 `004ddaeb1597`、要対応 demo-02 `2ed8d7ec0ecc`、入力待ち demo-03 `621eb7370d8b`、作業中 demo-04 `51dd2649e1d2`、停止 demo-05 `039138bdd173`
- 正とするもの: 設計 v3（`docs/design/design-spec.md`）、前回 `review-r9.md`、対応表 `review-r9-fixes.md`
- 比べた相手: Linear・Raycast・Cursor・Vercel ダッシュボード・GitHub（ライトとダーク。2026-12 時点）。奥の画面は VS Code（Source Control・Markdown Preview・Merge Editor）と GitHub Desktop（Summary／Description の Commit 欄）
- 物差し: 第9回と同じ7観点・同じ配点。点は第9回の画像と並べて付けた
- 画像: `r10/`（137 枚）。素の画面は `{画面}-{light|dark}-{幅}.png`（16 画面＋Workspace 4 種 × 4 通り）、操作は `i-*`、拡大は `z-*`
- 操作したもの: 確認5種（Discard・Merge・変更なしで完了・メニューからの停止・Workspace の Merge）を4通り、競合の Workspace の Merge、保存していないタブを閉じる、Commit 欄（英語 81 字・下書き・Stage 済み・1024）、競合のファイルを右の欄から開く、Workspace へ移った直後（120・300・800ms）、1024 で左の欄を開く（`[`）、⌘K（開く前にフォーカスあり／なし）、`?`（Workspace）、C（ホーム）、Agent を起動（本体・タスクの Workspace・モデルの箱）、Stats（すべて・不具合修正・未知の種類）、Workspaces の一覧（J・行を押す）、Settings 5 区分
- 確認ダイアログはすべて Esc で閉じた。Merge・Discard・Commit・取り消し・完了・停止・起動は実行していない。本物の LLM CLI は起動していない

## 総評: 78 点 / 100（前回 75 点から +3）

目標の 85 点には届かない。上がったのは「費用の数字がそろった」「競合のファイルが一番上の群に出た」「⌘K と Workspace の Merge の確認のフォーカス」「停止の文」「1024 で Editor 572px」の5点。下げたのは、1024 の直しの副作用（左の欄を開くと Editor 244px、Commit 欄 195px）と、Commit 欄の初めの高さで案内文が半分切れること。競合を Workspace で直す道具（N96）と、競合の最初の状態で Merge が押せること（N133 の残り）は今回も残る。

| 観点 | 配点 | 第1回 | 第2回 | 第3回 | 第4回 | 第5回 | 第6回 | 第7回 | 第8回 | 第9回 | 今回 | 差 | 理由（要点） |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 視覚の一貫性 | 15 | 7 | 9 | 9 | 10 | 11 | 12 | 11 | 11 | 12 | 12 | 0 | Workspace の停止にも確認が付き、確認は 7 種とも同じ形（440px・問いの見出し・初めはキャンセル）。一方、`?` の表の中で Kbd が2つの形（J K は白地に枠、ほかは灰色の塗り・N147）。区切りボタンの3つの形、未導入の2つの見た目、起動の頭文字の四角、素のチェックボックスは残る |
| 情報の優先順位 | 15 | 9 | 10 | 10 | 11 | 11 | 11 | 10 | 10 | 11 | 11 | 0 | 競合のファイルが右の欄の一番上の「競合 2」に出て、見出しも「変更 2」になった（N135 直った）。一方、Stats の2つの表で同じ指標が片方だけ「—」（N148）。要対応の3回言う形、停止の帯2段は残る |
| 操作の分かりやすさと手数 | 15 | 6 | 9 | 10 | 11 | 11 | 11 | 11 | 12 | 13 | 13 | 0 | Workspace の停止に確認が付いた。一方、競合のファイルを開くと差の無い「（差分）」のタブで、印の塊を選ぶ操作が無い（N144・N96）。Workspaces の行は今も押しても開かず、J も効かない |
| 状態の見え方 | 15 | 6 | 8 | 10 | 10 | 11 | 11 | 9 | 9 | 10 | 11 | +1 | 費用は一覧・タスク画面・左下・Stats で同じ数になった（N100 直った）。300ms の偽の空が消え、Merge は読み込み中 `disabled`。一方、**競合の Workspace の「main へ Merge」は「Workspace で直す」を押す前は今も押せ、確認に競合のことが無い**（N133 の残り。サーバは 409 で止める） |
| フィードバック | 10 | 5 | 6 | 6 | 7 | 7 | 7 | 6 | 7 | 7 | 7 | 0 | 変更があるのに「変更がないので Merge するものがありません」は出なくなった（N134 直った）。「保存しました」のトーストは今も「main へ Merge」の上に重なる（N112） |
| キーボード・フォーカス・a11y | 15 | 7 | 8 | 8 | 9 | 10 | 10 | 10 | 11 | 12 | 13 | +1 | ⌘K の Esc で開く前の要素へ戻る（N132 直った）。Workspace の Merge の確認も初めはキャンセル。`?` の説明の列が1つの x にそろった（N116 直った）。キー表の抜け（G T 等・F2・⌘\）、Workspaces の J は残る |
| 文言・仕上げ・幅 | 15 | 10 | 10 | 9 | 10 | 11 | 11 | 10 | 10 | 10 | 11 | +1 | 停止の本文が見出しをなぞらなくなった（N130 直った）。1024 の Editor は 572px（N136 直った）。一方、1024 で左の欄を開くと Editor 244px（N146）、Commit 欄の初めの高さ 56px で案内文の2行目が半分切れる（N145）。「featureの実績」「Unstage」「早送り／マージコミット」は残る |

テーマ別の印象（同じ物差しで）: **ダーク 77 点・ライト 78 点**（前回 ダーク 74・ライト 75）。上がった分はテーマに関係なく、費用・フォーカス・文の直しによる。静止画の見た目は前回とほぼ同じ: ライトの Tasks・⌘K・Settings は Linear・GitHub のライトに近い（80〜85 点）。ダークの Diff は文字の地の2段・飽和した赤と緑・斜線が残る（65 点前後。`task-done-failed-dark-1440`）。比べた相手との距離は、Linear・Raycast を 95、Vercel 92、GitHub 88、Cursor 85 として、Workspace の画面 70 点前後（前回 68）、Commit 欄は GitHub Desktop を 90 として 70 点前後（前回と同じ。1440 は良くなったが 1024 と初めの高さで戻った）、Markdown のプレビューは VS Code を 85 として 74 点前後（同じ）、起動ダイアログは Cursor を 85 として 76 点前後（同じ）、競合の画面は VS Code の Merge Editor を 90 として 55 点前後。

## CEO が直させた所（崩れていないか・ライトとダーク）

| 項目 | ダーク | ライト | 確かめたこと（画像） |
|---|---|---|---|
| Agent を起動のダイアログ（Kbd・未導入・見出し） | 保たれている | 保たれている | 440px、「キャンセル Esc」「起動 ⌘↵」。Aider・Ollama は `disabled`＋「未導入」。Esc で「Agent を起動」へ戻る（`z-launch-main-*`）。残り: 頭文字の四角、モデルの初期値「CLI の既定モデル」、✓ が無い（N141）、claude-max が「モデル」に並ぶ（N150） |
| 1 行の Commit 欄 → 複数行 | 一部 | 一部 | 1440 は textarea 273px、81 字で「81/72」、Stage 済みで「Stage 済みの 1 件のファイルを Commit します」（`z-commit-72-light`）。**ただし初めの高さが 56px で、案内文「本文：何を・なぜ変えたか」が上半分だけ見える**（N145・`z-ws-conflict-panel-*`）。1024 は 195px（N146） |
| Markdown のプレビュー | 保たれている | 保たれている | 開くとプレビュー、ソース／プレビュー／並べるの3つ（`i-md-open-light-1440`）。`pre` の書体・表の見出しの揃えは CSS に変更なし（N108） |
| Stats の図の名前の重なり | 保たれている | 保たれている | 名前どうしの重なりなし。「Claude Code · opus 4件」は点から引き出し線で下へ（`stats-*-1440`） |
| ダイアログの部品 | 保たれている | 保たれている | 確認5種＋保存していないタブ・Workspace の Merge は 440px・右下に「キャンセル Esc」＋動詞・初めはキャンセル（4通りで 20/20）。Workspace の停止も同じ確認を通るようになった（コードで確認。見本に動く Agent が無く画面では出せない） |
| 確認を閉じた後のフォーカス | 保たれている | 保たれている | 5種×4通りで押したボタン（メニューは「その他」）へ戻る。⌘K も開く前の要素へ戻る |

## 開発側の対応表と画面が食い違う所

| 対応表の記述 | 画面で確かめたこと | 画像 |
|---|---|---|
| 表全体（5 行） | 第9回の上位10件のうち、表にあるのは N132・N136・N130・N131・N100 だけ。**N133・N135 は 5ad6095（第5版T T1）で直しているのに表に無い**。N134 も直っているが表に無い。表の N 番号と要約は第9回と一致している（N140 直った） | — |
| N136 bdba1a6「1024 で Editor 約 410px」 | 左の欄を閉じた既定の状態では Editor 572px（木 160・変更 220）。**左の欄を開くと（`[`）、幅の上限が外れて Editor 244px**。変更の欄は 220px になり、Commit の textarea は 195px（前回 275px） | `ws-task-light-1024`・`i-ws-sideopen-light-1024` |
| N131 bdba1a6「骨組みが端まで伸びる」 | 変更の欄の骨組みは左右 12px の内側に入った | `i-ws-load-120ms-light-1440` |
| N130 bdba1a6「停止の本文」 | 「実行中の作業は途中で止まります。Workspace とここまでの変更は残るので、あとで Agent を起動し直せます。」に変わった | `i-stop-menu-light-1440` |
| N100 3336421「Stats の合計と API 換算列」 | 不具合修正で「費用の合計 $13.87」＝一覧の API 課金 19 件の合計。すべてで $51.25。API 換算は定額 2 件で ≈$0.55、不具合修正は ≈$0.35 ＝ demo-59 の画面の ≈$0.35。左下「定額 ≈$0.55」とも合う | `stats-light-1440`・`i-stats-all-full-light-1440`・`z-home-subscription-row-light` |
| T6 3336421「未知の種類で表示名を出す」 | `/stats?kind=feature` は今も「過去 30 日のfeatureの実績はありません」 | `i-stats-feat-full-light-1440` |
| 第5版T T1 5ad6095「競合マーカー残りの Merge を阻止する」 | タスク画面の「もう一度 Merge」は `disabled`。**Workspace の「main へ Merge」は、タスクの `conflictMarkers` が「Workspace で直す」を押した後にしか計算されないため、最初の競合の状態では押せる**。ファイルには `<<<<<<<` が入っている。確認は「検証を実行せずに Merge しますか … 2 ファイルの変更が main に入ります」で競合に触れない。サーバの mergeTask はファイルを読んで 409 で止める（コードで確認。実行はしていない） | `i-ws-merge-conflict-light-1440` |

## 第9回の上位10件と N 番号の判定

判定（下の表の 45 行）: **直った 9行**／**一部 5行**／**残った 29行**／確かめられず 2行。

| # | 指摘 | 判定 | 今の状態・残っていること |
|---|---|---|---|
| N133 | Workspace の「main へ Merge」が競合中も押せ、確認に競合が無い | 一部 | 初めのフォーカスはキャンセルになった。「Workspace で直す」を押した後は印があれば止まる仕組みが入った。最初の競合の状態では今も押せ、確認に競合が無い（上の表） |
| N96 | 競合の Diff の帯が左右・解決の操作が無い | 残った | タスク画面の Diff の見出しは今も「競合 · 左 main 側 · 右 タスク側」で、本文は1枚・全行が足した行の緑（`task-conflict-light-1440`）。Workspace で開いても解決の操作は無い（N144） |
| N135 | 競合のファイルが「Base との差」に入り「変更 0」 | 直った | 右の欄の一番上に「競合 2」、見出し「変更 2」（`z-ws-conflict-panel-*`）。行を押すと開く（中身は N144） |
| N132 | ⌘K の Esc でフォーカスが `<body>` | 直った | 開く前に「Discard」にフォーカスがあると、Esc の後「Discard」へ（ライト・ダーク）。開く前に何も無いときは `<body>` のまま（前と同じで、問題ない） |
| N136・N107 | 1024 の Workspace で Editor が狭い | 一部 | 既定の状態で 572px。左の欄を開くと 244px（N146） |
| N134 | Merge の押せない理由が、変更があるのに「変更がない」 | 直った | 未 Commit の変更が1件あると「main へ Merge」は押せて、理由の行は出ない。0 件のときだけ「変更がないので Merge するものがありません」 |
| N100 | 費用が画面で食い違う | 直った | 上の表。残り: Stats の2つの表で同じ指標が片方だけ「—」（N148） |
| N130 | 停止の確認の本文 | 直った | 上の表 |
| N131 | 骨組みが欄の端まで伸びる | 直った | 上の表 |
| N76・N46・N88 | Workspace へ移った直後の偽の空 | 一部 | 300ms の「変更はありません」と押せる Merge は消えた（骨組み 7・`aria-busy` 2・Merge `disabled`）。120ms で「Terminal がありません。帯の ＋ で追加できます」、変更の見出しに「0」が出る。Merge のボタンは塗りの「Merge」から 800ms で枠の「main へ Merge」に名前も形も変わる（`i-ws-load-{120,300,800}ms-light-1440`） |
| N116 | `?` の説明の列が2段でずれる | 直った | 「この画面」「どこでも」とも説明は x=682 から（ライト・ダーク） |
| N140 | 対応表の N 番号が r8 とずれる | 直った | 今回の表の5行は第9回の番号・要約と一致。ただし直したものの一部が表に無い（上の表） |
| N101・N127 | 起動のモデルの初期値 | 残った | 「CLI の既定モデル」 |
| N141 | 起動のモデルの一覧に ✓ が無い | 残った | `aria-selected` は付くが印は無い（`z-launch-model-open-light`） |
| N119 | 保存していないタブの確認に「保存して閉じる」が無い | 残った | 「キャンセル」「保存せずに閉じる」の2つ（`i-confirm-unsaved-light-1440`） |
| N120 | 塊の取り消しの文に行の範囲が無い | 確かめられず | 取り消しの確認は今回出していない（コードに変更なし） |
| N103 | 素の diff の欄・素のチェックボックス | 残った | Editor の下に「未 Stage の変更」「Stage 済みの変更」の素の diff と英語の「Stage」「Unstage」ボタン（`i-commit-changed-light-1440`・`i-commit-staged-light-1024`） |
| N122 | 下書きに指示の写し | 残った | 「README の導入手順を更新 / - README.md / README の導入手順を更新。関連するテストも確認してください。」（`z-commit-draft-light`） |
| N106 | Terminal の帯に停止が無い | 残った | タスク画面は「…」のメニューだけ |
| N109 | 解消済みで帯が2段 | 確かめられず | 解消済みの状態を作るには Merge が要る |
| N53・N82 | 停止の出力・要対応の文の重なり | 残った | 停止は帯2段・出力4行（`task-stopped-dark-1440`）。要対応は見出しの札・上の1行・帯の3回（`task-attention-light-1440`） |
| N137 | 0 ファイルで「変更ファイルを選ぶと Diff を表示します」 | 残った | `task-stopped-dark-1440` |
| N84 | 検証失敗のまま取り込んで緑の「完了」 | 残った | `task-done-failed-dark-1440` |
| N108 | Markdown の細部 | 残った | `.md-body pre code` は 85%、`pre` の書体・表の見出しは CSS に変更なし |
| N110 | 英語と訳語が混ざる | 残った | 「Unstage」「早送り／マージコミット」 |
| N111・N47・N48 | 浮く入力欄の見出し・ホームでも浮く・Base branch の書き方 | 残った | ホームで C を押すと浮く入力欄「New task / demo-repo」。入力欄の「Base branch main」と浮く方の「main」（`i-c-home-light-1440`） |
| N112 | トーストが「main へ Merge」に重なる | 残った | `i-commit-changed-light-1440` |
| N113 | Stats の図の左の空き | 残った | 1440 で軸の左に約 300px（`stats-light-1440`） |
| N114 | Workspace の空の文が場所を指すだけ | 残った | 「Agent の起動は下の帯、最近の変更は右の欄から」 |
| N115 | 未知の種類の Stats で ID | 残った | 上の表 |
| N126 | Settings › タスクに鍵名、検証の行が無い | 残った | 「workbench.config.json に taskKinds があるときは」（`settings-tasks-light-1440`） |
| N128 | Stats の図の細部 | 一部 | 「opus 4件」は引き出し線で点から離れた。図の左の空きは N113 |
| N129 | 「A 新規」なのに削除の行 | 残った | settings.ts「A 新規 +23 −5」、Diff の左に中身（`task-attention-light-1440`） |
| N138 | 同じ「未導入」が2つの見た目 | 残った | 起動は黄色の札、Settings › Agents は灰色の点線の丸（`z-launch-main-*`・`settings-agents-dark-1440`） |
| N139 | 1024 のホームで Agent の名前が消える | 残った | 「sonnet」「gpt-5」だけ（`home-dark-1024`） |
| N142 | 「Workspace を開く」の「Workspace」だけ等幅 | 残った | タスク画面の情報欄 |
| N143 | Terminal の「Agent  は動いていません」の空き | 残った | `task-conflict-light-1440` |
| N105・N81 | キー表の抜け・Settings › キーの形 | 一部 | `?` の列はそろった。Settings › キーは今も行 60px の1枚の表。G T／G S／G W・⌘↵・F2・⌘\ はどちらにも無い（`settings-keys-light-1440`） |
| N57・N59 | Agents の並び・Settings の説明 | 残った | Claude Code・Gemini CLI・Aider（開く）・Codex CLI・Ollama（開く） |
| N64 | 「…」のメニュー | 残った | 区切り 0・キーの表示 0 |
| N80 | Workspaces の行を押しても開かない・J/K | 残った | 行の右寄り（名前の文字以外）を押しても `/workspaces` のまま。J でフォーカスも選択も変わらない |
| N83・L3・L4・L10 | Diff の `+`・`−` が行番号に付く、ダークの Diff の地・斜線 | 残った | `task-done-failed-dark-1440` |
| N92 | Terminal の先頭に反転した記号 | 残った | 全 Workspace の Terminal 1 の1行目 |
| L8・N85 | 区切りボタンが3つの形 | 残った | 外観・Merge の方式（下線つき・`i-ws-merge-waiting-dark-1440`）・Markdown（枠つき3つ） |
| N104 | Workspace の Merge の確認の初めのフォーカスが「早送り」 | 直った | キャンセル（4通り） |

（N62「CSS に2つの配色」は今回も見ていない）

## 新しい指摘

番号は前回から続けて N144〜。重さ: **S1** 使えない・誤解させる／**S2** プロの水準を明らかに下回る／**S3** 目に付く仕上げの粗さ／**S4** 細部。

### S1

なし（N133 の残りは、押せても確認の後にサーバが 409 で止めるので S2 に下げた。直す順番では最優先のまま）

### S2

**N144. 競合のファイルを右の欄から開くと、差の無い「（差分）」のタブになる**
- 再現: `/workspaces/004ddaeb1597`（demo-01）。右の欄「競合 2」の app.ts を押す → タブ「app.ts（差分）」。行番号が 1〜6 の2列で、左右とも同じ中身・色なし。`<<<<<<< HEAD` の行も普通の行（`i-ws-conflict-open-light-1440`）
- 何が悪いか: いま直すべきファイルを開いたのに、どこが競合かも、どちらを取るかも示さない。VS Code はファイルそのものを開き、印の塊ごとに「現在の変更を取り込む／入ってくる変更を取り込む／両方」を出す。GitHub の競合の画面も印の塊を色で分け、上に選ぶボタンを出す
- 直し方: 競合の群の行はファイルそのものを開く（差分のタブにしない）。Monaco の装飾で `<<<<<<<`〜`=======` を main 側の地、`=======`〜`>>>>>>>` をタスク側の地にし、塊の上の行に「main 側を使う」「タスク側を使う」「両方」（ghost sm）。印が0になったら右の欄の行を「解決済み」に変え、Stage を促す。e2e: 「競合の行を押すと装飾 2 塊・ボタン 3 つ」
- 優先度: 最優先（N133・N96 と一緒に）

**N145. Commit 欄の初めの高さが 56px で、案内文の2行目が半分切れる**
- 再現: `/workspaces/004ddaeb1597` を開いた直後（1440・1024、ライト・ダーク）。textarea は clientHeight 56・scrollHeight 76。「本文：何を・なぜ変えたか」の上半分だけが見える（`z-ws-conflict-panel-dark`）。一度フォーカスするか保存すると 76px になり全部見える（`i-commit-changed-light-1440`）
- 何が悪いか: 字が切れて見えるのは「壊れている」に見える。GitHub Desktop は Summary（1行）と Description（複数行）を別の欄にして、案内文が切れない
- 直し方: 自動の高さを初めの描画でも計算する（`useLayoutEffect` で scrollHeight を読む。案内文の行数も含める）か、`min-height` を 3 行分（20×3＋上下 8×2＝76px）にする。e2e: 開いた直後に clientHeight ≥ scrollHeight
- 優先度: 高

**N146. 1024 で左の欄を開くと、Editor が 244px に縮む**（N136 の直しの抜け）
- 再現: 1024×700 で `/workspaces/004ddaeb1597` → `[`。左の欄 240・木 240・変更 299 で、Editor は 244px。「Terminal にフォーカス」が2行に折れ、Terminal の帯の「×」「＋」が消える（`i-ws-sideopen-light-1024`）。既定の状態でも変更の欄は 220px で、Commit の textarea は 195px（1440 は 273px）・補足が2行に折れる（`i-commit-staged-light-1024`）
- 何が悪いか: 幅の上限は `.app:not(.side-open)` のときだけ効く。左の欄を開くと上限が外れ、前回より狭くなる。VS Code は窓が狭いと Sidebar を重ねて出し、Editor の幅を削らない
- 直し方: 1200px 未満で左の欄を開くときは、上に重ねて出す（押し出さない）か、開くと木を自動で閉じる。変更の欄の上限は 260px にして textarea 236px を保つ。e2e: 1024 で `[` の後も Editor ≥ 560px
- 優先度: 高

### S3

**N147. `?` の表の中で Kbd が2つの形** — `z-keyhelp-ws-light`。「J」「K」は白地＋枠（`rgb(255 255 255)` 地）、「⌘S」「⌘P」「C」「Esc」などは灰色の塗り（地と枠が同じ `rgb(213 217 224)`）。ダークも同じく2つ。ホームの下の帯・Settings › キーの Kbd は枠の形。`Kbd` の部品を1つにして、1キー＝1つの箱（⌘S は「⌘」「S」の2つ）にそろえる
**N148. Stats の2つの表で、同じ指標が片方だけ「—」** — `i-stats-all-full-light-1440`。「種類ごとの推奨」は Claude Code · sonnet のトークン/合格 74,333・作業時間/合格 21分を出すのに、すぐ下の「すべての組み合わせ」は API の4組でトークン/合格・作業時間/合格・上限停止がすべて「—」（定額の claude-max だけ値）。同じ集計の関数から出し、無いときだけ「—」にする
**N149. 起動のモデルの一覧に「claude-max」がモデルとして並ぶ** — `z-launch-model-open-light`。opus・sonnet・haiku と同じ並びに契約名が入り、「定額」とも書かない。New task の一覧（第5版T2 T4 で「定額」を付けた）と同じ書き方にする（「claude-max · 定額」か、群「定額」に分ける）
**N150. 競合の Workspace の Merge の確認が、競合に触れず「2 ファイルの変更が main に入ります」** — N133 の残りの文の側。押せないようにするまでの間も、確認の本文に「競合マーカーが残っています（src/router.ts・src/app.ts）。Merge できません」を出し、「Merge する」を `disabled` にする

### S4

**N151. `?` の「Markdown のソース／プレビュー切替」が「替」1字で折り返す** — `i-keyhelp-ws-light-1440`。キーの列が 11.5em（約 160px）で、説明の列が足りない。キーの列を内容の幅（`width: 1%`・`white-space: nowrap`）にするか、文を「Markdown の表示を切り替え」に縮める
**N152. 見本で「作業中 1」なのに左下は「Agent 0 / 4 実行中」** — `home-light-1440`・`i-stop-menu-light-1440`。見本の作業中のタスク（demo-04）は動く Agent を持たない。見本の画面写真が外に出る（README・LP）ので、見本の数を「1 / 4」にそろえるか、左下も見本の状態から数える

## 画面ごとの「道具として足りるか」（VS Code・GitHub Desktop と比べて）

| 画面 | 足りる所 | 足りない所 | 判定 |
|---|---|---|---|
| Workspace（ファイル・Editor・Terminal） | 木・タブ・⌘P・⌘⇧F・分割・Terminal の追加・保存していないタブの確認・読み込み中の骨組みと `disabled`・1024 の既定で Editor 572px | 1024 で左の欄を開くと 244px（N146）、120ms の「Terminal がありません」（N76）、塊の操作が下の素の diff の欄（N103） | VS Code の6割ほど。読むには足りる |
| Commit メッセージ欄 | 複数行・下書き・表示幅での数・押せない理由・⌘↵・Stage の両方のまとまり・1440 で 273px | 初めの高さで案内文が切れる（N145）、1024 で 195px（N146）、件名と本文の区別・素のチェックボックス・下書きの指示の写し（N122）、Amend・Commit して Push が無い | GitHub Desktop の Summary／Description に近いが、初めの見た目で損をしている |
| Markdown のプレビュー | 3 つの表示・無害化・コードの改行・外部画像の印 | `pre` の書体、表の見出しの揃え、タスクの印（N108） | VS Code の Preview に近い。日常の確認には足りる |
| 競合の画面と Diff | 判定が事実どおり・タスク画面の「もう一度 Merge」が止まる・右の欄に「競合 2」の群・サーバが 409 で止める | 最初の状態で Workspace の Merge が押せる（N133・N150）、開くと差の無い差分タブ（N144）、帯の左右（N96）、解決の操作が無い | VS Code の Merge Editor・GitHub の競合の画面に届かない。最優先 |
| Merge・Discard・取り消し・停止・完了・タブの確認 | 問いの見出し・初めはキャンセル・Esc で元へ戻る（5種×4通り・Workspace の Merge・停止の新しい本文） | 保存して閉じる（N119）、取り消しの行の範囲（N120）、競合の Merge の本文（N150） | GitHub Desktop と同じ水準 |
| Agent を起動 | 起動先の1行・未導入は選べない・↑↓ で飛ばす・箱の Esc・Tab の順 | 頭文字の四角、モデルの初期値（N127）、✓ が無い（N141）、claude-max（N149）、タスクの Workspace にも出る（9.9） | Cursor の Agent の起動に近い |
| `?` のキー表 | 6 画面で中身が画面に合う・説明の列がそろった | Kbd の2つの形（N147）、抜けたキー、「替」の折り返し（N151）、Settings › キーと形が違う | 読むだけの表としては足りる |
| ⌘K | 操作とタスクの2群・完了も探せる・Esc で元の要素へ | 下にキーの案内が無い | Linear の ⌘K の作法に届いた |
| 浮く入力欄（C） | Base branch が切れない、⌘⇧↵・Esc の案内 | ホームでも浮く（N47）、見出しの印（N111） | 足りる |
| Settings | 区分・トグル・stepper・導入手順のコピーと実行 | 説明が実装の言葉（N59・N126）、Agents の並び（N57）、検証コマンドの行が無い | 検証の設定が画面でできない |
| Stats | 費用の合計・API 換算が一覧と一致・推奨の表・期間・1024 で切れない | 2つの表の「—」（N148）、図の左の空き（N113）、未知の種類の ID（N115） | 費用の数字は信用できるようになった |

## 直す順番（上位10件）

1. **N133・N150・N144・N96 競合を Workspace で直せるように**（Workspace の Merge の押せる条件を、`conflictMarkers` の有無でなく「競合中で、競合のファイルに印が残るか」をサーバが毎回返す値にする。`/api/tasks/:id` で `conflictFixing` が無くても `conflictMarkerFiles` を数えて `conflictMarkers` を返せば、画面の既存の判定がそのまま効く。押せない間は下の1行に「競合マーカーが残っています（src/router.ts・src/app.ts）」。競合の群の行はファイルそのものを開き、印の塊に「main 側を使う／タスク側を使う／両方」。タスク画面の Diff の見出しから「左 main 側 · 右 タスク側」を消す。e2e: 「最初の競合の状態で Workspace の Merge が `disabled`」「競合の行で装飾 2 塊」）— `r10/i-ws-merge-conflict-light-1440.png`・`r10/i-ws-conflict-open-light-1440.png`・`r10/task-conflict-light-1440.png`
2. **N145・N146・N103 Commit 欄と 1024 の幅**（textarea の初めの高さを案内文の行数から計算し 76px 以上に、1200px 未満で左の欄を開くときは重ねて出して Editor を削らない、変更の欄の上限を 260px に、素の diff の欄をやめて Editor の差分タブの塊に Stage・取り消しを置き、素のチェックボックスを部品のチェックに。e2e: 1024 で `[` の後も Editor ≥ 560px、開いた直後に textarea の clientHeight ≥ scrollHeight）— `r10/z-ws-conflict-panel-dark.png`・`r10/i-ws-sideopen-light-1024.png`・`r10/i-commit-staged-light-1024.png`
3. **N76 読み込み中の残り**（「Terminal がありません」は Terminal の一覧が届いてから、変更の見出しの数は届くまで出さない。Merge のボタンは最初から「main へ Merge」の名前と枠の形で `disabled`。e2e: 120ms で「Terminal がありません」0・ボタンの名前が 120ms と 800ms で同じ）— `r10/i-ws-load-120ms-light-1440.png`・`r10/i-ws-load-800ms-light-1440.png`
4. **N53・N82・N137・N84 タスク画面の帯と空の文**（要対応の文を帯の1回に、停止の帯を1本・出力は1行＋「Terminal で全部見る」、0 ファイルの「選ぶと Diff を表示します」を「変更はありません」に、検証が失敗のまま取り込んだ完了は灰色の印と「検証が失敗のまま取り込みました」）— `r10/task-attention-light-1440.png`・`r10/task-stopped-dark-1440.png`・`r10/task-done-failed-dark-1440.png`
5. **N112・N122・N119 Commit・保存の残り**（トーストを右の欄の Merge から外す〔Editor の右下か、右の欄の上〕、下書きから指示の写しを消し「変えたファイル: README.md」だけに、保存していないタブに「保存して閉じる」〔primary〕を足して3つに）— `r10/i-commit-changed-light-1440.png`・`r10/z-commit-draft-light.png`・`r10/i-confirm-unsaved-light-1440.png`
6. **N147・N151・N105 キー表**（Kbd の部品を1つにして1キー1箱、`?` のキーの列を内容の幅に、Settings › キーを `?` と同じ表の部品に、G T／G S／G W・⌘↵・F2・⌘\ を足す）— `r10/z-keyhelp-ws-light.png`・`r10/settings-keys-light-1440.png`
7. **N80 Workspaces の一覧**（行全体を押して開く・J/K で行を移る・↵ で開く。Tasks の一覧と同じ行の部品を使う）— `r10/workspaces-dark-1440.png`
8. **L8・N85・N138・N101・N141・N149 部品の統一**（区切りボタンを1つの形にして外観・Merge の方式・Markdown に使う、「未導入」を灰色の札で全画面同じに、起動の頭文字の四角をほかの画面と同じ bot の印に、選択の箱に ✓、claude-max に「定額」）— `r10/i-ws-merge-waiting-dark-1440.png`・`r10/z-launch-model-open-light.png`・`r10/settings-agents-dark-1440.png`
9. **N148・N113・N115 Stats の残り**（2 つの表の指標を同じ関数から出す、図の左の空きを詰めて軸を左の端から、未知の種類は「この種類」か表示名に）— `r10/i-stats-all-full-light-1440.png`・`r10/stats-light-1440.png`・`r10/i-stats-feat-full-light-1440.png`
10. **N110・N126・N139・N142・N143 言葉と幅**（「Stage を外す」「Fast-forward／Merge commit」か両方の訳を決めて1つに、Settings › タスクから鍵名を消し検証コマンドの行を足す、1024 のホームでは Agent の名前を残しモデルを省く、「Workspace を開く」を本文の書体に、「Agent は動いていません」を本文の書体の空の文に）— `r10/settings-tasks-light-1440.png`・`r10/home-dark-1024.png`・`r10/task-conflict-light-1440.png`

## 数えたもの・測った値

- 横スクロール: 1024・1440 × ライト・ダークの 16 画面と Workspace 4 種（80 枚）で 0
- `data-theme` が OS の設定どおり: 80 枚すべて一致
- console error・pageerror: 80 枚の撮影で 0
- 確認ダイアログ: Discard・Merge・変更なしで完了・メニューからの停止・Workspace の Merge（入力待ち）を4通り（20 回）＋競合の Workspace の Merge（2 回）＋保存していないタブ。幅はすべて 440px。初めのフォーカスはすべてキャンセル。Esc の後、押したボタン（メニューは「その他」）へ戻る 23/23
- 競合の Workspace（demo-01・最初の状態）: 「main へ Merge」`disabled` false・title なし。`/api/tasks/demo-01` に `conflictMarkers` なし、`conflictFiles` 2。ファイル src/app.ts の1行目は `<<<<<<< HEAD`
- 幅（Workspace・左の欄を閉じた既定）: 1024 は木 160・Editor 572・変更 219・textarea 195。1440 は木 240・Editor 660・変更 299・textarea 275。1024 で左の欄を開くと Editor 244・変更 299
- Commit 欄: 開いた直後 textarea 56px（scrollHeight 76）。フォーカス・保存の後 76px。英語 81 字で「81/72」。Stage 済みで Merge は押せ、理由の行なし。0 件で「変更がないので Merge するものがありません」
- Workspace へ移った直後（demo-03）: 120ms 骨組み 7・`aria-busy` 2・Merge `disabled`・「Terminal がありません」あり。300ms 骨組み 7・Merge `disabled`・「変更はありません」なし。800ms 骨組み 0・「main へ Merge」
- ⌘K: 開く前のフォーカス「Discard」→ Esc の後「Discard」（ライト・ダーク）
- `?`（Workspace）: 説明の列の x は 1 種類（682）。Kbd の地の色は2種類（J・K と、ほか 11 個）
- Agent を起動: Agent 5（未導入 2 は `disabled`）、モデル 5（「CLI の既定モデル」が `aria-selected`、✓ の印 0）。Esc で箱だけ閉じ、フォーカスは「モデル」の combobox
- Stats（30日）: 不具合修正 19 件・費用の合計 $13.87（一覧の API 課金 19 件の合計と一致）・API 換算 ≈$0.35。すべて 54 件・$51.25・≈$0.55（定額 2 件）。「すべての組み合わせ」の API の4組でトークン/合格・作業時間/合格・上限停止が「—」
- Workspaces の一覧: 行 6。J でフォーカス・選択とも変わらず、行の右寄りを押しても `/workspaces` のまま

対比: 第5版T2 T7 で4箇所（ライトの「M 変更」の札、Settings › Agents の数の札、Markdown のコードのキーワード、Diff の行番号）の文字の色が変わった。開発側のテスト `tests/contrast-r15.test.ts` で 4.5:1 以上とされている。画面では、Diff の行番号が前より読みやすくなったことを目で確かめた（`task-attention-light-1440`）。

## 撮った画像（`r10/`）

- 素の画面（`-light-`・`-dark-` × `1024`・`1440`）: `home`・`task-attention`（demo-02）・`task-waiting`（demo-03）・`task-working`（demo-04）・`task-stopped`（demo-05）・`task-conflict`（demo-01）・`task-done`（demo-06）・`task-done-failed`（demo-08）・`task-discarded`（demo-10）・`stats`・`workspaces`・`settings-{general,agents,tasks,config,keys}`・`ws-{task,main,conflict,stopped}`
- 確認（4 通り）: `i-discard-*`・`i-merge-*`・`i-complete-nochange-*`・`i-stop-menu-*`・`i-ws-merge-waiting-*`、`i-ws-merge-conflict-{light,dark}-1440`、`i-confirm-unsaved-light-1440`
- 競合: `i-ws-conflict-open-{light,dark}-1440`・拡大 `z-ws-conflict-panel-{light,dark}`
- Commit 欄: `i-commit-{changed,mixed,72}-light-1440`・`i-commit-staged-light-1024`、拡大 `z-commit-{72,draft}-light`
- 幅: `i-ws-sideopen-light-1024`
- Workspace へ移った直後: `i-ws-load-{120,300,800}ms-light-1440`
- ⌘K: `i-cmdk-{light,dark}-1440`・`i-cmdk-query-{light,dark}-1440`
- `?`・C・起動: `i-keyhelp-ws-{light,dark}-1440`・拡大 `z-keyhelp-ws-{light,dark}`、`i-c-{home,ws}-light-1440`、`i-launch-task-light-1440`・拡大 `z-launch-main-{light,dark}`・`z-launch-model-open-light`
- Stats・一覧: `i-stats-all-full-light-1440`・`i-stats-feat-full-light-1440`・`task-subscription-light-1440`（demo-59・定額）・`z-home-subscription-row-light`
- Markdown・ほか: `i-md-open-light-1440`・`i-dirty-tab-light-1440`・`z-settings-keys-light`

確かめられなかったもの: 解消済みの状態の帯（N109。作るには Merge が要る）、塊の取り消しの確認（N120）、Workspace の停止の確認の画面（見本に動く Agent が無い）、Markdown の表・コードの塊の細部（見本の README にない。CSS に変更が無いことだけ確かめた）、実データでの未導入・承認待ちの判定、初回（使える Agent が0）の画面、実データの xterm での ⌘J、WebKit、Electron の実機、ハイコントラスト（`prefers-contrast: more`）。
