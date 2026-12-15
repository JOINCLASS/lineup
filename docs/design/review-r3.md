# Lineup 画面レビュー 第3回（デザイン部・2026-12-15）

- 対象: `~/workspace/ai-workbench` の main（`09e8c80`。第5版H〔review-r2 の対応〕・第5版I を統合した後）。レビューの途中で `454c918`（「New task の入力欄を開いた瞬間から出す・⌘K の入力欄の四角い枠を消し幕を薄くする」）が入ったため、⌘K と浮く入力欄だけはその版でも確かめ直した（`*-454c918-1440.png`）。リポジトリのファイルは編集していない
- 起動
  - 見本データ: `WORKBENCH_DEV_NO_TOKEN=1 LINEUP_DEMO=1 npm run dev`（4330）
  - タスク0（Agent あり）: 空の一時リポジトリ＋空の設定フォルダ（`WORKBENCH_CONFIG_DIR`）で 4341。途中で `workbench.config.json`（検証コマンド2つ・setup・自作 Agent・モデル）を置いて承認待ちを作った
  - 初回（使える Agent が0）: PATH を node と git だけにして 4342
- 撮影: Playwright＋Chromium、deviceScaleFactor 1。1024×700・1280×800・1440×900・1920×1080。画像は `shots-review-r3/`（123 枚）。ユーザー名・ホスト名が写る2画面（タスク0の Workspace の Terminal、初回の注記）は撮影時に伏せた
- 比べた相手: Linear・Raycast・Cursor・Vercel ダッシュボード・GitHub（2026-12 時点）。正とするもの: 設計 v3（`docs/design/design-spec.md`）と見本 `docs/design/mockups/*.png`。開発側の対応表 `docs/design/review-r2-fixes.md` と1件ずつ突き合わせた
- 数えたもの: 横スクロールは全画面・4幅で 0。`@keyframes`/`animation`・`gradient(` は 0。`disabled` に `opacity` を当てる規則は 0（前回 1）。素の `<select>`・`input[type=number]`・`input[type=checkbox]`（Settings › 一般）は 0。**Workspace の画面には素のチェックボックスとラジオが残る**。console error・pageerror は見本で 0（4341・4342 は HMR のポート 24678 が使用中で WebSocket の失敗だけ。トーストは出ない）

## 総評: 62 点 / 100（前回 60 点から +2）

| 観点 | 配点 | 第1回 | 第2回 | 今回 | 理由（要点） |
|---|---|---|---|---|---|
| 視覚の一貫性 | 15 | 7 | 9 | 9 | 承認待ちの帯が1つの部品になり、Home・Stats・Workspaces・Settings で同じ位置・同じ大きさ（y=48・高さ 40）。タスク画面の Diff が Monaco になり `lineup-dark` の差分の色（追加 13%・文字 25%）になった。一方、**Workspace の画面は第1回の見た目のまま**（全幅の「新規ファイル」・素のラジオ「早送り／マージコミットを作る」・素のチェックボックス・右端で切れる Commit・minimap・既定のテーマの緑のコメント）。選択の箱の行は今もボタンを積んだ形。Settings › Agents はモデルの入力が表の左端に貼り付いて前回より崩れた |
| 情報の優先順位 | 15 | 9 | 10 | 10 | 完了のタスクで Merge 前の差分が出る。停止で終了コードが出る。一覧の理由は長文のまま、競合・停止の短い理由は無い。Diff の帯が2段（パス 40px＋タブ 40px）で、増減・ファイルの札・Diff/File が1つの帯にまとまっていない |
| 操作の分かりやすさと手数 | 15 | 6 | 9 | 10 | **⌘K でコマンドが開くようになった**（完了のタスクも探せる、「「…」で開始」がある）。「Workspace で開く」・Workspaces の行が正しい Workspace の ID へ行く。複製が推奨（Codex CLI · gpt-5）で開く。一方、**ホームの入力欄で Esc を押してもフォーカスが外れず、続けて押した J J が指示に入る（後退）**。「…」は2項目のまま。`?`・`G T/S/W`・`[` は今も効かない。Stats の種類・期間がアドレスに残らない |
| 状態の見え方 | 15 | 6 | 8 | 10 | 無効の Merge が読める（3.77:1、`opacity` なし）。入力欄が最初の描画から y=64 で動かない。完了・停止の中身が数字と合う。残り: 競合の Diff が競合の印（`<<<<<<< HEAD`）を「追加」の行として出す、Diff の欄が開いてから 0.8〜1.5 秒空白（骨組みなし）、Stats で実績0の種類を選ぶと空の図と「$0.000000〜$0.000001」の軸 |
| フィードバック | 10 | 5 | 6 | 6 | Merge の確認の見出しは「Merge しますか？」になったが、検証が未実行であることに触れず「検証を実行」も無い。Discard の確認は見出し「Discard」のまま。確認を閉じた後のフォーカスが `<body>` に落ちる |
| キーボード・フォーカス・a11y | 15 | 7 | 8 | 8 | 承認ダイアログの初めのフォーカスがキャンセルになった。⌘K の四角い輪は `454c918` で消えた。選択の箱は ↓ で `aria-activedescendant` が動くが、フォーカスは `.opt` に残り、外を押しても閉じない。「…」のメニューは ↓ で動かず Esc でも閉じない。Settings の切り替えは今も `aria-pressed` |
| 文言・仕上げ・幅 | 15 | 10 | 10 | 9 | **1024px の Stats で上の帯のチップが 48px に収まらず、帯の上にはみ出し、2段目が本文に重なる（新しい崩れ）**。下の帯の「J K」は今も1つの箱。`M`・`U` の生の記号、Settings › タスクのバッククォート、Workspace の画面の「ステージ済み」「マージコミット」、「Merge しますか？」の「？」、情報欄の「`Workspace` を開く」の前半だけ等幅、が残る |

比べた相手との距離: Linear・Raycast を 95、Vercel 92、GitHub 88、Cursor 85 とすると、**Tasks の一覧とタスク画面（要対応・作業中）の静止画は 78〜80 点**で前回と同じ水準。今回は「中心の行き来が切れる所」（⌘K・Workspace を開く・完了の Diff）が直り、プロの道具として最初に信用を失う種類の欠陥は減った。点が伸びなかったのは、(1) **2つ目の見た目（Workspace の画面）と細部の部品（選択の箱・確認・Settings の中身）が前回のまま**で、開発側の対応表が「直した」とする項目のうち少なくとも6件（9・17・28・N17・23 の Discard・N2 の木）が画面では直っていないこと、(2) 入力欄の Esc・Stats の 1024px・空の種類の図・浮く入力欄の下の列の折り返しという**新しい崩れ**が入ったこと。Linear で言えば「一覧と ⌘K は Linear、課題を開いて編集に入ると別の製品」の段階が続いている。

### 開発側の対応表（`review-r2-fixes.md`）と画面が食い違う所

| 対応表の記述 | 画面で確かめたこと | 画像 |
|---|---|---|
| 9: Workspace 画面を v3 部品に作り直した（FR-4） | 上の帯に `page-head` が無く「← 題名 worktrees/demo-02」、全幅の「新規ファイル」、素のラジオ「早送り／マージコミットを作る」、素のチェックボックス、Commit が右端で切れる、minimap、`?file=` で木が開かない。第1回とほぼ同じ | `workspace-open-file-1440`・`workspace-main-1440`・`approval-workspace-1440` |
| 17: `.combo` を v3 の見た目に（FR-9） | 行の地 `rgb(43 45 48)`（全体の `button {background-color}` の規則が残る）・行の間の 1px・選んだ行に枠。探す欄・群の見出し・下の段なし | `home-agentmenu-1440` |
| 28: コピー可能な部品に（FR-10） | 補足の文の中に `claude`・`codex login`・`gemini` の札が残り、改行をまたぐ | `firstrun-home-1440` |
| N17: 下の帯の J と K は別の kbd | `.kbds` の1つの箱の中に `.kbd` J と K（見た目は1つの箱）。⌘K と同じ形 | `home-1440`（左下） |
| 23: 見出しを問いに | Merge は「Merge しますか？」（「？」付き、本文も問い、ボタン「Merge」）。**Discard は見出し「Discard」のまま** | `task-merge-unverified-1440`・`task-discard-confirm-1440` |
| 15・24: キー定義を一元化（下の帯の表記が実際に効くキーと一致） | 下の帯は正しくなったが、**Settings › キーは「New task C / ⌘K」**（⌘K はコマンド）、「ショートカット一覧 ?」（押しても何も出ない）、「Terminal にフォーカス ⌘`」（設計は ⌘J）。同じ表から作られていない | `settings-keys-1440` |

## 第1回の34件の判定

判定: **直った** 13件（前回 9）／**一部** 12件（前回 15）／**残った** 9件（前回 10）。

| # | 第1回の指摘 | 判定 | 今の状態（画像） | 残っていること |
|---|---|---|---|---|
| 1 | C で入力が浮かない | 一部 | 幕が付いた（`--overlay` 0.6。`454c918` で ⌘K と浮く入力欄は 0.32 に）。初期の Agent · モデルがホームと同じ推奨（Claude Code · sonnet 推奨）になった（`c-on-task-done-1440`） | 幅 640px（1440px でも。設計は 1366px 以上 680px）。見出しの帯にリポジトリ名が無く、下の帯（「開始するとすぐに Agent が動きます」「⌘⇧↵ 開始して開く」）が無い。**下の列が折り返し、「Agent 3 / 4 実行中 ⌘↵ 開始 ↑」が2行目の左端に落ちる**（新指摘 N26）。ホームで `?compose=1` だと上の入力欄を隠すので、帯の下に 135px の空白が残る（`compose-param-home-1440`）。閉じた後のフォーカスが `<body>` |
| 2 | 作業中でも Merge が押せる | 直った | 作業中は `disabled`、文字 `#7a7e87`／地 `--bg-active` で 3.77:1、title あり（`task-working-1440`） | `--text-disabled` の値が設計（`#5a5e66`）から変わった（N34） |
| 3 | 長いモデル名が隣の列に重なる | 残った | 開発側が見送り。今回の見本に長い名前が無く、セルに `title` が無いことだけ確かめた | 3.2 の「最後の `/` より後ろ」と title |
| 4 | 読み込み中に入力欄が消え一覧が跳ねる | 一部 | 入力欄は 0ms から y=64 で動かない。Agent 名が ID で出る瞬間は無かった（`home-load-100ms-1440`） | 骨組みの先頭の行が y=215（本物のグループ見出しの位置）、本物の先頭の行は y=251 で 36px ずれる。タスク画面の Diff の欄は開いてから約 0.8 秒（1024px の撮影では 1.5 秒後も）空白で骨組みが無い（`task-attention-1024`） |
| 5 | 「…」が何も起きない | 残った | 開くが中身は「指示を複製して書き直す」「Workspace を開く」の2つ（`task-menu-1440`） | 9.3.3 の行（題名を直す F2・ブランチ名をコピー・Stats で見る・Agent を停止）。開いてもフォーカスが「…」に残り ↓ が効かない。**Esc で閉じず、続けて Merge を押すと確認ダイアログの後ろにメニューが残る**（`task-merge-unverified-1440` 右上） |
| 6 | 複製がクリップボードへのコピー | 直った | Discard 済みの帯から、同じ指示・同じ種類（機能追加）・推奨の Codex CLI · gpt-5 で開く（`task-discarded-duplicate-1440`） | 細部: 見出しに「· 複製元: {題名}」が無い |
| 7 | Settings の区分が偽のリンク | 直った | 5区分のページ | 中身は N8 |
| 8 | 本文の余白・上の帯のずれ | 直った | `.main` の padding 0、上の帯の文字の中心 y=24 | Workspace の画面だけ `page-head` が無い（9） |
| 9 | Workspaces・Workspace 画面が旧デザイン | 残った | Workspaces は表。**Workspace の画面は第1回のまま**（上の表） | 9.9 のとおりに作り直す。加えて、タスク画面の File 表示と中身が違う（新指摘 N23） |
| 10 | 承認の帯・ダイアログ | 一部 | 帯は1つの部品になった（N3）。ダイアログの初めのフォーカスはキャンセル（`approval-dialog-1440`） | ダイアログに `+`/`−` が無い。Agent を ID のまま「myagent: my-agent --yes」。**`setup` と `models` の変更が一覧に出ない**（今回も `setup: npm ci` とモデル3つを足したが、出たのは Agent と検証コマンドだけ）。「ファイル全体を見る」が素の文字。左の欄の「設定の承認待ち」はナビの下（`.side-foot` の先頭でない）。Settings › 設定ファイルに帯が出る（N33） |
| 11 | Diff が空で数字と食い違う | 一部 | 完了は「Merge 前に保存した差分」に中身が出る（`task-done-1440`）。競合も 4 秒待つと中身が出る | 競合の Diff が `<<<<<<< HEAD` `=======` `>>>>>>> demo-01` を追加の行として出す（N29）。停止（変更0）の右が今も「変更ファイルなし / 変更ファイルを選ぶと Diff を表示します」（7.11 は「変更はまだありません」）。Discard 済みの一覧が `--text-disabled` でない |
| 12 | Esc が効かない・選択の箱がキーで動かない | 一部（Esc は後退） | 選択の箱で ↓ を押すと `aria-activedescendant` が `opt-0 → opt-2` に動く。種類の箱で Esc を押すと元の `.opt` に戻る | **ホームの入力欄で Esc を押してもフォーカスが textarea に残る**（N22。前回は外れていた）。選択の箱は外を押しても閉じない。開いたときのフォーカスが `.opt` のままで、`aria-activedescendant` が listbox 側に付いている（読み上げは追えない）。探す欄・群の見出し・下の段が無い |
| 13 | 見本データが状態と矛盾 | 一部 | タスクごとに実在の worktree、停止に「終了コード 1」、完了に差分 | 検証の出力が今も「demo」の4文字（`task-done-1440`）。競合は競合の印をコミットした形（N29）。競合・停止の Terminal が「Agent は動いていません」。停止の出力が Terminal でなく帯の中（N42）。上限 4 に対し 3 が実行中（13.2 は「5 / 6」）。右下の「見本データ」の印が無い |
| 14 | 1024 で一覧が使えない／1920 で離れる | 一部 | 1024px は 72px の印だけの左の欄、題名の列は十分（`home-1024`） | 1920px の上限 1440px が無い（`home-1920`。題名 300px → 種類 1176px）。1024px の列が設計（状態｜題名｜Agent · モデル｜検証の印｜経過）でなく Diff と費用を残し検証を落とす。タスク画面の上の帯のボタンが 1024px でも文字つき（3.1 は印だけ） |
| 15 | ⌘K の状態が文字だけ・開始できない | 一部 | ⌘K でコマンドが開く。完了のタスクも当たる。「「ヘッダーの色を直す」で開始」が先頭に出る（`cmdk-1440`・`cmdk-search-done-1440`・`cmdk-start-1440`） | タスクの行に `TaskStatusIcon` が無い。「操作」「タスク」の見出しが無い。開始の行に `⌘↵` が無い。操作の行のキーは New task の C だけ（Stats を開く G S など無し）。角丸 8px（設計 12px） |
| 16 | フォーカスの輪が二重・角丸の外 | 直った | `09e8c80` では ⌘K の入力に四角い 2px の輪が角丸の外へ出ていた（`zoom-cmdk-focus`）が、`454c918` で消えた（`cmdk-454c918-1440`） | — |
| 17 | 選択の箱の行がボタンを積んだ形 | 残った | `home-agentmenu-1440` | `button { background-color: rgb(43 45 48) }` の全体の規則を消すか、行を `role="option"` の `div` に |
| 18 | 一覧の理由が長文のまま | 残った | 「確認画面が出ています。Ter…」。競合・停止は理由なし（`home-1440`） | `shortReason`（7.8） |
| 19 | Stats | 一部 | 1024px で点の名前が図の内側に収まった（`stats-1024`） | 期間と種類が同じチップで「すべて」が2つ（N12）。「$0.925」。**1024px で上の帯が崩れる**（N24）。**実績0の種類で空の図**（N25）。種類・期間がアドレスに残らない（N37） |
| 20 | 空・初回に使えない部品 | 一部 | タスク0のホームに列見出し・チップ・下の帯が無い（`empty-home-1440`） | 空の文が1行（13px・`--text-tertiary`）で、7.11 の見出し（16px/600）＋本文の2段でない。Stats の空も1行で「成績が / 貯まります」と切れる。Workspaces の空に注記が無い。初回の浮く入力欄（N13） |
| 21 | 無効の primary が薄い青 | 直った | `opacity` の規則 0。開始ボタンは灰色の地 | — |
| 22 | 文言の揺れ | 残った | 情報欄の「`Workspace` を開く」の前半だけ等幅（全状態）。「検証は未実行」。数字の区画は「2 ファイル」、一覧は「2 ·」、設計は「2 files」。Workspace の画面「ステージ済み」「マージコミットを作る」（11 章の禁止語）・「左の木からファイルを開いてください」「右の Git の欄で確認する」 | 11 章の表 |
| 23 | 確認の見出しが動詞1語 | 一部 | Merge は問いになった | 「？」を付けない。本文は結果だけ。ボタン「Merge する」「完了にする」。**Discard は見出し「Discard」のまま**。7.15 の表 |
| 24 | 効かないキーの案内 | 一部 | 下の帯の「⌘K コマンド」は正しくなった。`/` で絞り込み、⌘, で Settings | `?`・`G T/S/W`・`[`（1440px）は効かない。左下の `?` は押せない。Settings › キーの表が実際と違う（N30） |
| 25 | 裏の失敗をトーストにする | 直った | HMR の失敗でトーストは出ない | — |
| 26 | 種類の札が全行で枠付き | 残った | `.row .c-kind .badge`（枠付き） | 7.8 |
| 27 | 最後の1〜2文字だけ次の行 | 残った | Stats の空「…ここに / 成績が貯まります」、初回の浮く入力欄「…設定してくださ / い」 | `text-wrap: pretty; word-break: auto-phrase` |
| 28 | 初回のコードの札が改行をまたぐ | 残った | 「（ `claude` · `codex login` · / `gemini` ）」（`firstrun-home-1440`） | 9.6（R8）: 補足からコードを抜き、表の各行に |
| 29 | 初回に5つの Agent | 直った | Claude Code・Codex CLI・Gemini CLI の3つ | — |
| 30 | Agents の区分に丸が無い | 直った | 設計で解決 | — |
| 31 | ⌘ と K が別の箱 | 直った | 「⌘ K」が1つの箱 | 逆に J K も1つの箱（N17） |
| 32 | 経過が細かすぎる | 直った | 「9時間」「18分」 | 情報欄の補足が主の値と同じ（N41） |
| 33 | 選んだ行と乗った行が同じ地 | 直った | — | — |
| 34 | Terminal にホスト名 | 直った（見本） | 見本の Workspace の Terminal は `$` だけ（`workspace-open-file-1440`） | 見本でない Workspace の Terminal は利用者のシェルのまま（設計どおり）。撮影では伏せた。別に初回の注記が PATH の全文を出す（N35） |

## 第2回の新しい指摘（N1〜N21）の判定

判定: **直った** 4件／**一部** 5件／**残った** 12件。

| # | 指摘 | 判定 | 今の状態 | 残っていること |
|---|---|---|---|---|
| N1 | ⌘K が New task を開く | 直った | ⌘K でコマンド。⌘K で浮く入力欄は開かない | 中身は指摘 15 |
| N2 | 「Workspace で開く」・行が正しい Workspace へ行かない | 一部 | `/workspaces/a9910a58906f?file=src/settings.ts`（そのタスクの worktree）へ行く。Workspaces の行も `/workspaces/:id` | 木が `src` まで開かず選ばれない。**開いたファイルの中身がタスク画面の File 表示と違う**（N23）。リポジトリ本体の行が最後で、名前「main」・状態「タスクなし」（9.8 は1行目に「リポジトリ本体（demo-repo）」） |
| N3 | 承認待ちの帯が2つの形 | 一部 | Home・Stats・Workspaces・Settings › 一般で `.page-head` の直後、y=48・高さ 40・同じ文・primary sm「内容を見て承認」 | 高さ 40px（設計は最小 44px）。Workspace の画面では `page-head` が無いので帯が y=0 に出て、左の欄のリポジトリ名と並ぶ（`approval-workspace-1440`）。Settings › 設定ファイルにも出る（2.3 は出さない） |
| N4 | 浮く入力欄に幕が無い・初期値が違う | 一部 | 幕あり。初期値はホームと同じ | 幅・下の帯・下の列の折り返し（指摘 1・N26） |
| N5 | タスク画面の Diff が素の文字 | 一部 | Monaco の Diff、行番号2列、`lineup-dark` の差分の色（追加 `rgba(76 195 138/.13)`・文字 `.25`） | 帯が2段（N27）。Diff 表示に構文の色が無い・overview ruler が出る（N28）。帯に増減と `FileChangeBadge` が無い |
| N6 | Terminal の欄が粗い | 残った | タブ「Claude Code」14px/500・高さ 28px・地 `--bg-active`。出力は `justify-content: flex-end` で下に寄り、上に約 190px の空き。Shell・＋・「Agent を停止」が無い | N6 の直し方のまま |
| N7 | 確認が検証の状態を言わない | 残った | 「Merge しますか？ / 変更を Commit して Merge し、完了にしますか？ / キャンセル・Merge」（`task-merge-unverified-1440`） | 7.15「検証を実行せずに Merge しますか」＋「検証を実行」 |
| N8 | Settings の中身が薄い | 残った | 一般: 同時実行の上限が文字の入力 72×32px（1〜16。設計は `Stepper`・1〜100）、Base branch の行なし、切り替えが `aria-pressed`・32×28px（設計 32×18）。タスク: バッククォートがそのまま「`workbench.config.json`」、種類の表・推奨の決め方・Merge の方式なし。設定ファイル: 1行だけ。キー: 1列・行 60px | 9.5.1〜9.5.5 |
| N9 | 文字の階層が平ら | 直った | 一覧の題名 13px/500、左の欄のナビ 13px/500、画面名 14px/600 | — |
| N10 | Workspaces の表の細部 | 残った | 列見出し x=252（帯の「Workspaces」は x=264）・11px・高さ 33px、行 38.5px、`cursor: auto`、列は「名前｜状態｜変更数｜ブランチ｜Agent｜経過」、primary「New workspace」、注記・下の帯なし、並びが 7.6 の順でない（競合が停止の後） | 9.8 |
| N11 | 情報欄の数字の区画が狭い | 残った | 区画の幅 139px。補足「作業 9時間」が主の値「9時間」と同じ。停止にも「途中」 | N41 |
| N12 | Stats の期間と種類が同じチップ | 残った | 「7日 30日 90日 すべて｜すべて 52 不具合修正 18 …」。0 件の種類（テスト追加 0・調査 0・ドキュメント 0）もチップで並ぶ | `.select.sm`。0 件の種類はチップに出さない |
| N13 | 初回の浮く入力欄の文が枠に貼り付く | 残った | 文の左が箱の左端 x=401 に接し、「くださ / い」（`firstrun-compose-on-stats-1440`） | 8.4 |
| N14 | Settings › Agents の補足が表の左端に貼り付く | 残った（悪化） | 「既定のモデル: …」に加え、**「モデル名を入力」と「モデルを追加」が表の枠の線（x=473）から始まる**。並びは Claude・Gemini・Aider・Codex・Ollama のまま | N32 |
| N15 | 左の欄の下が詰まる・実行中の数 | 残った | Settings の地の右端に「Lineup」が接する。左の欄は4件（要対応3＋作業中1）なのに「Agent 3 / 4 実行中」 | N15 の直し方のまま |
| N16 | 印だけの左の欄に「競合」の文字 | 直った | `home-1024` | — |
| N17 | 下の帯の「J K」が1つの箱 | 残った | 上の表 | `<Kbd keys={['J']} /> <Kbd keys={['K']} />` |
| N18 | 作業中の上の帯の下に素の1行 | 残った | 「Agent の作業中は Merge できません。作業が終わるまで待ちます」（`task-working-1440`） | 消して、検証の区画に 9.3 の文 |
| N19 | 選択の箱の並び | 一部 | 推奨（sonnet）が先頭 | 「CLI の既定」が Agent ごとに3行、「実績なし」が6行並ぶ |
| N20 | Diff の一覧が `M` の記号 | 残った | `M`（黄）、競合は `U`（紫） | `FileChangeBadge`（7.7）と行の右に増減 |
| N21 | 承認ダイアログの初めのフォーカス | 直った | キャンセル | — |

## 新しい指摘

重さ: **S1** 使えない・誤解させる／**S2** プロの水準を明らかに下回る／**S3** 目に付く仕上げの粗さ／**S4** 細部。番号は前回から続けて N22〜。

### S1

**N22. ホームの入力欄で Esc を押してもフォーカスが外れず、続けて押した J・K が指示に入る（後退）**
- 画面・幅: ホーム、全幅。`09e8c80` と `454c918` の両方で再現
- 再現: 入力欄を押す →「ヘッダーのロゴがずれるのを直して」と打つ → Esc → J J。指示が「…直してjj」になる（`home-jk-1440`）。`document.activeElement` は Esc の後も `TEXTAREA.composer-input`
- 何が悪いか: 第2回では Esc で外れていた。書く → やめる → 一覧へ、のキーボードの往復が切れ、気づかずに ⌘↵ を押すと「jj」付きの指示で Agent が動く。Linear・Raycast は Esc で必ず入力から出る
- 直し方: `Composer` の textarea の `onKeyDown` で、`e.key === 'Escape' && !e.nativeEvent.isComposing && e.keyCode !== 229` のとき、選択の箱が開いていなければ `e.currentTarget.blur()` し、一覧の選んだ行（無ければ先頭の `.row`）に `focus()`（8.7 の③）。`tests/e2e/compose.test.ts` に「Esc の後の J で指示が変わらない」を足す
- 優先度: 最優先（1行の直し）

**N23. Workspace の画面で開いたファイルの中身が、タスク画面の File 表示と違う**
- 画面: 要対応 `demo-02` のタスク画面で File（`task-attention-file-1440`: `const next = normalize(s); if (!validate(next)) return false; …` と「追記 1〜」の行）→「Workspace で開く」（`workspace-open-file-1440`: `// src/settings.ts` `// 設定画面の保存ボタンが反応しない` `export {};` の4行）
- 何が悪いか: 製品の目的「たまにソースを読む・少し直す」の入口で、同じファイルが2つの画面で別の中身になる。どちらが本物か分からず、Workspace で直した内容がタスクの Diff に出るのかも信用できない。右の欄は「変更 0 · Base との差 2 件」「変更はありません」で、タスク画面の「2 ファイル +48 −12」とも合わない
- 直し方: Workspace の画面が読むファイルを、タスクの Diff と同じ worktree の作業ツリー（`workspace.path`）にそろえる。見本（`lineupDemo.ts`）は `demoDiff` を worktree に書いてコミットしているか、未コミットで置いているかを1つに決め、両画面が同じ方を読む。9.9 の変更の欄は「merge-base からの差」で件数を出し、タスク画面の数字と一致させる（13 章の確かめ方に「タスク画面の File と Workspace の画面で同じパスの中身が一致」を足す）
- 優先度: 最優先（指摘 9 の作り直しと同時に）

### S2

**N24. 1024px の Stats で上の帯のチップが 48px に収まらず、帯の上にはみ出し、2段目が本文に重なる**
- 画面・幅: Stats、1024×700（`stats-1024`）
- 何が悪いか: 「7日 30日 90日」が y<0 で上が切れ、「すべて」「ドキュメント 0」が2段目に落ちて上の数字の枠と重なる。13 インチで窓を半分にした幅で、Stats の操作が読めない
- 直し方: 期間を右端の `.select.sm`（9.4）にし、種類のチップは `flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none` で1行に。0 件の種類は出さない（N12）。`.page-head` に `overflow: hidden` を足し、48px を超えない
- 優先度: 高

**N25. Stats で実績0の種類を選ぶと、空の図（横軸「$0.000000〜$0.000001」）・「$0.00」・中身の無い表を出す**
- 画面: Stats でチップ「テスト追加 0」（`stats-kind-test-1440`）
- 何が悪いか: 7.11「Stats の選んだ期間・種類で0」は「過去 30 日の{種類}の実績はありません」＋「期間を「すべて」にする」で、上の数字・図・表を出さない。軸の目盛りが 6 桁の小数になるのは、プロの道具では最も安く見える崩れの一つ
- 直し方: 選んだ種類・期間の完了＋Discard が0なら `.chart-empty` の1文とリンクだけを出す。図の横軸は最大値が0なら描かない（目盛りの計算で 0 除算を避ける）
- 優先度: 高

**N26. 浮く入力欄の下の列が折り返し、開始ボタンが2行目の左端に落ちる**
- 画面・幅: どの画面でも C、1440px（`c-on-task-done-1440`・`c-on-task-454c918-1440`）
- 何が悪いか: 640px の箱に「不具合修正｜Claude Code · sonnet 推奨｜Base branch main」と「Agent 3 / 4 実行中 ⌘↵ 開始 ↑」が入らず、後者が2行目の左に落ちる。開始のボタンが箱の左下という、どの入力欄でも見ない位置になる。見本 `new-task-1440` は1行
- 直し方: 浮く入力欄では「Agent 3 / 4 実行中」を下の帯（`.quick-foot`、36px、9.2）に移し、`.composer-bar` は選択＋`⌘↵ 開始`＋開始ボタンだけにする。Base branch の `.opt` は「Base branch」の語を外し `main` だけ（見本どおり。title に「Base branch」）。`.composer-bar { flex-wrap: nowrap }`、選択の値は `min-width: 0; text-overflow: ellipsis`。幅は `min-width: 1366px` で 680px
- 優先度: 高

**N27. タスク画面の Diff の帯が2段で、増減・ファイルの札・Diff/File が1つの帯にない**
- 画面: タスク画面（要対応・作業中・完了・競合）、全幅（`task-attention-1440`）
- 測った値: 1段目 `.pane-head` 40px（ファイルの印＋`src/settings.ts`＋「Workspace で開く」＋コピー）、2段目 40px（タブ「settings.ts」＋右に Diff/File）。Diff の本文の高さは 1440×900 で 407px
- 何が悪いか: 同じパスを2回書き、Diff の本文から 40px を取る。増減（+18 −6）と `FileChangeBadge` が無いので、どのファイルが大きく変わったかが帯で分からない。タブは1つしか開かないのにタブの形
- 直し方: 9.3 の帯 40px を1つに: パス（等幅・頭を省略）＋`+18 −6`＋`FileChangeBadge`、右に `Diff | File` のチップ・「Workspace で開く」・コピー。タブの段は消す
- 優先度: 高

**N28. Diff 表示に構文の色が無く、overview ruler が出て、File 表示のコメントが既定の緑**
- 画面: タスク画面の Diff（`task-attention-1440`）と File（`task-attention-file-1440`）
- 測った値: Diff の `.view-line` の文字色は `rgb(232 233 236)` の1色だけ。File ではキーワードなどに色が付くが、コメントが緑（設計 `--syntax-comment` `#7f848e` の灰色でない）。`.decorationsOverviewRuler` などが 3 個（設計 `renderOverviewRuler: false`）。全行が変わった行では行の地 13%＋文字の地 25% が重なり、同じ追加の塊の中で `#1a2b26` と `#26513f` の2段の緑が混ざる（「追記 1〜4」と「5〜」で色が変わる）
- 何が悪いか: Cursor・GitHub の差分と並べると「読む」道具に見えない。File だけ色があるので、切り替えるたびに見た目が変わる
- 直し方: DiffEditor の original/modified の model に `language`（拡張子から）を渡す。`defineLineupTheme()` の `rules` を 4.1 のとおり入れる（`comment` → `--syntax-comment`）。`renderOverviewRuler: false`。全行の追加・削除で文字の地が重ならないよう `diffEditor.insertedTextBackground` を `--diff-add` の 18% 程度に下げるか、`renderIndicators` を残して文字の地を行の地と同じにする
- 優先度: 高

**N29. 競合のタスクの Diff が、競合の印を「追加」の行として出す。一覧は `U`**
- 画面: `/tasks/demo-01`（4 秒待って `task-conflict-wait4s-1440`）
- 何が悪いか: `<<<<<<< HEAD` `// base 側の src/app.ts` `=======` `// ルーティングの見直し の変更` `>>>>>>> demo-01` が緑の追加の行になる。Workspace に競合の印が入ったファイルがコミットされているように読め、「Agent に直させる／Workspace で直す」の前提（main と競合して Merge できなかった）と食い違う。数字は「2 ファイル +10 −0」
- 直し方: 見本（13.2）: main にも同じファイルのコミットを積み、Merge を試して失敗させる（ブランチには印を入れない）。タスク画面の Diff は merge-base からの差（印なし）を出し、競合する行に 9.3 の `.code-note`（「この行が main の {sha} と競合しています」）。一覧の札は「競合」（7.7）
- 優先度: 高

**N30. Settings › キーの表が実際のキーと違う**
- 画面: `/settings/keys`（`settings-keys-1440`）
- 何が悪いか: 「New task C / ⌘K」（⌘K はコマンド）、「ショートカット一覧 ?」（押しても何も出ない）、「Terminal にフォーカス ⌘`」（設計と実装の帯は ⌘J）。⌘K のコマンド・`/`・G T/S/W・F2 の行が無い。対応表は「キー定義を一元化」としたが、この表は同じ定義から作られていない
- 直し方: `appKeys.ts` の定義から `ShortcutTable` を作り、下の帯・Settings › キー・`?` のダイアログを同じ表から描く（7.16）。効かないキー（`?`・G・`[`）は実装するまで表から外す。2列（`.keys-grid`、1200px 未満1列）、行 36px、キーの列 132px
- 優先度: 高

**N31. 「…」のメニューが Esc で閉じず、確認ダイアログの後ろに残る**
- 再現: `/tasks/demo-02` で「…」→ Esc → Merge。確認ダイアログの右上の後ろにメニュー（「指示を複製して書き直す」「Workspace を開く」）が開いたまま（`task-merge-unverified-1440`）
- 直し方: 7.22 のとおり `role="menu"` のキー操作（開くと最初の行にフォーカス、↑↓、↵、Esc で閉じて「…」へ）と `document` の `pointerdown` で外を押したら閉じる。ダイアログを開くときはメニューを閉じる
- 優先度: 高

### S3

**N32. Settings › Agents のモデルの入力が表の左端に貼り付き、Ollama が「使える」なのに「見つからない」と書く**
- 画面: `settings-agents-1440`・`empty-settings-agents-1440`
- 何が悪いか: 「既定のモデル: …」「モデル名を入力」「＋ モデルを追加」が表の枠の線（x=473）から始まり、名前の列（x=521）とそろわない。タスク0の環境で Ollama の状態は「使える 0.20.3」なのに、すぐ下に「モデル一覧に出していません: Ollama が見つからないか起動していない…」と出る（見つかっているのに「見つからない」）
- 直し方: 補足と入力は開いた行（`.agent-detail`）の中に置き、左 48px（開閉の印の右）から。モデルの追加は行を開いたときだけ出す。Ollama の文は「Ollama は入っていますが、起動していないためモデルを読めません。`ollama serve` で起動して「再検出」を押します。」と状態で分ける
- 優先度: 中

**N33. Settings › 設定ファイルに承認の帯が出て、本文は1行だけ**
- 画面: `approval-settings-config-1440`
- 何が悪いか: 2.3 は「設定ファイルの区分では帯を出さない（本文の先頭に同じ内容がある）」。今は本文の中に帯（幅 896px）が出て、その下の枠は「承認待ち」の1行だけ。承認の内容・ファイルのパス・承認の記録が無い。subnav の「設定ファイル 1」の丸が灰色（設計は青）
- 直し方: 9.5.4 の `.trust-head`・`.file-path`・`.change-list.flat`・承認の記録。帯は `route.section !== 'config'` のときだけ
- 優先度: 中

**N34. `--text-disabled` が設計から変わり、押せない文字と補足の文字の差が小さい**
- 測った値: `--text-disabled` は `#7a7e87`（設計 v3 は `#5a5e66`）。`--bg-canvas` の上で 4.53:1、`--text-tertiary` `#8d919a` は 5.83:1。無効の Merge（地 `--bg-active`）は 3.77:1
- 何が悪いか: 読めるようにしたのは正しいが、押せないボタンが「少し暗い通常のボタン」に見え、隣の押せる Discard との違いが弱い。設計と変数の値がずれたまま
- 直し方: 無効のボタンだけ文字 `#6b6f78`（`--bg-active` の上で 3.04:1。FR-11 の 3:1 を満たす）にし、`--text-disabled` は設計の値に戻すか、設計 4 章を今の値に書き換えて表に「無効のボタンの文字」を1行足す
- 優先度: 中

**N35. 初回の注記に PATH の全文（ホームフォルダのパス）が出る**
- 画面: 初回（`firstrun-home-1440`。撮影では伏せた）
- 何が悪いか: 「探した場所: PATH（…）」にフォルダの絶対パスがそのまま出る。利用者のホームのパスにはユーザー名が入るので、画面共有・不具合報告の画面写真に実名が写る。設計 9.6 は「探した場所（PATH の主なフォルダ）」
- 直し方: ホームフォルダを `~` に置き換え、主なフォルダ（`/opt/homebrew/bin`・`/usr/local/bin`・`~/.nvm/…/bin` など）を最大4つと「ほか n か所」に。全文は title
- 優先度: 中

**N36. タスク画面を開くと Diff の欄が 0.8〜1.5 秒空白で、骨組みが無い**
- 測った値: 1440px で読み込みから `.view-line` が出るまで 808ms。1024px の撮影（1.5 秒後）では Diff の欄が空のまま（`task-attention-1024`）。競合は 1.5 秒後も空で 4 秒後に出た
- 直し方: 7.12 のとおり、帯は本物、本文は骨組み（行番号の列＋灰色の帯 5 本、行の高さ 18px）。Monaco は画面を開く前に `import()` で先読み
- 優先度: 中

**N37. Stats の種類・期間がアドレスに残らない**
- 再現: Stats で「機能追加」「7日」を押しても URL は `/stats` のまま
- 直し方: 2.1 の `/stats?kind=…&range=7d`。「この組み合わせを Stats で見る」（9.3.3）とブラウザの戻るがこれを前提にしている
- 優先度: 中

**N38. 停止のタスクの帯が色の無い帯で、Terminal の出力を帯の中に出す**
- 画面: `task-stopped-1440`
- 何が悪いか: 9.3.2 は停止に帯を出さず、Terminal に「Agent は停止しています」＋終了コード＋「指示を複製して書き直す」。今は帯（地なし・線なし、高さ 128px）の中に出力4行を等幅で出し、印が帯の縦中央（y=111）で見出し（y=66）とそろわない。Terminal は「Agent は動いていません」で、同じ情報が2か所で食い違う
- 直し方: 帯を消し、Terminal の出力の最後に `Agent は停止しました（終了コード 1）` と通常ボタン「指示を複製して書き直す」。費用の「途中」は出さない
- 優先度: 中

### S4

**N39. ⌘K の操作の行の細部** — `cmdk-1440`。「Settings」は「Settings を開く」（2.4）。操作の行の右にキー（Stats を開く `G` `S` など）。角丸 12px（今 8px）。`454c918` で幕が 0.32 になり、確認ダイアログ（0.6）と差を付けたのは良い
**N40. Workspace の画面を開くと承認ダイアログが勝手に開く** — タスク0の環境で承認待ちのとき、Workspaces の行を押して Workspace の画面に移ると、帯を押していないのにダイアログが出た（2回とも。`approval-workspace-1440`）。ダイアログは帯・左の欄・⌘K から押したときだけ開く
**N41. 情報欄の経過の補足が主の値と同じ** — 「9時間 / 作業 9時間」。待ちが0なら補足を出さない（7.17）。補足は「うち待ち 6分」だけ
**N42. 一覧の Diff の列と情報欄で単位が違う** — 一覧「2 · +48 −12」、情報欄「2 ファイル」、設計「2 files」。11 章の単位（`3&nbsp;files`）に統一
**N43. 承認の帯の高さが 40px** — 7.20 は最小 44px、左右 24px。印 14px と1行の文の縦の中心をそろえる

## 色のコントラスト（測った値）

| 組み合わせ | 比 | 判定（前回との差） |
|---|---|---|
| `--text-primary` #e8e9ec / `--bg-canvas` #131417 | 15.6:1 | 良い |
| `--text-secondary` #a8abb3 / `--bg-canvas` | 8.02:1 | 良い |
| `--text-tertiary` #8d919a / `--bg-canvas` | 5.83:1 | AA |
| `--text-tertiary` / `--bg-elevated` #1a1b1f | 5.45:1 | AA |
| `--text-disabled`（今は #7a7e87）/ `--bg-canvas` | 4.53:1 | AA。ただし tertiary と近すぎる（N34）。設計の #5a5e66 なら 2.83:1 |
| 無効の Merge（#7a7e87 / `--bg-active` #23252a、`opacity` なし） | **3.77:1** | 直った（前回 1.34:1） |
| 白 / `--accent` #2f6be8（primary） | 4.78:1 | AA（13px/500 でぎりぎり。前回と同じ） |
| 一覧の理由の橙 rgb(242 136 75) / `--bg-canvas` | 7.37:1 | 良い |
| `--text-primary` / Diff の追加の行（13%） | 12.2:1 | 良い |
| `--text-primary` / 追加の行＋文字の地（13%＋25%、#26513f） | 7.42:1 | 読めるが、同じ塊の中で地が2段になる（N28） |
| `--text-primary` / 削除の行＋文字の地 | 8.44:1 | 良い |
| `--text-secondary` / 承認の帯（`--accent` 10%） | 7.33:1 | 良い |

## 直す順番（上位10件）

1. **N22 入力欄の Esc でフォーカスを外し、一覧の行へ**（後退。`Composer` の `onKeyDown` の1か所）。同時に指摘 12 の「選択の箱の外を押すと閉じる」
2. **N23・指摘 9 Workspace の画面を 9.9 のとおりに作り直し、タスク画面と同じファイル・同じ差を読む**（`page-head`・ブランチの札・木の `?file=`・変更の欄・Commit・素のラジオとチェックボックスを消す・`lineup-dark`）
3. **N26・指摘 1 浮く入力欄を見本どおりに**（680px・リポジトリ名・下の帯・下の列を1行に）
4. **N27・N28・N20・N5 タスク画面の Diff の帯を1段にし、構文の色・`FileChangeBadge`・増減を入れ、overview ruler を消す**
5. **N24・N25・N12・N37 Stats の上の帯を作り直す**（期間は `.select.sm`、0 件の種類を出さない、実績0は 7.11 の1文、アドレスに `kind`・`range`）
6. **指摘 23・N7 確認ダイアログを 7.15 の表のとおりに**（Discard の見出し、「？」なし、未実行の Merge に「検証を実行」、ボタン「〜する」、閉じたらフォーカスを元へ）
7. **N30・指摘 24 キーの表を1つの定義から**（Settings › キー・下の帯・`?`。効かないキーは実装するか表から外す。J K を別の箱に）
8. **指摘 17・N19・N31・指摘 5 選択の箱と「…」のメニュー**（全体の `button` の地の規則を消す、探す欄・↑↓・外のクリック、メニューの行と Esc）
9. **N29・N38・指摘 13 見本の競合と停止を状態どおりに**（競合の印を入れない・`.code-note`、停止は Terminal に終了コードと複製のボタン、検証の出力を実物の形に）
10. **N8・N32・N33 Settings の中身**（`Stepper`・`Switch` の `aria-checked`・Base branch、タスクの種類の表、設定ファイルの承認の内容、Agents のモデルの入力の位置）

## 撮影した画像（`shots-review-r3/`）

- 4幅（`-1024`・`-1280`・`-1440`、一部 `-1920`）: `home`・`task-attention`・`task-waiting`・`task-working`・`task-stopped`・`task-conflict`・`task-done`・`task-discarded`・`stats`・`workspaces`・`settings-general`・`settings-agents`・`settings-tasks`・`settings-config`・`settings-keys`
- 操作: `cmdk-1440`／`cmdk-search-done-1440`／`cmdk-start-1440`／`zoom-cmdk-focus`（`09e8c80` の四角い輪）／`cmdk-454c918-1440`（直った後）・`c-on-task-done-1440`／`c-on-task-454c918-1440`・`compose-param-home-1440`・`compose-param-stats-1440`・`home-agentmenu-1440`・`home-agentmenu-down-1440`・`home-kindmenu-1440`・`home-branchmenu-1440`・`home-composer-typed-1440`・`home-jk-1440`（Esc の後の jj が指示に入る）・`home-hover-1440`・`home-tabfocus-1440`／`zoom-home-tabfocus`・`key-question-1440`・`key-bracket-1440`・`key-slash-1440`・`task-menu-1440`・`task-merge-unverified-1440`・`task-discard-confirm-1440`・`task-stopped-merge-1440`・`task-stopped-menu-1440`・`task-discarded-duplicate-1440`・`task-f2-1440`・`task-attention-file-1440`・`task-attention-file2-1440`・`task-attention-diff2-1440`・`task-conflict-wait4s-1440`・`workspace-from-row-1440`・`workspace-open-file-1440`・`workspace-main-1440`
- Stats: `stats-kind-feature-1440`・`stats-kind-refactor-1440`・`stats-kind-test-1440`（実績0）・`stats-kind-all-1440`・`stats-7d-1440`・`stats-hover-point-1440`
- 読み込み: `home-load-100ms-1440`
- 空（タスク0）: `empty-{home,stats,workspaces,settings-agents,compose-on-stats}-{1024,1440}`
- 初回（Agent 0）: `firstrun-{home,stats,workspaces,settings-agents,compose-on-stats}-{1024,1440}`（`firstrun-home` は注記のパスを伏せた）
- 承認: `approval-{home,stats,workspaces,settings-general,settings-config,workspace,dialog}-{1280,1440}`（`approval-workspace` は Terminal を伏せた）

確かめて問題が無かったもの: 横スクロールは全画面・4幅で 0。`animation`・`gradient`・`@keyframes`・`disabled` の `opacity` は 0。⌘K で完了のタスクを探して開ける。`/` で絞り込みに入る。⌘, で Settings。承認待ちの帯の位置と文が Home・Stats・Workspaces・Settings › 一般でそろう。承認ダイアログ・確認ダイアログの初めのフォーカスはキャンセル。複製が同じ種類・推奨の Agent · モデルで開く。左の欄の印だけの欄（1024px）に文字が出ない。一覧の題名 13px/500・ナビ 13px/500。入力欄が最初の描画から動かない。見本の Terminal にホスト名が出ない。

確かめられなかったもの: 開始の後の `.row.new` とトースト（実際の Agent を起動しないよう開始しなかった）、長いモデル名と多数の題名（`LINEUP_DEMO=stress` が無い）、Stats の組み合わせが1つのとき（`stats-few`）、裏の通信が切れたときの `.conn-line`、IME の変換中の Esc、WebKit での表示（Electron は Chromium のため対象外とした）。
