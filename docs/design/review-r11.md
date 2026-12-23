# Lineup 画面レビュー 第11回（デザイン部・2026-12-23）

**見本データへの影響（先に読む）**: 共有の見本サーバ（4330）のデータは、始める前と同じ状態のまま。

| 何をしたか | 変わったこと | 今の状態 |
|---|---|---|
| 4330 の demo-01（競合）の Workspace で app.ts を開き、「main 側を使う」を押した | Editor の中身だけが変わった（保存していない） | ⌘S を押さずにブラウザを閉じた。`/api/workspaces` で全 Workspace の changedCount 0、demo-01 の ahead 1、`/api/tasks/demo-01` は conflict・conflictMarkers true のまま（始める前と同じ） |
| 4330 の確認5種を4通りで開いた | 確認ダイアログが出ただけ | すべて Esc で閉じた。実行はしていない |
| 自分のサーバ（4361・見本データ）で、競合の2ファイルを「タスク側を使う」「両方」で直して ⌘S、demo-05 の README.md に字を足して ⌘S・Stage・下書き | 4361 の一時の見本リポジトリだけが変わった（README の足した行は自動入力の都合で「Ad a line for revie」になった） | 4361 は自分で起動したプロセスだけを止めた。4330 には影響しない。画像 `i-iso-*`・`z-iso-*` はこのサーバのもの |

- 対象: main の `c929ff3`（第5版U の T1〜T9。対応表 `review-r10-fixes.md` を含む）。ソース・テスト・設定は変えていない。git の操作もしていない
- 見た画面: 見本データの開発サーバ（ポート 4330。起動 12/22 23:50 は最後のコミット 23:41 より後）。止めていない・起動し直していない。保存が要る確認だけ自分のサーバ（4361）で行い、終わってからそのプロセスだけを止めた
- 幅と外観: 1024×700 と 1440×900、`colorScheme` で light / dark。細部は deviceScaleFactor 2 で切り抜き。playwright-core＋Chrome（channel chrome・headless。毎回 close）
- 見本の Workspace の ID（4330・今のもの）: リポジトリ本体 `7f435a7bc479`、競合 demo-01 `31a1acaca94c`、要対応 demo-02 `42f034eac7bf`、入力待ち demo-03 `64617865c042`、作業中 demo-04 `b25648256230`、停止 demo-05 `1028278b0608`
- 正とするもの: 設計 v3（`docs/design/design-spec.md`）、前回 `review-r10.md`、対応表 `review-r10-fixes.md`
- 比べた相手: Linear・Raycast・Cursor・Vercel ダッシュボード・GitHub（ライトとダーク。2026-12 時点）。奥の画面は VS Code（Source Control・Markdown Preview・Merge Editor と、ファイルの中の競合の CodeLens「Accept Current Change | Accept Incoming Change | Accept Both Changes」）と GitHub Desktop（Summary／Description の Commit 欄）
- 物差し: 第10回と同じ7観点・同じ配点。点は第10回の画像と並べて付けた
- 画像: `r11/`（142 枚）。素の画面は `{画面}-{light|dark}-{幅}.png`（16 画面＋Workspace 6 種 × 4 通り）、操作は `i-*`、拡大は `z-*`、自分のサーバのものは `i-iso-*`・`z-iso-*`
- 確認ダイアログはすべて Esc で閉じた。Merge・Discard・Commit・取り消し・完了・停止・起動は実行していない。本物の LLM CLI は起動していない

## 総評: 82 点 / 100（前回 78 点から +4）

目標の 85 点には届かない。上がったのは「競合の Workspace の Merge が最初から押せない」「競合のファイルがファイルそのものとして開き、塊に3つの選択が付いた」「Commit 欄の高さと 1024 の左の欄」「読み込み中の偽の空が消えた」「トースト・下書き・保存して閉じる」「Kbd が1つの形・キー表の抜けが埋まった」「Workspaces の J/K/↵」。止めたのは、**新しく入った競合の3つのボタンが縦に積まれてコードの行に重なること**（N153・S1）と、**見本の競合ファイルの印の向きが逆で「main 側を使う」を押すとタスクの変更が残ること**（N154）、**印を全部消して保存しても右の欄と Merge の理由が変わらず、次の一歩が画面に無いこと**（N155）。競合の道具はできたが、いちばん大事な最初の見た目で信用を落としている。

| 観点 | 配点 | 第1回 | 第2回 | 第3回 | 第4回 | 第5回 | 第6回 | 第7回 | 第8回 | 第9回 | 第10回 | 今回 | 差 | 理由（要点） |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 視覚の一貫性 | 15 | 7 | 9 | 9 | 10 | 11 | 12 | 11 | 11 | 12 | 12 | 12 | 0 | Kbd は `?`・Settings › キー・ホームの帯で1つの形（N147 直った）。保存していないタブの確認も他の確認と同じ形で3つのボタン。一方、競合の塊のボタンは枠も地も無い文字に見え、行に重なる（N153）。区切りボタンの3つの形、未導入の2つの見た目、起動の頭文字の四角は残る |
| 情報の優先順位 | 15 | 9 | 10 | 10 | 11 | 11 | 11 | 10 | 10 | 11 | 11 | 12 | +1 | Stats の2つの表が同じ値（N148 直った）、0 ファイルは「変更はありません」（N137）、検証失敗の取り込みは灰色の印と帯（N84）。要対応は今も見出しの下の1行と帯で同じことを2回（N82 の残り）、停止は帯2本で1本目の2行目が1行目をなぞる（N163） |
| 操作の分かりやすさと手数 | 15 | 6 | 9 | 10 | 11 | 11 | 11 | 11 | 12 | 13 | 13 | 13 | 0 | Workspaces は行のどこを押しても開き、J/K/↵ が効く（N80 直った）。競合のファイルは塊の上の3つで直せる。一方、そのボタンが重なって押す場所が分かりにくく（N153）、見本では向きが逆（N154）、直した後に何をするか出ない（N155） |
| 状態の見え方 | 15 | 6 | 8 | 10 | 10 | 11 | 11 | 9 | 9 | 10 | 11 | 12 | +1 | 競合の Workspace の「main へ Merge」は最初から `disabled`（N133 直った）。120・300ms で骨組み、Merge は最初から同じ名前・同じ形で `disabled`（N76 直った）。左下は「同時実行 3 / 4」（N152）。一方、印を消して保存しても「U 競合」のまま（N155） |
| フィードバック | 10 | 5 | 6 | 6 | 7 | 7 | 7 | 6 | 7 | 7 | 7 | 8 | +1 | 「保存しました」は Editor の下の中ほどに出て Merge に重ならない（N112 直った）。下書きは件名だけ（N122）。Merge の押せない理由が出る。直し終えた合図は無い（N155） |
| キーボード・フォーカス・a11y | 15 | 7 | 8 | 8 | 9 | 10 | 10 | 10 | 11 | 12 | 13 | 13 | 0 | キー表に G T／G S／G W・⌘↵・F2・⌘\ が入った（N105）。確認7種で初めはキャンセル・Esc で元へ（20/20＋保存していないタブ）。一方、競合のボタンは Monaco の中にあり Tab で届かない、印の行に TypeScript の赤い波線（N156）。1024 で `[` で開いた左の欄は Esc で閉じない（N158） |
| 文言・仕上げ・幅 | 15 | 10 | 10 | 9 | 10 | 11 | 11 | 10 | 10 | 10 | 11 | 12 | +1 | Commit 欄は開いた直後から案内文が全部見える（N145）、1024 で左の欄を開いても Editor 572px（N146）、Settings › タスクから鍵名が消え検証の行（N126）、1024 のホームで Agent 名が残る（N139）。一方、未知の種類の Stats は今も「featureの実績」（N115）、「Workspace を開く」は今も等幅（N142）、Stats の縦軸の題が切れる（N159） |

テーマ別の印象（同じ物差しで）: **ダーク 81 点・ライト 82 点**（前回 ダーク 77・ライト 78）。上がった分はテーマに関係なく、幅・読み込み・確認・キー表の直しによる。静止画の見た目: ライトの Tasks・⌘K・Settings・キー表は Linear・GitHub のライトに近い（82〜86 点）。ダークの Diff は文字の地の2段・飽和した赤と緑・斜線が残る（65 点前後。`task-done-failed-dark-1440`）。比べた相手との距離は、Linear・Raycast を 95、Vercel 92、GitHub 88、Cursor 85 として、Workspace の画面 74 点前後（前回 70）、Commit 欄は GitHub Desktop を 90 として 76 点前後（前回 70。初めの高さと 1024 が直った）、Markdown のプレビューは VS Code を 85 として 74 点前後（同じ）、起動ダイアログは Cursor を 85 として 78 点前後（claude-max に「定額」）、競合の画面は VS Code の Merge Editor・CodeLens を 90 として 62 点前後（前回 55。道具はできたが重なりと向き）。

## CEO が直させた所（崩れていないか・ライトとダーク）

| 項目 | ダーク | ライト | 確かめたこと（画像） |
|---|---|---|---|
| Agent を起動のダイアログ（Kbd・未導入・見出し） | 保たれている | 保たれている | 440px、「キャンセル Esc」「起動 ⌘↵」。Aider・Ollama は「未導入」で選べない。モデルの一覧に「claude-max · 定額」（N149 直った）。Esc で「Agent を起動」へ戻る（`z-launch-main-*`・`z-launch-model-open-*`）。残り: 頭文字の四角、初期値「CLI の既定モデル」、✓ が無い |
| 1 行の Commit 欄 → 複数行 | 保たれている | 保たれている | 開いた直後から案内文2行が全部見える（`z-ws-conflict-panel-light`。clientHeight 74・scrollHeight 76 だが字は切れない）。1024 は textarea 195px のまま（`i-iso-commit-staged-light-1024`） |
| Markdown のプレビュー | 保たれている | 保たれている | CSS に変更なし（N108 は残る） |
| Stats の図の名前の重なり | 保たれている | 保たれている | 名前どうしの重なりなし。ただし縦軸の題「合格率」の頭が欠ける（N159・`stats-light-1440`） |
| ダイアログの部品 | 保たれている | 保たれている | 確認5種を4通り（20 回）すべて 440px・初めはキャンセル・Esc で押したボタンへ戻る。保存していないタブは「キャンセル Esc／保存せずに閉じる／保存して閉じる（primary）」の3つ（`z-iso-confirm-unsaved-light`） |
| 奥の入力欄・部品（CEO 12/19） | 一部 | 一部 | **新しく入った競合の塊のボタン3つは、部品の `btn ghost sm` を使うが、縦に積まれて行の上に重なり、枠も地も無い**（N153）。CEO の「奥の部品までそろえる」に今回いちばん反する所 |

## 開発側の対応表と画面が食い違う所

| 対応表の記述 | 画面で確かめたこと | 画像 |
|---|---|---|
| N142「Workspace を開く」の一部だけ等幅 → c4a64c2、`keys-and-lists-r10.test.ts` | 今も `<span class="mono ell">Workspace を開く</span>`（タスク画面の情報欄）。テストのファイルに N142 の項目が無い | `task-attention-light-1440` |
| N143「Agent  は動いていません」の空き → c4a64c2 | 空白は1つになった。ただし今も等幅の `p.empty` で、字の間が広く見える。テストのファイルに N143 の項目が無い | `task-stopped-dark-1440` |
| N115 未知の種類の Stats で ID → c4a64c2 | `/stats?kind=feature` は今も「過去 30 日のfeatureの実績はありません」。空の見出しが `${kind}` をそのまま出す（StatsView の空の見出し）。テストはソースの別の所を見ている | `i-stats-feat-full-light-1440` |
| N96 競合の Diff に解決の操作が無い → 7fe3904 | Workspace には操作が入った。タスク画面の Diff の見出しは今も「競合 · 左 main 側 · 右 タスク側」で、本文は1枚・全行が緑 | `task-conflict-light-1440` |
| N53「停止の帯が 1 本」 | 停止の帯と「変更がありません」の帯の2本。停止の帯の2行目は1行目の言い直し（N163） | `task-stopped-dark-1440` |
| N82「要対応の文が帯の 1 回のみ」 | 帯の文は1回。見出しの下の1行「Agent が確認画面で止まっています。Terminal で答えてから Merge します」と帯「確認画面が出ています。Terminal で答えてください」で同じことを2回言う | `task-attention-light-1440` |
| N113「図の左余白が詰まっている」 | 左は詰まった。図は箱の左 540px ほどで終わり、右に約 600px の空き。縦軸の題が欠ける（N159） | `stats-light-1440` |
| N144「装飾 2 塊・ボタン 3 つ」 | 数は合う（装飾の要素 5、ボタン 3）。見た目は縦に積まれて行に重なる（N153）。テストは数だけを見ている | `z-ws-conflict-editor-light` |

## 第10回の上位10件と N 番号の判定

判定（下の表の 47 行）: **直った 22行**（うち前回直ったものが保たれている 2行）／**一部 7行**／**残った 16行**／確かめられず 2行。

| # | 指摘 | 判定 | 今の状態・残っていること |
|---|---|---|---|
| N133 | Workspace の「main へ Merge」が競合中も押せる | 直った | 最初の競合の状態で `disabled`、title と下の1行に理由（ライト・ダーク）。`/api/tasks/demo-01` が conflictMarkers true を返す。理由の文は N157 |
| N150 | 競合の Merge の確認が競合に触れない | 直った | 押せないので確認は出ない。理由は下の1行に出る |
| N144 | 競合のファイルが差の無い「（差分）」タブ | 一部 | タブは「app.ts」でファイルそのもの。塊に地の色と3つのボタン。ボタンが縦に積まれ行に重なる（N153）、見本で向きが逆（N154） |
| N96 | 競合の Diff の帯が左右・解決の操作が無い | 一部 | Workspace には操作が入った。タスク画面の見出し「左 main 側 · 右 タスク側」は残る（上の表） |
| N145 | Commit 欄の初めの高さで案内文が切れる | 直った | 開いた直後から2行とも見える（1440・1024、ライト・ダーク） |
| N146 | 1024 で左の欄を開くと Editor 244px | 直った | 1024 で `[` の後も Editor 572px（左の欄は上に重なる）。変更の欄 219px・textarea 195px は前回と同じ。重ねた欄は Esc で閉じない（N158） |
| N103 | 素の diff の欄・素のチェックボックス | 残った | Editor の下に「未 Stage の変更」の素の diff と「Stage」「取り消す」（`i-iso-conflict-saved2-light-1440`） |
| N76・N46・N88 | Workspace へ移った直後の偽の空 | 直った | 120・300ms: 骨組み 8・`aria-busy` 3・「Terminal がありません」なし・変更の数なし・Merge は「main へ Merge」の枠で `disabled`。800ms で同じボタンが押せる（`i-ws-load-{120,300,800}ms-light-1440`） |
| N53 | 停止の帯2段・出力 | 一部 | 出力は1行。帯は2本のまま（上の表・N163） |
| N82 | 要対応の文の重なり | 一部 | 3回から2回（上の表） |
| N137 | 0 ファイルで「選ぶと Diff を表示します」 | 直った | 「変更ファイルなし」「変更はありません」 |
| N84 | 検証失敗のまま取り込んで緑の「完了」 | 直った | 灰色の「完了」と帯「検証が失敗のまま取り込みました」（`task-done-failed-dark-1440`） |
| N112 | トーストが「main へ Merge」に重なる | 直った | トーストは x 764〜1124、Merge は x 1153 から（`i-iso-save-toast-light-1440`） |
| N122 | 下書きに指示の写し | 直った | 下書きは「README の導入手順を更新」だけ |
| N119 | 保存していないタブに「保存して閉じる」が無い | 直った | 3つ・初めはキャンセル（`z-iso-confirm-unsaved-light`） |
| N147 | `?` の Kbd が2つの形 | 直った | 33 個とも同じ地・枠・高さ 18px（ライト・ダーク） |
| N151 | 「替」1字で折り返す | 直った | 説明は1行（`i-keyhelp-ws-light-1440`） |
| N105・N81 | キー表の抜け・Settings › キーの形 | 直った | `?` と Settings › キーが同じ表で、G T／G S／G W・⌘↵・F2・⌘\・`[` が入った（`settings-keys-dark-1440`） |
| N80 | Workspaces の行を押しても開かない・J/K | 直った | 行の右寄りを押して開く。J で行が選ばれ左に線、↵ で開く（`i-workspaces-j-light-1440`）。J の後もフォーカスは `<body>`（選択だけが動く。Tasks と同じ作法なら可） |
| N148 | Stats の2つの表で片方だけ「—」 | 直った | 「すべての組み合わせ」の API の4組にトークン/合格・作業時間/合格・上限停止の値 |
| N113 | Stats の図の左の空き | 一部 | 上の表 |
| N115 | 未知の種類の Stats で ID | 残った | 上の表 |
| N110 | 英語と訳語が混ざる | 直った | 「早送り」「マージコミット」「Stage を外す」に統一。残りはチェックボックスの読み上げ名「をステージ」（N165） |
| N126 | Settings › タスクに鍵名、検証の行が無い | 直った | 「検証コマンド 未設定 設定ファイル →」（`settings-tasks-light-1440`） |
| N139 | 1024 のホームで Agent の名前が消える | 直った | 「Claude Code」「Codex CLI」（`home-dark-1024`）。見出しは今も「Agent · モデル」 |
| N142 | 「Workspace を開く」の一部が等幅 | 残った | 上の表 |
| N143 | 「Agent  は動いていません」 | 一部 | 上の表 |
| N149 | claude-max がモデルとして並ぶ | 直った | 「claude-max · 定額」 |
| N152 | 「作業中 1」なのに左下 0 | 直った | 左下「同時実行 3 / 4」。言葉は N161 |
| N101・N127 | 起動のモデルの初期値 | 残った | 「CLI の既定モデル」 |
| N141 | 起動のモデルの一覧に ✓ が無い | 残った | 選んだ行は地と左の線だけ（`z-launch-model-open-light`） |
| N120 | 塊の取り消しの文に行の範囲が無い | 確かめられず | 取り消しの確認は出していない |
| N106 | Terminal の帯に停止が無い | 残った | |
| N109 | 解消済みで帯が2段 | 確かめられず | 作るには Merge が要る |
| N108 | Markdown の細部 | 残った | CSS に変更なし |
| N111・N47・N48 | 浮く入力欄の見出し・ホームでも浮く・Base branch | 残った | ホームの C で浮く入力欄「New task / demo-repo」（`i-c-home-light-1440`） |
| N114 | Workspace の空の文が場所を指すだけ | 残った | 「Agent の起動は下の帯、最近の変更は右の欄から」 |
| N129 | 「A 新規」なのに削除の行 | 残った | settings.ts「A 新規 +23 −5」（`task-attention-light-1440`） |
| N138 | 同じ「未導入」が2つの見た目 | 残った | 起動は黄色の札、Settings › Agents は点線の丸（`z-launch-main-*`・`settings-agents-dark-1440`） |
| N128 | Stats の図の細部 | 一部 | 引き出し線は保たれる。縦軸の題（N159） |
| N57・N59 | Agents の並び・Settings の説明 | 残った | Claude Code・Gemini CLI・Aider（開く）・Codex CLI・Ollama（開く） |
| N64 | 「…」のメニュー | 残った | 6 項目、区切り 0・キーの表示 0 |
| N83・L3・L4・L10 | Diff の `+`・`−` が行番号に付く、ダークの Diff の地・斜線 | 残った | `task-done-failed-dark-1440` |
| N92 | Terminal の先頭に反転した記号 | 残った | 全 Workspace の Terminal 1 の1行目 |
| L8・N85 | 区切りボタンが3つの形 | 残った | 外観・Merge の方式・Markdown |
| N132・N116・N104・N130 | 前回直ったもの | 直った（保たれている） | ⌘K の Esc、`?` の列、確認の初めのフォーカス、停止の文 |
| N135・N134 | 前回直ったもの | 直った（保たれている） | 右の欄「競合 2」、変更があるときの理由の行なし |

（N62「CSS に2つの配色」は今回も見ていない）

## 新しい指摘

番号は前回から続けて N153〜。重さ: **S1** 使えない・誤解させる／**S2** プロの水準を明らかに下回る／**S3** 目に付く仕上げの粗さ／**S4** 細部。

### S1

**N153. 競合の塊の3つのボタンが縦に積まれ、コードの行に重なる**
- 再現: `/workspaces/31a1acaca94c`（demo-01）→ 右の欄「競合 2」の app.ts。1440・ライトとダークで同じ（`i-ws-conflict-open-{light,dark}-1440`・拡大 `z-ws-conflict-editor-light`）
- 何が悪いか: 塊の上の 28px の余白に「main 側を使う」だけが入り、「タスク側を使う」は1行目（`<<<<<<< HEAD`）、「両方」は2〜3行目の上に重なる。ボタンは枠も地も無い 12px の灰色の字（`btn ghost sm`・地 透明・枠 透明）で、コードの字と混ざって読めない。いま直すべき行が読めず、どこを押すかも分からない。VS Code は塊の上の1行に CodeLens「Accept Current Change | Accept Incoming Change | Accept Both Changes | Compare Changes」を横に並べ、本文に重ねない
- 直し方: Content Widget をやめ、Monaco の CodeLens（`monaco.languages.registerCodeLensProvider`＋コマンド）で塊の開始行の上に横一列で出す。続けるなら `.conflict-actions { width: max-content; white-space: nowrap; }` にし、view zone の domNode の中にボタンを置いて（クリックは `pointer-events:auto` の overlay widget を view zone の位置に合わせる）行と重ならないようにする。ボタンは `btn sm`（枠あり）にして 24px の高さ。e2e: 3つのボタンの `getBoundingClientRect().top` が同じ、どのボタンも `.view-line` と重ならない
- 優先度: 最優先

### S2

**N154. 見本の競合ファイルの印の向きが逆で、「main 側を使う」を押すとタスクの変更が残る**
- 再現: 同じ app.ts。`<<<<<<< HEAD` の側に「// base 側の src/app.ts」、`>>>>>>> demo-01` の側に「// ルーティングの見直し の変更」。画面は HEAD 側をタスク側（緑）、`>>>>>>>` 側を main 側（青）に塗り、「main 側を使う」を押すと残るのは「// ルーティングの見直し の変更」（`z-ws-conflict-chose-light`）
- 何が悪いか: 実際の「Workspace で直す」はタスクのブランチで main を取り込むので、HEAD がタスク側で画面の判定は正しい。見本の作り（lineupDemo の競合ファイル）が逆に書いている。見本は README・LP の画面写真と体験で最初に触る所で、押した名前と逆の結果になるのは信用を大きく落とす。また塊の中にどちらがどちらかの札が無く、地の色だけで判じる
- 直し方: 見本の競合ファイルを `<<<<<<< HEAD`（タスクの変更）／`=======`／`>>>>>>> main`（base 側）にする。塊の中に札を出す（`<<<<<<<` の行の右に「タスク側（このブランチ）」、`>>>>>>>` の行の右に「main 側」を `after` の装飾で）。印の行は地を少し濃く、`=======` の行はどちらの色にも入れない（いまは main 側に塗られる）。e2e: 見本で「main 側を使う」の後に残る行が「base 側」
- 優先度: 最優先（N153 と一緒に）

**N155. 印を全部消して保存しても、右の欄と Merge の理由が変わらず、次の一歩が出ない**
- 再現: 自分のサーバ（4361・見本）で app.ts を「タスク側を使う」、router.ts を「両方」で直し、それぞれ ⌘S（`i-iso-conflict-saved2-light-1440`）。右の欄は今も「競合 2 · router.ts U 競合 · app.ts U 競合」、Commit は「Stage したファイルがありません」、Merge の下は「競合を直すと押せます」（直した後なのに）。Editor の下の素の diff に「未 Stage の変更」が出るだけ
- 何が悪いか: 直したのに「直してください」と言われ、何を押せば終わるか分からない（Stage→Commit で Merge を確定）。VS Code は印が消えたファイルを「Merge Changes」から Stage へ移し、GitHub Desktop は「All conflicts resolved」と Commit merge のボタンを出す。見本は git の merge の途中の状態（MERGE_HEAD）を作っていないので「Merge を確定する」の流れに入れない
- 直し方: 競合の群の行は、印が0になったら「解決済み」（緑の札）と Stage のボタンに変える。すべて解決したら Merge の下を「2 ファイルとも直しました。Stage して Commit すると Merge できます」に、Commit のボタンを「Merge を確定する」に。見本は競合のタスクを本物の merge の途中（`git merge` の失敗後）で作る。e2e: 印を消して保存すると行の札が「解決済み」・理由の文が変わる
- 優先度: 高

### S3

**N156. 競合のボタンにキーボードで届かず、印の行に赤い波線** — `z-ws-conflict-editor-light`。ボタンは Monaco の中の Content Widget で、Tab は字下げになり届かない（tabIndex 0 だが Editor の外から順に回らない）。`<<<<<<<` `=======` `>>>>>>>` に TypeScript の赤い波線が付き、壊れたファイルに見える。CodeLens にし、⌘K に「競合: main 側を使う／タスク側を使う／両方」を足す（カーソルのある塊に効く）。競合のファイルは印の行の診断を出さない（`setModelMarkers` で消すか、そのモデルだけ検証を切る）
**N157. Merge の押せない理由が記号を並べ、折れ、解決のボタンを指さない** — `z-ws-conflict-panel-light`。「競合マーカー（<<<<<<< ======= >>>>>>>）がファイルに残っています。消して Commit してください」が 1440 で3行、1024 で4行（`i-ws-sideopen-light-1024`）、記号の途中で折れる。「消して」は手で消すことを促し、新しいボタンに触れない。「競合が 2 ファイルに残っています（app.ts・router.ts）。塊の上のボタンで選んで保存してください」にし、ファイル名を押すと開く
**N158. 1024 で `[` で重ねて開いた左の欄に幕が無く、Esc で閉じない** — `i-ws-sideopen-light-1024`。Esc の後も `.app.side-open`。重なった欄は木と見出しを隠し、どこを押せば閉じるか分からない。重ねて出すときは右に薄い幕（`--overlay` の薄い方）を敷き、Esc・幕を押す・項目を選ぶで閉じて、`[` を押す前の要素へフォーカスを戻す
**N159. Stats の図の縦軸の題「合格率」の頭が欠け、図が箱の左半分だけ** — `stats-light-1440`。題の1字目「合」が箱の左端で切れる。図は x 280〜810 で、箱（約 1150px）の右 600px が空く（N113 の直しで左を詰めた結果）。図の幅を箱の幅に合わせ（`width: 100%` と viewBox の比）、縦軸の題は軸の上に横書きで置く

### S4

**N160. 「合格1件あたりの費用 $0.925」だけ小数3桁** — `stats-light-1440`。ほかの費用はすべて2桁（$13.87・$0.44）。表示の関数を1つにして2桁に（1 ドル未満でも $0.93）
**N161. 同じ数に2つの名前（左下「同時実行 3 / 4」、New task の欄「Agent 3 / 4 実行中」）** — `home-light-1440`。しかも数は作業中・入力待ち・要対応の合計で、入力待ちと要対応は「実行中」ではない。どちらも「同時実行 3 / 4」にし、title の内訳（作業中 1・入力待ち 1・要対応 1）を両方に
**N162. Settings › Agents のモデルの列が「opus API · sonnet API · haiku API · claud…」で切れる** — `settings-agents-dark-1440`。「API」をモデルごとに繰り返し、肝心の claude-max（定額）が切れる。「API: opus・sonnet・haiku ／ 定額: claude-max」の2つにまとめる
**N163. 停止の帯の2行目が1行目をなぞり、2行目だけ等幅** — `task-stopped-dark-1440`。「Agent が停止しています（終了コード 1）」の下に等幅で「Agent が終了コード 1 で終了しました」。2行目は Agent の最後の出力の1行（無ければ出さない）にする
**N164. 1024 の Workspace で木が 160px、「workbench....」で名前が切れる** — `ws-task-dark-1024`。木の幅を名前の長さに合わせて 200px まで伸ばすか、切れた名前は title で全部出す（VS Code は欄の幅をドラッグで変えられる。区切りのドラッグがあるなら初期幅を 184px に）
**N165. チェックボックスの読み上げ名が「README.md をステージ」** — 画面の字は「Stage」「Stage を外す」に統一したが、`aria-label` だけカタカナ。「README.md を Stage」「README.md の Stage を外す」に

## 画面ごとの「道具として足りるか」（VS Code・GitHub Desktop と比べて）

| 画面 | 足りる所 | 足りない所 | 判定 |
|---|---|---|---|
| Workspace（ファイル・Editor・Terminal） | 木・タブ・⌘P・⌘⇧F・分割・Terminal の追加・保存していないタブの3つの確認・読み込み中の骨組み・1024 で左の欄を開いても Editor 572px | 素の diff の欄（N103）、重ねた左の欄が Esc で閉じない（N158）、1024 の木 160px（N164） | VS Code の7割ほど。日常の確認と小さな直しに足りる |
| Commit メッセージ欄 | 複数行・初めから案内文が見える・下書きは件名だけ・表示幅での数・押せない理由・⌘↵・merge の途中は「Merge を確定する」 | 件名と本文の区別、素のチェックボックス、Amend・Commit して Push が無い、1024 で 195px | GitHub Desktop に近い |
| Markdown のプレビュー | 3 つの表示・無害化・コードの改行 | `pre` の書体、表の見出しの揃え（N108） | VS Code の Preview に近い |
| 競合の画面と Diff | Merge が最初から止まる・ファイルそのものが開く・塊に地の色と3つの選択・サーバが 409 で止める・Agent に直させる | ボタンが行に重なる（N153）、見本で向きが逆（N154）、直した後の状態と次の一歩（N155）、キーボード・波線（N156）、タスク画面の見出し（N96） | VS Code の CodeLens と同じ作りに近づいたが、見た目で損をしている。最優先 |
| Merge・Discard・取り消し・停止・完了・タブの確認 | 問いの見出し・初めはキャンセル・Esc で元へ戻る（5種×4通り）・保存して閉じる | 取り消しの行の範囲（N120） | GitHub Desktop と同じ水準 |
| Agent を起動 | 起動先の1行・未導入は選べない・箱の Esc・claude-max に「定額」 | 頭文字の四角、モデルの初期値（N127）、✓ が無い（N141） | Cursor の Agent の起動に近い |
| `?` のキー表・Settings › キー | 同じ表の部品・Kbd 1つの形・抜けたキーが入った | — | 足りる |
| ⌘K | 操作とタスクの2群・Esc で元の要素へ | 競合の操作が無い（N156）、下にキーの案内が無い | Linear の作法に届いた |
| Workspaces の一覧 | 行全体・J/K・↵ | J の後もフォーカスが `<body>` | 足りる |
| Settings | 区分・トグル・stepper・導入手順・検証コマンドの行 | Agents の並び（N57）、モデルの列（N162）、未導入の2つの見た目（N138） | 足りる |
| Stats | 費用の合計・API 換算・2つの表の値がそろう | 図の幅と縦軸の題（N159）、未知の種類の ID（N115）、$0.925（N160） | 数字は信用できる。図の仕上げが残る |

## 直す順番（上位10件）

1. **N153・N154・N156 競合の塊の見た目と向き**（Content Widget をやめ CodeLens で塊の上の1行に横並び「main 側を使う | タスク側を使う | 両方」。ボタンは枠ありの `btn sm`・24px。見本の競合ファイルを `<<<<<<< HEAD`＝タスクの変更、`>>>>>>> main`＝base 側に直す。`<<<<<<<`・`>>>>>>>` の行の右に「タスク側（このブランチ）」「main 側」の札、`=======` の行はどちらにも塗らない。印の行の赤い波線を消す。⌘K に「競合: …を使う」3つ。e2e: 3つのボタンの top が同じで `.view-line` と重ならない、見本で「main 側を使う」の後に「base 側」が残る）— `r11/z-ws-conflict-editor-light.png`・`r11/i-ws-conflict-open-dark-1440.png`・`r11/z-ws-conflict-chose-light.png`
2. **N155・N157 直した後の状態と理由の文**（印が0の競合ファイルは行の札を「解決済み」にして Stage のボタン、すべて解決したら「2 ファイルとも直しました。Stage して Commit すると Merge できます」、Commit は「Merge を確定する」。理由の文から記号を外し「競合が 2 ファイルに残っています（app.ts・router.ts）。塊の上のボタンで選んで保存してください」、ファイル名は開くリンク。見本の競合は本物の merge の途中で作る。e2e: 保存の後に札と文が変わる）— `r11/i-iso-conflict-saved2-light-1440.png`・`r11/z-ws-conflict-panel-light.png`
3. **N96・N103 Diff と素の diff の欄**（タスク画面の競合の Diff の見出しから「左 main 側 · 右 タスク側」を消し、Workspace と同じ塊の地の色で読み取り専用に表示。Editor の下の素の diff の欄をやめ、差分タブの塊の上に Stage・取り消すを CodeLens で。素のチェックボックスを部品のチェックに）— `r11/task-conflict-light-1440.png`・`r11/i-iso-conflict-saved2-light-1440.png`
4. **N82・N53・N163 タスク画面の帯の言い直し**（要対応は見出しの下の1行を消して帯だけに、停止の帯の2行目は最後の出力の1行か無し、停止と「変更がありません」は1本の帯にまとめて右に「完了にする」）— `r11/task-attention-light-1440.png`・`r11/task-stopped-dark-1440.png`
5. **N115・N142・N143 対応表で直ったとされた残り**（Stats の空の見出しを種類の表示名か「この種類」に、「Workspace を開く」の `mono` を外す、「Agent は動いていません」を本文の書体の空の文に。テストのファイルにこの3つの項目を足す）— `r11/i-stats-feat-full-light-1440.png`・`r11/task-attention-light-1440.png`・`r11/task-stopped-dark-1440.png`
6. **N159・N160・N113 Stats の図**（図の幅を箱に合わせる、縦軸の題を軸の上に横書き、費用は全部2桁）— `r11/stats-light-1440.png`
7. **N158・N164 1024 の Workspace**（重ねた左の欄に幕・Esc・外を押して閉じる・フォーカスを戻す、木の初期幅 184px か title）— `r11/i-ws-sideopen-light-1024.png`・`r11/ws-task-dark-1024.png`
8. **L8・N85・N138・N101・N141 部品の統一**（区切りボタンを1つの形に、「未導入」を灰色の札で全画面同じに、起動の頭文字の四角を bot の印に、モデルの初期値を Settings の推奨に、選んだ行に ✓）— `r11/i-ws-merge-waiting-dark-1440.png`・`r11/z-launch-model-open-light.png`・`r11/settings-agents-dark-1440.png`
9. **N161・N162・N165・N57 言葉と並び**（「同時実行 3 / 4」に1つ・title に内訳、Settings › Agents のモデルを「API: …／定額: …」に、読み上げ名を「Stage」に、Agents を使える→未導入の順に）— `r11/home-light-1440.png`・`r11/settings-agents-dark-1440.png`
10. **N83・L3・L4・L10・N92 ダークの Diff と Terminal**（`+`・`−` を行番号から本文の左の細い列へ、ダークの Diff の地を1段にして彩度を下げる、斜線をやめて無地、Terminal の先頭の反転した記号を消す）— `r11/task-done-failed-dark-1440.png`・`r11/ws-task-dark-1024.png`

## 数えたもの・測った値

- 横スクロール: 1024・1440 × ライト・ダークの 16 画面と Workspace 6 種（88 枚）で 0
- `data-theme` が OS の設定どおり: 88 枚すべて一致
- console error・pageerror: 88 枚の撮影と操作で 0
- 確認ダイアログ: Discard・Merge・変更なしで完了・メニューからの停止・Workspace の Merge（入力待ち）を4通り（20 回）＋保存していないタブ。幅はすべて 440px。初めのフォーカスはすべてキャンセル。Esc の後、押したボタン（メニューは「その他」）へ戻る 20/20
- 競合の Workspace（demo-01・最初の状態）: 「main へ Merge」`disabled` true・title あり。`/api/tasks/demo-01` は conflictMarkers true・merging false・conflictFiles 2。app.ts を開くと `.conflict-task` 2・`.conflict-main` 3 の要素、ボタン 3（高さ 22px・12px・地 透明・枠 透明）。3つのボタンは縦に並び、2つ目と3つ目が1〜3行目に重なる
- 競合を直した後（4361）: 2 ファイルとも印 0 で保存。右の欄は「競合 2」「U 競合」のまま、Merge `disabled`・「競合を直すと押せます」、Commit「Stage したファイルがありません」
- 幅（Workspace）: 1024 既定 木 160・Editor 572・変更 219・textarea 195。1024 で `[` の後 Editor 572（左の欄 240 は重なる）、Esc の後も開いたまま。1440 は木 240・Editor 660・変更 299・textarea 275
- Commit 欄: 開いた直後 textarea clientHeight 74・scrollHeight 76（字は切れない）
- Workspace へ移った直後（demo-03）: 120・300ms 骨組み 8・`aria-busy` 3・「Terminal がありません」なし・変更の数なし・「main へ Merge」`disabled`。800ms 骨組み 0・同じボタンが押せる
- トースト: 「保存しました」x 764・幅 360・y 837。Merge x 1153 から。重なりなし
- `?`（Workspace）: Kbd 33 個、地・枠・高さの組は1種類（ライト・ダーク）。2行に折れる説明 0
- Agent を起動: Agent 5（未導入 2）、モデル 5（「CLI の既定モデル」が選択、「claude-max · 定額」）。Esc で「Agent を起動」へ
- Workspaces の一覧: J で1行目が選ばれ、J J ↵ で2行目の Workspace（demo-02）が開く。行の右寄りを押して開く
- Stats（30日）: 不具合修正 19 件・$13.87・合格1件あたり $0.925・API 換算 ≈$0.35。すべての組み合わせの API の4組に値あり。`?kind=feature` は「過去 30 日のfeatureの実績はありません」
- 「…」のメニュー（作業中のタスク）: 6 項目・区切り 0・キーの表示 0

## 撮った画像（`r11/`）

- 素の画面（`-light-`・`-dark-` × `1024`・`1440`）: `home`・`task-attention`（demo-02）・`task-waiting`（demo-03）・`task-working`（demo-04）・`task-stopped`（demo-05）・`task-conflict`（demo-01）・`task-done`（demo-06）・`task-done-failed`（demo-08）・`task-discarded`（demo-10）・`stats`・`workspaces`・`settings-{general,agents,tasks,config,keys}`・`ws-{task,main,conflict,stopped,attention,working}`
- 確認（4 通り）: `i-discard-*`・`i-merge-*`・`i-complete-nochange-*`・`i-stop-menu-*`・`i-ws-merge-waiting-*`
- 競合（4330）: `i-ws-conflict-{light,dark}-1440`・`i-ws-conflict-open-{light,dark}-1440`・`i-ws-conflict-chose-light-1440`、拡大 `z-ws-conflict-editor-light`・`z-ws-conflict-chose-light`・`z-ws-conflict-panel-light`
- 競合を直した後・保存・確認（4361）: `i-iso-conflict-saved{1,2}-light-1440`・`i-iso-conflict-ready-light-1440`・`z-iso-conflict-ready-light`・`i-iso-save-toast-light-1440`・`i-iso-commit-draft-light-1440`・`i-iso-commit-staged-light-1024`・`i-iso-confirm-unsaved-light-1440`・`z-iso-confirm-unsaved-light`
- 幅・読み込み: `i-ws-sideopen-light-{1024,1440}`・`i-ws-load-{120,300,800}ms-light-1440`
- `?`・C・⌘K・起動: `i-keyhelp-ws-{light,dark}-1440`、`i-c-home-light-1440`、`i-cmdk-light-1440`、`z-launch-main-{light,dark}`・`z-launch-model-open-{light,dark}`
- Stats・一覧: `i-stats-all-full-light-1440`・`i-stats-feat-full-light-1440`・`i-workspaces-j-light-1440`

確かめられなかったもの: 「Workspace で直す」を押した後の本物の merge の途中（押すと見本の状態が変わる。4361 でも Commit・Merge は実行していない）、解消済みの状態の帯（N109）、塊の取り消しの確認（N120）、Workspace の停止の確認の画面（見本に動く Agent が無い）、Markdown の表・コードの塊の細部、実データでの未導入・承認待ち、初回（使える Agent が0）の画面、実データの xterm での ⌘J、WebKit、Electron の実機、ハイコントラスト（`prefers-contrast: more`）。
