# Lineup 画面レビュー 第5回（デザイン部・2026-12-18）

- 対象: main の `f28aa8e`（第5版L のライトモード T1〜T8 を統合した後）。ソースは変更していない
- 見た画面: 見本データの開発サーバ（ポート 4330。起動は最後のコミットより後で、サーバ側も最新）。1024×700 と 1440×900（deviceScaleFactor 1。細部は 2 倍で切り抜き）。Playwright＋Chromium。外観は `colorScheme`（OS の設定＝System）で light / dark を切り替え、Settings › 一般の「Light」でも切り替えた。Mac アプリの見た目は Electron の UA で `.mac-app` を効かせ、窓のボタン（x=16・36・56、y=17、12px）を重ねて確かめた
- 正とするもの: 設計 v3（`docs/design/design-spec.md`。今回 4.3「ライトの色」が増えた）と見本 `docs/design/mockups/*.png`。開発側の対応表 `docs/design/review-r4-fixes.md` と突き合わせた
- 比べた相手: Linear・Raycast・Cursor・Vercel ダッシュボード・GitHub（いずれもライトとダーク。2026-12 時点）
- 画像: `docs/design/r5/`（151 枚）。素の画面は `{画面}-{light|dark}-{幅}.png`、操作は `i-*`、拡大は `z-*`
- サーバ・データ: 4330 のサーバは止めていない。確認ダイアログはすべて Esc で閉じ、Merge・Discard は実行していない（終了時に demo-01 競合・demo-02 作業中・demo-06 完了のまま、57 件）

## 総評: 72 点 / 100（前回 68 点から +4）

| 観点 | 配点 | 第1回 | 第2回 | 第3回 | 第4回 | 今回 | 理由（要点） |
|---|---|---|---|---|---|---|---|
| 視覚の一貫性 | 15 | 7 | 9 | 9 | 10 | 11 | ライトがほぼ全画面に同じ変数で入り、直書きの色が減った。一方、**ライトの `--border-strong`（#767c88・4.19:1）を飾りの線にも使うため、⌘K の枠・選択の箱・ボタンに乗ったときの枠が濃い灰の輪になる**。Workspace の画面は今回も旧い見た目（ライトでも青い下線のタブ・右端で切れる丸） |
| 情報の優先順位 | 15 | 9 | 10 | 10 | 11 | 11 | 停止は今も帯（128px）に出力4行。一覧の理由は長文のまま。確認ダイアログに Workspace の ID（`a1265e73b1d1`）がそのまま出る |
| 操作の分かりやすさと手数 | 15 | 6 | 9 | 10 | 11 | 11 | ⌘K の並び・見出し・印、浮く入力欄のキーの二重表示、`?` が全画面で効く、が直った。ホームの C・`?compose=1` は今も浮く入力欄。外観の切り替えは押すとすぐ変わり、OS の変更にも再読み込みなしで追従する |
| 状態の見え方 | 15 | 6 | 8 | 10 | 10 | 11 | **Diff が 1440 で左右・1024 で上下になり、競合も左右で出る**（N44 直った）。一方、**画面を移った直後は本文全体が素の「読み込み中…」1行**、初めて開いたときは左の欄が「repository」「Tasks 0」「Workspaces 0」と偽の値を出す。ライトでは「入力待ち」と「要対応」の色が近い |
| フィードバック | 10 | 5 | 6 | 6 | 7 | 7 | 確認ダイアログを閉じた後のフォーカスは今も `<body>`。同じトースト「サーバーに接続できません」が3枚重なったのを1度見た |
| キーボード・フォーカス・a11y | 15 | 7 | 8 | 8 | 9 | 10 | `?`・⌘J がそろった。ライトのフォーカスの輪（`--focus-ring` #1f5fd6・5.73:1）は十分見える。外観の切り替えは `aria-pressed` のボタン3つで、←→ で動かない。**ライトでは乗った行と選んだ行の地の差が 1.04:1 で、Settings の区分などで今どこにいるかが分からない** |
| 文言・仕上げ・幅 | 15 | 10 | 10 | 9 | 10 | 11 | Mac の左上が直った（「demo-repo」全文 75px、検索 28×28）。「もっと見る」・Workspaces の行の高さ・Settings › タスクのバッククォートは残った |

テーマ別の印象（同じ物差しで）: **ダーク 73 点・ライト 70 点**。ライトは変数の値と対比の検査（4.3 の表）はよくできていて、文字の読みやすさは Linear・GitHub のライトと並ぶ。差が出ているのは「段差の設計」で、ダークの値の役割（hover と active の差、`--border-strong` が飾りの線）をそのままライトに移した所が崩れている。比べた相手との距離は、Linear・Raycast を 95、Vercel 92、GitHub 88、Cursor 85 として、Tasks の一覧・⌘K・メニュー・Settings の静止画はライトでも 80 点前後、Diff を読む所はライトで 60 点台（構文の色が無く、緑が2段で濃い）。

## CEO が直させた所（崩れていないか・ライトとダーク）

| 項目 | ダーク | ライト | 確かめたこと（画像） |
|---|---|---|---|
| ⌘K の幕と角 | 保たれている | **一部崩れた** | 幕はダーク 黒 32%、ライト `rgb(15 17 21 / .22)`。角丸 8px、角の外にはみ出すものなし（`z-cmdk-corner-light`）。ライトは枠が `--border-strong` #767c88 で、白い箱の周りに濃い灰の輪が出る（L1）。幕でページ全体が #cacbcc 相当の灰になる（L5） |
| 一覧の字下げ | 保たれている | 保たれている | 題名 x=322、群の見出しの文字 x=308（`z-home-indent-light`）。「もっと見る」は x=286 で列とずれる（N65、前回 300 より左へ） |
| 選択の箱の行の角 | 保たれている | 保たれている | 箱 8px・行 4px で同心。ただし開いた直後、選んだ行に 2px の青い輪（`:focus-visible`）が出る（N72。`i-home-agentmenu-light-1440`） |
| Mac の窓のボタンと左上 | **直った** | **直った** | `.mac-app` で頭文字を隠し左 76px。「demo-repo」全文（必要 75px・取れた 75px）、検索ボタン 28×28、窓のボタンと重ならない（`z-mac-titlebar-light`・`-dark`）。長い名前は「…」で切れ title あり |
| トグル | 保たれている | 保たれている | 32×18、つまみ 14px、オンで `--accent`。Tab で 2px の輪（`z-settings-switch-focus-light`） |
| 数値の stepper | 保たれている | 保たれている | 116×32。値の欄のフォーカスは外枠の輪（`z-settings-stepper-focus-light`） |
| Settings › Agents の行と詳細・レスポンシブ | 保たれている | 保たれている | 1440 は5列、1024 は「Agent｜状態｜実績」で詳細は縦（`i-settings-agents-open-light-1024`）。並び順は N57 のまま |
| 左下の Settings | 保たれている | 保たれている | 92×28、角丸 6px、Settings 表示中は地 `--bg-active`。右の「Lineup」の文字は残る（N50） |

## 開発側の対応表（`review-r4-fixes.md`）と画面が食い違う所

| 対応表の記述 | 画面で確かめたこと | 画像 |
|---|---|---|
| r4-#5（N46）読み込み直後に骨組み（`diff-skeleton`）を出す | 一覧から競合のタスクを押して 120ms で撮ると、`.diff-skeleton` は無く、本文全体が素の「読み込み中…」1行（左上 x=240・y=24、余白なし）。パンくず・上の帯も消える | `i-task-nav-120ms-light-1440` |
| r4-#2（N52・N28）Monaco の配色を 4.1 の値に | テーマの色の値は入った（ライトも 4.3 のとおり）。しかし Diff・File とも行の中の span が1つで、**構文の色が1つも付かない**（`const` `return` コメントがすべて `--text-primary`）。`}` は Monaco 既定の「対応しない括弧」`rgba(255 18 18 / .8)` | `z-diff-light`・`i-task-file-light-1440` |
| r4-#3（N47）浮く入力欄の上の空き | 空きは消えた。ただしホームで C・`?compose=1` を押すと今も浮く入力欄が開き、上の入力欄が隠れる（設計 2.1・8.7 は「ホームなら上の入力欄へ」） | `compose-light-1440` |
| r4-#4 浮く入力欄・⌘K を閉じるとフォーカスが元へ | 確認ダイアログ（Discard を Enter で開き Esc）では `<body>` に落ちる | — |
| r4-#1（9・N62）旧配色を除く | 旧い変数は新しい変数の別名になった。しかし `styles.css` の後半に `--state-*`・`--bg`・`--text`・`--focus`・`--replace-*` と `--agent-*` の直書きの値（52 か所）が残り、ライトの `[data-theme="light"]` にも同じ旧い名前を足している。Workspace の画面の見た目は第1回のまま | `workspace-task-light-1440` |

## 第4回の指摘の判定

判定: **直った 6件**／**一部 7件**／**残った 13件**（N44〜N66 の 22件＋前回の上位10件に入っていた古い指摘 4件）。

| # | 指摘 | 判定 | 今の状態・残っていること |
|---|---|---|---|
| N44 | Diff がいつも1列・競合の左右 | 直った | 1440 は左右（エディタ 880px）、1024 は上下。競合の帯「左 main 側 · 右 タスク側」と本文が合う。競合の印を追加の行で出さない（`task-conflict-*-1440`） |
| N46 | 読み込み直後の偽の空の状態 | 一部 | 偽の「変更ファイルなし」は出なくなったが、代わりに本文全体が素の文字1行（新 N67） |
| N47 | ホームの C で浮く入力欄 | 残った | 上の表 |
| N48 | 浮く入力欄のキーの二重表示・種類の縮み | 一部 | 二重表示と縮みは直った。Base branch の書き方はホーム「Base branch main」、浮く入力欄「main」で違う |
| N49 | Mac の左上の名前の切れ | 直った | 上の表 |
| N50 | `?` が Workspace だけ・左下の `?` が飾り | 一部 | `?` は全画面で開き、左下の `?` は `<button>` の中になった。「Lineup」の文字は残る。表の中身と見た目は N71 |
| N51 | Terminal のキーが2つ | 直った | 帯・Settings › キー・下の帯とも ⌘J |
| N52 | Monaco の配色 | 一部 | 上の表。加えて Diff で行のハイライト（`--bg-hover`）がカーソル行に出る、全行が変わった塊で緑が2段（ライトで目立つ。L3） |
| N53 | 停止・競合の追加の指示・停止の出力が2回 | 残った | 停止は帯に出力4行（128px、印が縦中央で見出しとそろわない）、Terminal には「Agent は動いていません」。競合・停止とも「Agent に追加の指示を送る」が出る（`task-stopped-*-1440`・`task-conflict-*-1440`） |
| N54 | Discard 済みの Diff の一覧が押せる見た目 | 残った | `src/export.ts` の行に `--bg-active` の地（選んだ見た目）（`task-discarded-light-1440`） |
| N55 | ⌘K の並び・印・見出し | 直った | 要対応→競合→入力待ち→作業中、印 14px、「操作」「タスク」の見出し、「Settings を開く」（`i-cmdk-light-1440`）。角丸 8px は対応表どおり意図 |
| N56 | 閉じた後のフォーカス | 一部 | 上の表（確認ダイアログ） |
| N57 | Agents の並び・未導入が開く | 残った | Claude Code・Gemini CLI・Aider（未導入・開く）・Codex CLI・Ollama（未導入・開く） |
| N58 | 1024 で `[` が本文を押す | 残った | 本文が右へ押され、経過・費用の列が窓の外で切れる（`i-rail-open-light-1024`） |
| N59 | Settings の説明が実装の説明 | 残った | 「−・＋ か ↑↓ で変えるとすぐ保存します。直接入れた数は…」、タスクの区分のバッククォート |
| N60 | Stats の期間の表記 | 残った | 「7日 30日 90日 すべて」、選んだ行に左の青い線（`z-stats-period-open-light`） |
| N62 | CSS に2つの配色 | 一部 | 上の表 |
| N63 | 絞り込み0件で列見出し | 残った | 列見出しの下に「条件に合うタスクがありません。」だけ。「絞り込みを外す」なし |
| N64 | 「…」のメニューと F2 | 残った | 幅 220px、区切り 0、F2 の表示なし、F2 を押してもフォーカスは `BUTTON` のまま |
| N65 | 「もっと見る」が列とずれる | 残った | x=286（題名 x=322） |
| N66 | Workspaces の行の高さ | 残った | 36.5px と 38.5px |
| 9・N23 | Workspace の画面 | 残った | 全幅の「新規ファイル」、Merge の方式の丸2つが右端 x=1432 で半分切れ、文字が無い。同じ `src/settings.ts` がタスク画面では 26 行、Workspace では 3 行 |
| N6 | Terminal の上の空き | 残った | 出力が下に寄り、上に約 190px の空き（ライトでは `--bg-inset` の灰の面が大きく見える） |
| 18・19 | 一覧の理由が長文・「$0.925」 | 残った | 「確認画面が出ています。…」、Stats の「$0.925」 |
| N20 | Diff の一覧が `M`・`U` | 残った | 帯は札「変更」「競合」、左の一覧は `M`・`U` |

## ライトモードの指摘

重さ: **S1** 使えない・誤解させる／**S2** プロの水準を明らかに下回る／**S3** 目に付く仕上げの粗さ／**S4** 細部。

### S2

**L1. ライトの `--border-strong` が文字に近い濃さで、飾りの線に使った所が重くなる**
- 再現: ライトで ⌘K（`i-cmdk-light-1440`）、Stats の期間を開く（`z-stats-period-open-light`）、タスク画面の「検証を実行」に乗る（`z-btn-hover-light`）
- 測った値: ライト #767c88 は白に 4.19:1（ダークの #3b3e45 は `--bg-canvas` に 1.72:1）。使う所は `styles.css` の 15 か所。飾りとして使うもの（`.modal.command-palette`・`.palette`・`.select-list` の枠、`.btn:hover`・`.chip:hover` の枠、`.repo-mark`、`.rel-time` の点線）と、操作の部品として 3:1 が要るもの（`.switch` のオフの地、`.radio i`、`input.check`）が同じ変数
- 何が悪いか: 白い ⌘K・選択の箱が濃い灰の輪で囲まれ、乗っただけのボタンがフォーカスの輪のように見える。Linear・GitHub のライトは、浮く部品の枠を薄い線（白に 1.3〜1.5:1）＋影で出し、濃い線は使わない
- 直し方: 役割で変数を分ける
  - `--border-strong`（飾りの強い線）: ライト `#b8bec8`（1.87:1）、ダークは今の `#3b3e45` のまま
  - 新しく `--border-control`（操作の部品の輪郭・3:1 以上）: ライト `#8c939e`（3.10:1）、ダーク `#5a5e66`。`.switch` のオフの地・`.radio i`・`input.check`・`input.radio-dot` をこちらへ
  - ⌘K・`.palette`・`.select-list` の枠は `--border`（ほかの浮く部品と同じ）にそろえ、浮きは影で出す（L5）
  - 4.3 の表に `--border-control` の行（対比先 `--bg-canvas`・必要比 3）を足し、`--border-strong` の用途を「線（装飾）」に直す
- 優先度: 最優先（変数2つで全画面に効く）

**L2. ライトで「乗った行」と「選んだ行」の地がほぼ同じ（1.04:1）**
- 再現: Settings › 一般を開き、左の区分の「タスク」に乗る（`z-subnav-hover-vs-selected-light`）。選んでいる「一般」と乗った「タスク」が同じ見た目。タスク画面の Diff の一覧、左の欄の Tasks も同じ
- 測った値: `--bg-hover` #eef0f3（白に 1.14:1）、`--bg-active` #e9ecf0。差は 1.038:1。ダークは 1.088:1 で、ダークでも区分の欄は見分けにくい（`z-subnav-hover-vs-selected-dark`）。ホームの一覧は選んだ行に左 2px の青い線があるので区別できる
- 直し方: ライト `--bg-hover: #f3f4f6`（白に 1.10:1）・`--bg-active: #e4e8ee`（hover に 1.12:1、`--text-tertiary` を乗せて 5.21:1 で AA のまま）。さらに選んだ行の文字を `--text-primary`・`--weight-medium`、選んでいない行を `--text-secondary` にして、地の差だけに頼らない（`.subnav a[aria-current="page"]`、`.nav-item.active`、`.chg-row.selected`）。4.3 の表の `--bg-hover`・`--bg-active` の値と、`--text-*` の対 `--bg-active` の測定比を書き直す
- 優先度: 高

**L3. ライトの Diff で緑・赤が2段になり、塊の大部分が濃い色の面になる**
- 再現: ライトで `/tasks/demo-06`（`task-done-light-1440`）・`/tasks/demo-04`（`task-working-light-1440`）・拡大 `z-diff-light`
- 測った値: 行の地 `--diff-add-bg` は白に重ねて #e0f0e7、文字の地（`diffEditor.insertedTextBackground`＝`--diff-add` の 25%）を重ねると #aed0bd。2段の差 1.42:1。行全体が変わった行でも文字の地が行の端まで付き、同じ塊の中で 3〜7 行は薄く 8〜25 行は濃い。削除も #f9e4e6 と #e7b4b8
- 何が悪いか: ダークでは目立たなかった問題が、白地では「濃い緑の帯」になって読む邪魔をする。GitHub のライトは行の地を薄く、文字の地は本当に変わった語だけに付ける
- 直し方: ライトだけ文字の地を薄くする（`diffEditor.insertedTextBackground` を `--diff-add` の 12%＝`#17703f1f`、`removedTextBackground` を `--diff-del` の 12%＝`#b0242d1f`）。ダークは 18% に下げる。Diff エディタに `renderLineHighlight: 'none'`（読むだけの Diff でカーソル行の灰を出さない）。4.3 の Monaco の表の該当行を書き換える
- 優先度: 高（N52 と同時に）

**L4. Diff・File に構文の色が無い（ライトで黒一色の壁になる）**
- 再現: どのタスクでも Diff・File。ページで `.monaco-editor .view-line span span` を数えると1行に1つで、色は `--text-primary`（`z-diff-light`・`i-task-file-light-1440`）
- 何が悪いか: 4.3 で `--syntax-*` のライトの値（AA）まで決めたのに使われていない。`}` だけが既定の赤（`rgba(255 18 18 / .8)`）で、白地では誤りの印に見える
- 直し方: Diff の original / modified、File の model を、拡張子からの `language` で作る（`monaco.editor.createModel(text, languageFromPath(path), uri)`。`.ts` → `typescript`、`.json`・`.md`・`.css` も）。`bracketPairColorization: { enabled: false }`、テーマの colors に `editorBracketHighlight.unexpectedBracket.foreground`＝`--text-primary`。検査に「Diff の中に `--syntax-keyword` の色の span が1つ以上」を足す
- 優先度: 高

### S3

**L5. ライトの幕が濃く、後ろの画面が泥のような灰になる**
- 再現: ライトで確認ダイアログ（`i-confirm-discard-light-1440`）・⌘K（`i-cmdk-light-1440`）・浮く入力欄（`i-task-compose-light-1440`）
- 測った値: 確認の幕 `--overlay` `rgb(15 17 21 / .45)` で白が #939496、⌘K・浮く入力欄の幕 `--overlay-soft` `.22` で白が #cacbcc。Diff の緑は灰緑に濁る。影 `--shadow-popover` は `0 8px 24px rgb(16 24 40 / .16)` の1層
- 何が悪いか: 4.3 の「意図的な例外」で暗色の幕にすると決めたこと自体はよいが、ダークの濃さ（.60 / .32）をほぼそのまま比で下げただけで、白地での見え方を合わせていない。Linear・Raycast のライトの ⌘K は後ろを少し落とす程度で、箱は影で浮かせる
- 直し方: ライト `--overlay: rgb(15 17 21 / .32)`、`--overlay-soft: rgb(15 17 21 / .12)`。影を2層に: `--shadow-popover: 0 0 0 1px rgb(16 24 40 / .04), 0 12px 32px rgb(16 24 40 / .14)`（`--shadow-menu`・`--shadow-palette` も同じ形で 0.12 / 0.16）。設計 3 の「影」の行にライトの値を足す
- 優先度: 中

**L6. 状態の帯・札の地がダークの色の直書きで、停止の帯には色が無い**
- 再現: ライトで要対応・入力待ち・競合の帯（`z-band-light`・`z-conflict-band-light`）、停止の帯（`task-stopped-light-1440`）
- 測った値: `.band.attention { --band-bg: rgb(242 136 75 / .10) }` などダークの状態の色の RGB が直書き（`.band.*` 4行、`.fstat.*` 4行、ほか `rgb(47 107 232 / .08)` 等。変数の定義と旧い節を除いても 33 か所）。ライトの `--status-attention` #ad4608 と色相がずれる。`.band.stopped` が無く、停止の帯は地なし・印 `--text-secondary`
- 直し方: `--band-bg: color-mix(in srgb, var(--status-attention) 10%, transparent); --band-line: color-mix(in srgb, var(--status-attention) 35%, transparent)` の形にし、テーマで変数を変えれば帯も変わるようにする。`.fstat.*` も同じ（12%）。停止の帯は N53 のとおり帯をやめ Terminal に出すが、残すなら `.band.stopped` を同じ形で足す。設計 12 の「数えて0件」に「`.band`・`.fstat` の `rgb(` 直書き 0」を足す
- 優先度: 中

**L7. ライトで「要対応」と「入力待ち」の色が近い**
- 再現: ライトのホーム（`home-light-1440`）の左の欄と一覧の印。要対応 #ad4608（色相 23°）と入力待ち #86560a（37°）がどちらも茶橙に見え、印の形でしか分からない。Stats の合格率 75% の棒も入力待ちの色で茶色
- 測った値: ダークは要対応 #f2884b（橙）と入力待ち #e5b54a（黄）で色相が離れている
- 直し方: ライトの `--status-waiting` を `#7a6300`（白に 5.81:1、色相 約 49° の黄土）にし、ダークの「黄」に寄せる。xterm の `yellow` も同じ値に。Stats の棒の色は状態の色でなく `--text-tertiary`（基準未満）／`--status-done`（基準以上）の2つにする
- 優先度: 中

**L8. 外観の切り替えが、離れたチップ3つで、設計書にも無い**
- 再現: Settings › 一般（`z-settings-controls-light`）。System・Light・Dark が 4px 空いたチップ（`.chip`・`aria-pressed`）。Tab で1つずつ止まり、←→ では動かない
- 直し方: 1つの区切りボタン（segmented）にする: 外枠 `--border`・角丸 `--radius-md`・高さ 28px・内側 2px、各項目 26px・左右 10px、選んだ項目は地 `--bg-elevated`＋影 `0 1px 2px rgb(16 24 40 / .08)`（ダークは地 `--bg-active`）。`role="radiogroup"`・各 `role="radio"` `aria-checked`、←→ で移り選ぶ（7.23 の `RadioList` と同じキー）。設計 9.5.1 の表の先頭に「外観｜テーマ｜System / Light / Dark｜Mac の設定に合わせるか、明るい／暗いを選びます。」の行を足す
- 優先度: 中

### S4

**L9. Workspace の画面はライトでも旧い見た目** — Terminal のタブに 2px の青い下線、「Agent を起動」が primary で帯の中、Terminal の面が左右 4px 内側に入った灰の箱、Merge の方式の丸が右端で半分切れる（`workspace-task-light-1440`）。9・N62 で作り直すときにライトも同時に見る
**L10. Diff の斜線（`diffEditor.diagonalFill`）がライトで面として目立つ** — 左右表示の空き側が全面斜線（`task-done-light-1440`）。ライトでは `--bg-app` の無地にする（GitHub と同じ）。Monaco は `diffEditor.diagonalFill` を透明にし、`.diagonal-fill` に `background: var(--bg-app)` を当てる

## 新しい指摘（ライト・ダーク共通）

番号は前回から続けて N67〜。

### S2

**N67. 画面を移った直後と初めて開いたときの読み込み中が、素の文字と偽の値**
- 再現: ホームで左の欄の「ルーティングの見直し」を押して 120ms で撮る（`i-task-nav-120ms-light-1440`）。本文全体が消え、左上 x=240・y=24 に「読み込み中…」だけ（余白なし・上の帯なし）。アドレスを直接開いて 250ms（`i-task-demo-01-250ms-light-1440`）では、左の欄も「R repository」「Tasks 0」「Workspaces 0」「Agent 0 / 4 実行中」と偽の値
- 何が悪いか: 0 件・別の名前のリポジトリと一瞬読める。7.12 は「骨組みで形を保つ・0 と書かない」。前回の N46 を直したときに、Diff の欄でなく画面全体が素の文字になった
- 直し方: タスク画面は上の帯（48px）とパンくず（一覧で持っている題名を先に出す）を先に描き、左の情報欄は区画の骨組み（7.12：高さ 12px・角丸 `--radius-sm`・地 `--bg-hover`）、右は `diff-skeleton`。左の欄は、読み込み前はリポジトリ名・件数を描かない（名前の位置に幅 96px の骨組み、件数は空）。「読み込み中…」の文字は 400ms を超えたときだけ、骨組みの下に `--text-tertiary` で
- 優先度: 高

### S3

**N68. 確認ダイアログに Workspace の ID がそのまま出る** — `/tasks/demo-02` の Discard（`i-confirm-discard-light-1440`）。「Workspace a1265e73b1d1 と、まだ Merge していない変更（2 ファイル）を削除します。」。ID は利用者に意味がない。ブランチ名 `<code>demo/demo-02</code>`（等幅 12px・地 `--bg-inset`）にし、「Workspace（demo/demo-02）と…」とする
**N69. 停止のタスクで 0 ファイルなのに Merge が押せる** — `/tasks/demo-05`（`task-stopped-light-1440`）。変更 0・+0 −0 で Merge が通常のボタン。9.3.2 の条件に「変更が 0 のときは `disabled`、title『変更がありません』」を足す
**N70. 同じトースト「サーバーに接続できません」が3枚重なった** — 続けて画面を移したあと1度だけ出た（`i-task-file-light-1440` の右下。再現はできなかった）。7.14 のとおり接続の失敗はトーストでなく `ConnectionLine` に出し、同じ文のトーストは1枚にまとめて「×3」を付ける
**N71. `?` のキー表の中身が Workspace 向けで、キーの見た目が2種類** — ホームで `?`（`i-keyhelp-light-1440`）。中身は「移動・保存 ⌘S・ファイル名で開く ⌘P・全体検索 ⌘⇧F・⌘J・?・Esc」で、ホームで使う C・↵・/・⌘K・[ が無い。J K は白地に枠、⌘S などは灰の塗り（ライトでは無効に見える）。「閉じる (Esc)」は素のボタンで四角い輪。直し方: 中身は Settings › キーと同じ `KEY_DEFS` から、今の画面で効くものを上に（見出し「この画面」「どこでも」12px `--text-tertiary`）。キーはすべて `<Kbd>`（7.2）。閉じるは見出しの右に ghost sm のアイコンボタン（lucide `X` 14px）と `Esc` の Kbd
**N72. 選択の箱をクリックで開くと、選んだ行に青い輪が出る** — ホームの「Agent · モデル」（`i-home-agentmenu-light-1440`）。開いたときに行へ `focus()` するため `:focus-visible` が付く。マウスで開いたときは輪を出さず地 `--bg-active` だけ（`focus({ focusVisible: false })`、または一覧に `aria-activedescendant` を使い行にフォーカスを移さない）

### S4

**N73. Settings › キーの「Settings」の行だけ太字** — `settings-keys-light-1440`。ほかの行と同じ `--weight-regular` に
**N74. Workspaces の表の左端が上の帯とそろわない** — 見出し「Workspaces」x=264、表の名前 x=252（`workspaces-light-1440`）。表のセルの左の余白を `--space-6`（24px）に

## 直す順番（上位10件）

1. **L1・L2 ライトの線と地の段差**（`--border-strong` を飾り用 #b8bec8 に、操作の部品用 `--border-control` #8c939e を新設、`--bg-hover` #f3f4f6・`--bg-active` #e4e8ee、選んだ行の文字の太さ）
2. **L4・L3・N52 Diff を読める道具に**（model に `language`、括弧の色を消す、文字の地を 12%、`renderLineHighlight: 'none'`）
3. **N67・N46 読み込み中**（上の帯とパンくずを先に、骨組み、左の欄に偽の「repository」「0」を出さない）
4. **9・N62・N23・L9 Workspace の画面を 9.9 で作り直す**（ライトとダークを同時に。丸の切れ、旧い変数の節を消す）
5. **N47 ホームの C・`?compose=1` は上の入力欄へ**（`composeTarget(page)`）
6. **L6・N53 状態の帯**（`color-mix` で変数から、停止は Terminal へ、Agent が動いていないときに追加の指示の欄を出さない）
7. **L5 ライトの幕と影**（`--overlay` .32・`--overlay-soft` .12・影2層）
8. **L7 ライトの入力待ちの色**（`--status-waiting` #7a6300、Stats の棒は状態の色を使わない）
9. **N56・N68・N71 ダイアログ**（確認を閉じたらフォーカスを戻す、ID でなくブランチ名、キー表の中身と `<Kbd>`）
10. **L8・N59・N57・N60 Settings**（外観を区切りボタン＋設計書に行、説明文、Agents の並び、期間の表記）

## 数えたもの・測った値

- 横スクロール: 1024・1440 × ライト・ダークの全 20 画面（80 枚）で 0。console error・pageerror 0
- `data-theme` が OS の設定どおり: 80 枚すべて一致。Settings で Light を選ぶと OS がダークでも light になり保存される。タスク画面を開いたまま OS をダーク→ライトにすると、再読み込みなしで Monaco の地が #ffffff に変わる（`i-live-os-to-light-1440`）。読み込みの初めのフレームから `data-theme` が付いている（白黒の点滅なし）
- 絵文字 0、`animation`・`@keyframes` 0、CSS の `gradient(` 0（Monaco の斜線は L10）
- `styles.css` の直書きの色（変数の定義を除く範囲）: 52 か所（旧い節の `--state-*` 等を含む）。部品の `.tsx` に 16 進の色 0

ライトの対比（白地＝`--bg-canvas`。半透明は白に重ねて測った）:

| 組み合わせ | 比 | 判定 |
|---|---|---|
| `--text-primary` #16181d / 追加の行＋文字の地（#aed0bd） | 10.62:1 | 読めるが地が2段（L3） |
| 追加の文字の地 / 追加の行の地 | 1.42:1 | 段差が大きすぎる（L3） |
| `--bg-active` / `--bg-hover` | 1.038:1 | 見分けられない（L2。ダーク 1.088:1） |
| `--bg-hover` / `--bg-canvas` | 1.14:1 | 良い |
| `--border` #d5d9e0 / `--bg-canvas` | 1.42:1 | 飾りの線として良い |
| `--border-strong` #767c88 / `--bg-canvas` | 4.19:1 | 飾りに使うには濃い（L1。ダーク 1.72:1） |
| `--text-tertiary` / 各状態の帯の地（10%） | 5.46〜5.56:1 | AA |
| 状態の色 / 自分の帯の地 | 4.95〜5.53:1 | AA |
| `--status-attention` / `--status-stopped` | 1.03:1 | 色相で分かれる（23° と 357°）。入力待ち（37°）とは近い（L7） |
| `--text-disabled` / `--bg-active`（無効の Merge） | 3.35:1 | 3:1 以上 |
| 幕 .45 / .22 を白に重ねた色 | #939496 / #cacbcc | 濃い（L5） |

## 撮った画像（`docs/design/r5/`）

- 素の画面（`-light-`・`-dark-` × `1024`・`1440`）: `home`・`compose`・`task-attention`（demo-02）・`task-waiting`（demo-03）・`task-working`（demo-04）・`task-stopped`（demo-05）・`task-conflict`（demo-01）・`task-done`（demo-06）・`task-done-failed`（demo-08）・`task-discarded`（demo-10）・`stats`・`workspaces`・`workspace-task`・`workspace-main`・`workspace-conflict`・`settings-{general,agents,tasks,config,keys}`
- 操作（`i-*`、ライトとダーク）: ⌘K（開く・検索・1024）、`?` のキー表、ホーム（乗った行と選んだ行・入力欄のフォーカスと Tab・Agent · モデルの箱・絞り込み0件）、タスク画面（「…」・Discard と Merge の確認・File・浮く入力欄）、Workspace の `?file=`、1024 の `[`、Settings › Agents を 1024 で開く、OS の外観をその場で変える、Settings で Light を選ぶ、移った直後 120ms・開いて 250ms
- 拡大（`z-*`、2倍）: ⌘K の角、一覧の字下げ、左下、Web と Mac の左上、Diff、帯、Settings の部品とフォーカス、ボタンに乗る、Diff の一覧に乗る、期間の箱、区分の乗ると選ぶ

確かめられなかったもの: 初回（使える Agent が0）・承認待ちの画面（環境を作らなかった）、開始した後の行とトースト（Agent を起動しないため開始しなかった）、WebKit、Electron の実機（`nativeTheme` と窓の地の色の同期は UA の代用では見られない）、ハイコントラスト（`prefers-contrast: more`）。
