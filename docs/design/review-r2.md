# Lineup 画面レビュー 第2回（デザイン部・2026-12-14）

- 対象: `~/workspace/ai-workbench` の main（`4b8856b`。第5版G・T1〜T6 を統合した後）。リポジトリのファイルは編集していない（作業前と `git status` が同じことを確かめた）
- 起動
  - 見本データ: `WORKBENCH_DEV_NO_TOKEN=1 LINEUP_DEMO=1 PORT=4340 npm run dev`
  - タスク0（Agent あり）: 空の一時リポジトリ＋空の設定フォルダ、`PORT=4341 tsx src/server/main.ts --dev --repo …`。途中で一時リポジトリに `workbench.config.json`（検証コマンド2つ・setup・自作 Agent・モデル）を置いて承認待ちを作った
  - 初回（使える Agent が0）: PATH を node だけにして `PORT=4342`
  - 長い題名・引用符・`<b>`・長いモデル名（`openrouter/anthropic/claude-3.7-sonnet:thinking`、`qwen2.5-coder:32b-instruct-q8_0`）: Playwright で `/api/tasks` の応答だけ差し替えて撮った（ファイルは触っていない）
- 撮影: Playwright＋Chrome、deviceScaleFactor 1。1024×700・1280×800・1440×900・1920×1080。画像は `shots-review-r2/`
- 比べた相手: Linear・Raycast・Cursor・Vercel ダッシュボード・GitHub（2026-12 時点）。設計 v3（`docs/design/design-spec.md`）と見本 `docs/design/mockups/*.png`
- 数えたもの: 横スクロールは全画面・4幅で 0。`@keyframes`/`animation`・`gradient(` は 0。`disabled` に `opacity` を当てる規則は 1（設計 12 章で禁止）。文字の大きさは 12px が 108 要素、11px が 14 要素、14px が 20 要素（ホーム 1440）
- 撮影の前提: 4341・4342 は Vite の HMR 用ポート 24678 がほかのプロセスに使われていて WebSocket が失敗した。**第1回と違い、トーストは出なかった**（指摘 25 は直った）

## 総評: 60 点 / 100（前回 50 点から +10）

| 観点 | 配点 | 前回 | 今回 | 理由（要点） |
|---|---|---|---|---|
| 視覚の一貫性 | 15 | 7 | 9 | Tasks・タスク画面・Stats・Settings 5区分・Workspaces の表が v3 の色と線にそろった。左の欄と上の帯が y=24 で並んだ。ただし Workspace の画面は旧デザインのまま（40px の帯・変数に無い灰・中央揃えの空の文・ホスト名）。承認の帯が画面によって2つの形（ホームは帯の下・1行・primary、Stats と Workspaces は上の帯の**上**・2行・通常ボタン）。選択の箱の行は今もボタンを積んだ形 |
| 情報の優先順位 | 15 | 9 | 10 | 要対応・作業中のタスク画面に Diff と Terminal の中身が出るようになり、帯が理由を言う。一覧の理由は長文のまま、競合・停止の短い理由が無い。完了のタスク画面は「Merge 前に保存した差分です」と書きながら差分を出さない。1920px で一覧が全幅に伸び、題名と種類が 870px 離れる |
| 操作の分かりやすさと手数 | 15 | 6 | 9 | どの画面でも C で浮く入力欄が開き、画面は移らない。「指示を複製して書き直す」は同じ指示・同じ種類で開く（2手）。Settings は本物のページになった。一方、**⌘K が New task に変わり、コマンド（タスクの検索）がキーで開けなくなった**。「Workspace で開く」と Workspaces の行は、正しい Workspace へ行かない（リポジトリ本体で「このファイルは開けません: 見つからない」、行はタスク画面へ） |
| 状態の見え方 | 15 | 6 | 8 | 作業中は Merge が押せず title に理由。選んだ行と乗った行の地が分かれた。経過は「10時間」に丸まった。読み込みで入力欄が出るまでは 0.86 秒 → 0.15 秒に縮んだが、まだ最初の描画に無く、一覧が 102px 跳ねる。競合のタスクが「0 ファイル · +0 −0」なのに帯は「競合: src/router.ts, src/app.ts」。停止に終了コードが無く、費用が「途中」 |
| フィードバック | 10 | 5 | 6 | 裏の通信の失敗がトーストに出なくなった。確認ダイアログの見出しは今も動詞1語で、検証が未実行のまま Merge しても検証に触れない |
| キーボード・フォーカス・a11y | 15 | 7 | 8 | 浮く入力欄は Tab を閉じ込め Esc で閉じる。入力欄の輪は外枠の `:focus-within` になった。`/` で絞り込みに入る。⌘, で Settings。ただし `?`・`G T/S/W`・`[`（1200px 以上）は効かない。閉じた後のフォーカスが `<body>` に落ちる。選択の箱・メニューは ↑↓ で動かない。Settings の切り替えが `role="switch"` なのに `aria-pressed` |
| 文言・仕上げ・幅 | 15 | 10 | 10 | 「止まった」「やめる」は消えた。長いモデル名は省略されて重ならない。残り: 確認の見出し、Workspace のリンクの前半だけ等幅、「うち待ち なし」の折り返し、Settings › タスクに Markdown のバッククォートがそのまま出る、`M` の生の記号 |

比べた相手との距離: Linear・Raycast を 95、Vercel 92、GitHub 88、Cursor 85 とすると、**Tasks の一覧とタスク画面（要対応・作業中）の静止画は 75〜80 点**まで来た（Cursor の Agent 一覧と並べても見劣りしない密度と色）。点を止めているのは、(1) 中心の行き来が切れる所（⌘K・Workspace を開く・完了の Diff）、(2) 2つ目の見た目が残っている Workspace の画面と承認の帯、(3) 細部の部品（選択の箱・確認ダイアログ・Diff の描き方）が見本の水準に届いていないこと。Linear で言えば「一覧は Linear、課題を開くと別の製品」という段階。

## 第1回の34件の判定

判定: **直った** 9件／**一部** 15件／**残った** 10件。

| # | 第1回の指摘 | 判定 | 今の状態（画像） | 残っていること |
|---|---|---|---|---|
| 1 | C で入力が浮かない | 一部 | どの画面でも C で `.quick-compose`（`role="dialog"`）が開き、画面は移らない。Tab は中で回る。Esc・外を押すと閉じる（`c-on-task-done-1440.png`） | 幕が透明（`.overlay-layer` の地 `rgba(0,0,0,0)`）。幅 640px（1366px 以上は 680px のはず）。閉じた後のフォーカスが `<body>`。見出しの帯にリポジトリ名が無く、下の帯（「開始するとすぐに Agent が動きます」）が無い。ホームで `?compose=1` だと、上の入力欄の上に浮く入力欄が重なる（新指摘 N4） |
| 2 | 作業中でも Merge が押せる | 一部 | 作業中は `disabled`、title「Agent の作業中は Merge できません。作業が終わるまで待ちます」（`task-working-1440.png`） | 押せない見た目が `opacity: .4`（文字の実効コントラスト 1.34:1。ほぼ見えない）。検証が未実行のときの確認に「検証を実行」が無い（指摘 23） |
| 3 | 長いモデル名が隣の列に重なる | 一部 | 省略記号で切れ、重ならない（`stress-home-1440.png`） | セルに `title` が無い（全文を見る手段が無い）。設計 3.2 の「最後の `/` より後ろ」を使わず `openrouter/anthropic/clau…` と前置きから出す。情報欄・Stats の表は未確認（見本に長い名前が無い） |
| 4 | 読み込み中に入力欄が消え一覧が跳ねる | 一部 | 0ms で入力欄が無く骨組みの行が y=113、150ms で入力欄が出て先頭の行が y=215（**102px 跳ねる**）。ID 表示（`claude · sonnet`）は見えなかった（`home-load-150ms.png`） | 入力欄を最初の描画から置く（7.12）。骨組みの行は本物と同じ位置から |
| 5 | 「…」が何も起きない | 一部 | メニューが開く（作業中: 「指示を複製して書き直す」「Workspace を開く」）（`task-working-menu-1440.png`） | 9.3.3 の行が足りない（題名を直す F2・ブランチ名をコピー・この組み合わせを Stats で見る・Agent を停止）。開いてもフォーカスが「…」に残り、↓ で行に入れない（`role="menu"` のキー操作が無い） |
| 6 | 複製がクリップボードへのコピー | 直った | Discard 済みの帯から、浮く入力欄に同じ指示・同じ種類（機能追加）で開く（`task-discarded-duplicate-1440.png`） | 細部: Agent · モデルが推奨（Stats では機能追加の推奨は Codex CLI · gpt-5）でなく Claude Code · opus。見出しの「· 複製元: {題名}」が無い |
| 7 | Settings の区分が偽のリンク・旧ダイアログ | 直った | `/settings/{general,agents,tasks,config,keys}` の5ページ。左の欄の Settings から行ける。旧ダイアログは無い | 中身の不足は新指摘 N11 |
| 8 | 本文の 16px の余白・上の帯のずれ | 直った | `.main` の padding 0、上の帯の文字の中心 y=24 | Workspace の画面（帯 40px）と承認待ちの Stats・Workspaces（上の帯が y=80）は崩れる（指摘 9・N3） |
| 9 | Workspaces・Workspace 画面が旧デザイン | 一部 | Workspaces は表になった（`workspaces-1440.png`） | **Workspace の画面は第1回のまま**（`workspace-1440.png`）: 帯 40px（`.page-head` が無い）・地 `rgb(37 38 42)`（変数に無い）・一時フォルダのパス「lineup-demo-jQ76YU/demo-repo」・中央揃えの空の文・全幅の「新規ファイル」ボタン・「Agent を起動」のアイコンが文字の上にずれる・`<details>`「Merge の方式」・リポジトリ本体に「Merge」ボタン。Workspaces の表も細部が設計と違う（N10） |
| 10 | 承認の帯がホームだけ・ダイアログが JSON | 一部 | 帯は全画面に出る。ダイアログは鍵名と JSON を出さない（`approval-dialog-1440.png`） | 帯が2つの形（N3）。ダイアログに `+`/`−` が無い、Agent を ID（`myagent: my-agent --yes`）で出す、**`setup` と `models` の変更が一覧に出ない**、初めのフォーカスが「ファイル全体を見る」（設計はキャンセル）、「ファイル全体を見る」が素の文字。`.side-alert` は今もナビの下（`.side-foot` の先頭でない） |
| 11 | Diff が空で数字と食い違う | 一部 | 要対応・作業中は Diff の中身が出る | **完了**: 右に「2 ファイルの変更を main に取り込みました / Merge 前に保存した差分です」と書くが差分が無く、一覧の行を押しても何も出ない（`task-done-file-click-1440.png`）。**競合**: 帯は「競合: src/router.ts, src/app.ts」、数字は「0 ファイル +0 −0」、右は「変更ファイルなし / 変更ファイルを選ぶと Diff を表示します」（`task-conflict-1440.png`）。作業中: 数字「2 ファイル +48 −12」に対し差分は −4 +1 行。Discard 済みの一覧が `--text-disabled` でない |
| 12 | Esc が効かない・選択の箱がキーで動かない | 一部 | 入力欄で Esc → フォーカスが外れる（1文字キーが効く） | フォーカスが一覧の行でなく `<body>` へ（8.7）。選択の箱は `role="listbox"` になったが、開いてもフォーカスが `.opt` に残り ↓ で行が動かない（`aria-activedescendant` が無い）。探す欄・群の見出し・下の段が無い |
| 13 | 見本データが状態と矛盾 | 一部 | 要対応・作業中の Terminal に見本の出力、Diff に見本の差分 | 競合に実ファイル・実競合が無い。停止に終了コードが無い（「Agent は動いていません」）。完了の差分が無い。検証の出力が「demo」の4文字。**全タスクの `workspaceId` がリポジトリ本体**（`3a7bc654ad46`）なので Workspace を開くと別物が出る（N2）。上限 4 に対し 3 が実行中で、13.2 の「5 / 6」と違う |
| 14 | 1024 で一覧が使えない／1920 で離れる | 一部 | 1024px で左の欄が 72px の印だけになり、題名の列が 380px 取れる（`home-1024.png`） | 1920px の上限（一覧と入力欄を最大 1440px・左寄せ、`.page-head.capped`）が無い（`home-1920.png`。題名 300px → 種類 1176px）。1024px の列が設計（状態｜題名｜Agent · モデル｜検証の印｜経過）でなく Diff と費用を残し検証を落としている |
| 15 | ⌘K の状態が文字だけ・開始できない | **残った（悪化）** | 状態名は「停止」「競合」に直った | **⌘K が New task を開く**（`appKeys.ts` で `k` → `'create'`）。コマンドは左の欄の検索アイコンからしか開けない（`sidebar-search-click-1440.png`）。開いても状態の印・「操作」「タスク」の見出し・完了の検索・「「…」で開始」が無い（N1） |
| 16 | フォーカスの輪が二重・角丸の外 | 直った | 入力欄は外枠 `--accent`＋3px `--accent-subtle`、中の outline なし。ボタンは `--focus-ring` の 2px | — |
| 17 | 選択の箱の行がボタンを積んだ形 | 残った | 行の地が `rgb(43 45 48)`（変数に無い）・角丸 4px・行の間に 1px の線（`home-agentmenu-1440.png`） | 7.5 の `.combo { appearance:none; background:transparent; border:0 }` |
| 18 | 一覧の理由が長文のまま | 残った | 「確認画面が出ています。Terminal で答えてください」（1920px で全文、1440px で「確認画面が出ています。Termi…」）。競合・停止は理由なし | `shortReason`（7.8） |
| 19 | Stats: 期間・100% の点・名前の重なり | 一部 | 期間（7日/30日/90日/すべて）・縦軸 104%・表示名・上の数字の補足が入った（`stats-1440.png`） | 期間が種類と同じチップで並び「すべて」が2つ（N14）。1024px で「Claude Code · opus 4件」が図の枠の右へ 48px 出る（`stats-1024.png`）。組み合わせ1つの見本は無く未確認 |
| 20 | 空・初回に使えない部品 | 残った | タスク0でも列見出し・チップ「すべて 0」・絞り込み・下の帯（`empty-home-1440.png`）。初回も同じ（`firstrun-home-1440.png`） | 7.11 の表のとおり出さない。空の文は見出し＋本文の2段に |
| 21 | 無効の primary が薄い青 | 一部 | 入力欄の開始ボタンは灰色の地になった | Merge の無効が `opacity: .4`。CSS に `disabled` の `opacity` の規則が1つ残る |
| 22 | 文言の揺れ | 一部 | 「止まった」「やめる」「1 files」「10時間0分」は消えた | 情報欄の「`Workspace` を開く」の前半だけ等幅（3画面とも）。「うち待ち なし」（0 なら補足ごと出さない）。「検証は未実行」（「未実行」＋「検証を実行」）。Workspace の画面「左の木からファイルを開いてください」「右の Git の欄で確認する」。初回の浮く入力欄「〜で設定してください」 |
| 23 | 確認の見出しが動詞1語 | 残った | 見出し「Merge」「Discard」、本文が問い、ボタン「Merge」「Discard」（`task-merge-unverified-1440.png`・`task-discard-confirm-1440.png`） | 7.15 の表 |
| 24 | 効かないキーの案内 | 一部 | `/` は絞り込みに入る。⌘, で Settings | `?` を押しても何も出ない。左下の「?」はボタンでない（`.side-foot` に `button` が0）。`G T/S/W` が効かない。1440px で `[` が効かない。下の帯の「⌘K コマンド」は今は New task を開く（嘘の案内） |
| 25 | 裏の失敗をトーストにする | 直った | HMR の WebSocket が失敗してもトーストが出ない | 接続の1行（`.conn-line`）は見られなかった |
| 26 | 種類の札が全行で枠付き | 残った | `.row .c-kind` の中に枠付きの札（角丸 4px） | 7.8 |
| 27 | 最後の1〜2文字だけ次の行 | 残った | Stats の空「…ここに成績が / 貯まります」（`empty-stats-1440.png`）、情報欄「うち待 / ち なし」 | `text-wrap: pretty; word-break: auto-phrase` |
| 28 | 初回のコードの札が改行をまたぐ | 残った | 「（ `claude` · `codex login` · / `gemini` ）」（`firstrun-home-1440.png`） | 9.6（R8） |
| 29 | 初回に5つの Agent | 残った | Claude Code・Gemini CLI・Aider・Codex CLI・Ollama の5行 | 3つだけ。並びも Claude・Codex・Gemini |
| 30 | Agents の区分に丸が無い | 直った（設計で解決） | v3 で「未導入は数えない」と決めた。見本はログインが必要な Agent が0なので丸なしが正しい | — |
| 31 | ⌘ と K が別の箱 | 直った | 「⌘ K」が1つの箱 | 逆に「J K」（順に押す・別のキー）が1つの箱になった（N17） |
| 32 | 経過が細かすぎる | 直った | 「10時間」「18分」 | — |
| 33 | 選んだ行と乗った行が同じ地 | 直った | 選んだ行 `--bg-active`＋左 2px の `--accent`、乗った行 `--bg-hover`（`home-jk-hover-1440.png`） | — |
| 34 | Terminal にホスト名 | 残った | Workspace の画面の Terminal に実際のユーザー名とホスト名（「user@host demo-repo %」の形）（`workspace-1440.png`） | `lineupDemo.ts` は `PS1: '$ '` だけを渡しているが、zsh は `PROMPT` と `~/.zshrc` を読むので効かない。見本では `ZDOTDIR` を空の一時フォルダにし `PROMPT='$ '` を渡す |

## 新しい指摘

重さ: **S1** 使えない・誤解させる／**S2** プロの水準を明らかに下回る／**S3** 目に付く仕上げの粗さ／**S4** 細部。番号は N。

### S1

**N1. ⌘K が New task を開き、コマンド（タスクの検索）がキーで開けない**
- 画面・幅: 全画面・全幅
- 再現: ホームで ⌘K（`cmdk-1440.png`）。浮く入力欄が開く。下の帯は「⌘K コマンド」、Settings › キーは「New task C / ⌘K」と書いている
- 何が悪いか: 第1回では動いていたコマンドが、キーで開けなくなった（後退）。Linear・Raycast・Cursor・Vercel・GitHub はどれも ⌘K でコマンド。手が覚えたキーが別の物を開くのは、プロの道具で最も嫌われる種類の驚き。設計 2.4・7.16 とも ⌘K はコマンド。タスクが 57 件ある見本で、完了のタスクへ飛ぶ手段が「もっと見る」しかない
- 直し方: `src/web/appKeys.ts` の `if (k === 'k') return 'create'` を `return 'commandPalette'` に。`CommandPalette` は 2.4 のとおり: 行の左に `TaskStatusIcon`（14px）、「操作」「タスク」の見出し（28px・12px `--text-tertiary`）、完了・Discard 済みも検索に含める、先頭に「「{文}」で開始 ⌘↵」。下の帯と Settings › キーの文を同じ表（`ShortcutTable`）から作る
- 優先度: 最優先

**N2. 「Workspace で開く」・Diff の ↗・Workspaces の行が、そのタスクの Workspace へ行かない**
- 画面・幅: タスク画面・Workspaces、全幅
- 再現: `/tasks/demo-01` で「Workspace で開く」→ `/workspaces/3a7bc654ad46?file=src/settings.ts`。リポジトリ本体が開き、タブ「settings.ts」に「このファイルは開けません: 見つからない」（`task-open-workspace-1440.png`）。`/workspaces` で行を押す → タスク画面 `/tasks/demo-01` へ（`workspaces-row-click-1440.png`）
- 何が悪いか: 製品の目的「たまにソースを読む・少し直す」の唯一の入口が、見本では必ず失敗する。Workspaces の表はタスクの Workspace の一覧なのに、行を押すと Workspace でなくタスクへ行く。見本の `api/workspaces` はリポジトリ本体の1件だけなのに、表と左の欄は「5」と数える（数と中身の食い違い）
- 直し方: ①見本（`lineupDemo.ts`）でタスクごとに `git worktree add` し、`demoDiff` のファイルを実際に書いてコミット（13.2）。②`WorkspacesTable` の行は `/workspaces/:workspaceId` へ（右クリックのメニューに「タスクを開く」）。③1行目にリポジトリ本体の行（頭文字の印＋「リポジトリ本体（demo-repo）」）。④ファイルが無いときの文は「{パス} はこの Workspace にありません」＋「タスク画面で Diff を見る」
- 優先度: 最優先

### S2

**N3. 承認待ちの帯が2つの形。Stats・Workspaces では上の帯の上に出て、左の欄と揃わない**
- 画面・幅: Stats・Workspaces（1280・1440）。比べる相手はホーム
- 再現: 一時リポジトリの `workbench.config.json` を変える → ホーム（`approval-home-1440.png`）と Stats（`approval-stats-1440.png`）を並べる
- 何が悪いか: ホームは `.page-head` の下・1行・印 14px・primary「内容を見て承認」。Stats・Workspaces は `.main` の一番上・2行（「設定ファイルの承認待ちです / 承認するまで、設定由来の…」）・印 20px・通常ボタン。上の帯が y=80 に押し下がり、左の欄のリポジトリ名（y=24）と 56px ずれる（第1回の指摘 8 が別の形で戻った）
- 直し方: `StatusBand`（`.band.approval`）を1つにし、全画面で `.main > .page-head + .band.approval`（14 章）。1行目 13px（`workbench.config.json` は等幅）、右に primary sm「内容を見て承認」。Settings › 設定ファイルの本文の箱（`.trust-head`）は別部品として残す
- 優先度: 高

**N4. 浮く入力欄に幕が無く、ホームでは上の入力欄に重なる。入力欄によって初期の Agent · モデルが違う**
- 画面・幅: ホーム `?compose=1`・タスク画面で C、全幅（`compose-1440.png`・`c-on-task-done-1440.png`）
- 何が悪いか: `.overlay-layer` の地が透明なので、浮いた箱の下に一覧の文字が透けて続き、どこまでが箱か分かりにくい（影 `0 8px 24px rgb(0 0 0/.45)` だけでは暗い地の上で境目が立たない）。ホームでは上の入力欄（placeholder 同じ文）の真上に同じ形の入力欄が重なり、入力欄が2つに見える。初期値はホームが「Claude Code · sonnet 推奨」、浮く入力欄が「Claude Code · opus」（推奨の札なし）で、同じ指示でも入口で別のモデルが選ばれる
- 直し方: `.overlay-layer { background: var(--overlay); }`（設計の `--overlay`。無ければ `rgb(0 0 0 / .5)`）。ホームでは `create` と `?compose=1` は上の入力欄にフォーカス（9.2「ホームなら上の入力欄」）。初期値は 8.3 の1つの関数（`initialSelection(kind)`）を両方で使う。幅は `min-width: 1366px` で 680px。下の帯 36px を足す
- 優先度: 高

**N5. タスク画面の Diff が素の文字で、見本の Monaco の Diff に届かない**
- 画面・幅: タスク画面（要対応・作業中・入力待ち）、全幅。見本 `mockups/task-attention-1440.png` と `task-attention-1440.png` を並べる
- 何が悪いか: 行番号が無い、追加・削除の行に地が無く文字の色だけ、`+`/`−` が 1 列目に浮いて字下げが崩れる、構文の色が無い。帯にファイルの増減（+18 −6）・`FileChangeBadge`・Diff / File の切り替えが無い。Cursor・GitHub の差分と比べて「読む」道具に見えない。製品の目的（ソースを読む）の中心の面
- 直し方: `DiffPanel` を Monaco の DiffEditor（`theme: 'lineup-dark'`、4.1 の表）に。幅 900px 以上は左右、未満は上下（3.1）。帯 40px: パス（等幅・頭を省略）＋`+18 −6`＋`FileChangeBadge`、右に `Diff | File` のチップ・「Workspace で開く」・コピー。完了は 9.3.1 の Merge のコミットの差を同じ部品で
- 優先度: 高

**N6. Terminal の欄が粗い（タブが大きい・出力が下に張り付く・停止の情報が無い）**
- 画面・幅: タスク画面、全幅（`task-attention-1440.png`・`task-stopped-1440.png`）
- 何が悪いか: タブ「Claude Code」が 14px/500・高さ 28px・地 `--bg-active` で、帯の中で一番強い要素になっている（Diff の帯のファイル名 13px より大きい）。出力が欄の下端に寄り、上に 190px の空き。Shell のタブ・＋・「Agent を停止」（設計 9.3 の帯）が無い。停止のタスクで終了コードも「指示を複製して書き直す」も無く「Agent は動いていません」だけ。出力の左 592px と入力欄の左 572px がずれる
- 直し方: `.term .tabbtn` を 12px/500・高さ 24px・地は選んだときだけ `--bg-active`、印 14px。出力は上から流す（`justify-content: flex-start`）。帯の右に ghost sm「Agent を停止」（作業中・要対応・入力待ち）。停止は出力の最後に「Agent は停止しました（終了コード 1）」＋通常ボタン「指示を複製して書き直す」。出力と入力欄の左を 16px にそろえる
- 優先度: 高

**N7. 確認ダイアログが検証の状態を言わない（Merge・未実行）**
- 画面: 要対応（検証が未実行）で Merge（`task-merge-unverified-1440.png`）
- 何が悪いか: 見出し「Merge」、本文「変更を Commit して Merge し、完了にしますか？」。検証が未実行であることに触れず、「検証を実行」の選択肢も無い。GitHub の「必須チェックが未完了」の確認に比べ、main に入れる操作の確認として情報が足りない
- 直し方: 7.15 の表のとおり。見出し「検証を実行せずに Merge しますか」、本文「検証コマンド npm test はまだ実行していません。Merge すると、2 files の変更が main に入ります。」、ボタン「キャンセル／検証を実行／Merge する」。指摘 23 と同時に
- 優先度: 高

**N8. Settings の中身が見本より薄く、部品が設計と違う**
- 画面・幅: Settings 5区分、全幅（`settings-*-1440.png`）
- 何が悪いか:
  - 一般: 同時実行の上限が素の文字入力（`<input type="text" class="num-field">`。`Stepper` でない）。「Base branch の初期値」の行が無い。切り替えが `role="switch"` なのに `aria-pressed`（読み上げで状態が伝わらない。`aria-checked` が要る）
  - タスク: 説明にバッククォートがそのまま「`workbench.config.json`」と出る。種類の表・推奨の決め方・Merge の方式が無く、一般と同じ「同時に動かす Agent の上限」をもう一度出す
  - 設定ファイル: 「承認済み」の1行だけ。承認済みの内容（検証コマンド・Setup・Agent・モデル）と承認の記録が無い
  - キー: 1列・行 60px（設計は2列・36px）。「New task C / ⌘K」と2つのキーを1つの箱に「/」で入れる。「Terminal にフォーカス ⌘`」（設計は ⌘J）。G T / G S / G W・`/`・F2 が無い。見出し「ショートカット一覧」（設計「キーの一覧」）
- 直し方: 9.5.1〜9.5.5 のとおり。`Stepper`（32px、−/＋ 32px 四方、値の欄 52px、等幅）、`Switch` は `aria-checked`。説明文の中のファイル名は `<code>`。キーは `ShortcutTable` を2列（`.keys-grid`、1200px 未満1列）、行 36px、キーの列 132px
- 優先度: 中

### S3

**N9. 文字の階層が平ら（一覧の題名＝画面名の大きさ）**
- 画面・幅: ホーム・左の欄、全幅
- 測った値: 上の帯の画面名「Tasks」14px/600、一覧の題名 14px/400、左の欄のナビ 14px/500、New task 13px/500、グループ見出し 12px/600、列見出し 12px/400 `--text-tertiary`（5.8:1）
- 何が悪いか: 画面名と行の題名が同じ 14px で、太さの差だけ。左の欄のナビが本文の一覧より目立つ。Linear は行 13px/500・ナビ 13px/500・画面名 14px/600 で、行が詰まって見え、画面名が1段上に立つ
- 直し方: `.row .ttl { font: 500 13px/20px var(--font-ui) }`、`.sidebar .nav-item { font-size: 13px }`（`--text-base`）。行の高さ 36px のまま。数字の列（経過・費用）は `font-variant-numeric: tabular-nums` を確かめる
- 優先度: 中

**N10. Workspaces の表の細部が設計と違う**
- 画面・幅: Workspaces、全幅（`workspaces-1440.png`・`workspaces-1920.png`）
- 何が悪いか: 表の左の内側 12px（列見出し x=252）が上の帯の「Workspaces」（x=264）とずれる。列見出し 11px・高さ 33px、行 38.5px（設計 32・40）。状態の印と文字が題名より 2px 上。状態を「印＋文字」で列にしているのに、タスクの題名が「名前」の列。Agent の列にモデルが無い。上の帯に primary「New workspace」（設計は ghost「空の Workspace を作る」。左の欄の New task と画面に primary が2つ）。行に `cursor: pointer` が無い。1920px で列が全幅に散る
- 直し方: 9.8 の列（状態の印 20px｜タスク｜ブランチ（等幅）｜変更「2 · +48 −12」｜Agent · モデル｜最終更新｜→）、左右 24px、行 40px、見出し 32px・12px。`.ws-row { cursor: pointer }`。1600px 以上は最大 1440px
- 優先度: 中

**N11. 情報欄の数字の区画が狭く、補足が折り返す**
- 画面・幅: タスク画面、1024〜1440（`task-attention-1440.png`・`task-attention-1024.png`）
- 何が悪いか: 区画の幅 139px に「作業 10時間 · うち待ち なし」が入らず「うち待 / ち なし」と単語の途中で切れる。費用の「途中」が停止のタスクにも出る。追加の指示「0 回」が完了・Discard 済みでも同じ強さ
- 直し方: 0 の補足は出さない（7.17）。経過の補足は「うち待ち 6分」だけにし「作業 n時間」は title へ。補足は `white-space: nowrap; overflow: hidden; text-overflow: ellipsis`。「途中」は作業中・要対応・入力待ちだけ
- 優先度: 中

**N12. Stats の期間と種類が同じチップで並び、「すべて」が2つ**
- 画面・幅: Stats、全幅（`stats-1440.png`）
- 何が悪いか: 上の帯に「7日 30日 90日 すべて」「すべて 52 不具合修正 18 …」が同じ形のチップで並ぶ。どちらの「すべて」が何か読めない。1024px では帯の右端まで埋まる。合格1件あたりの費用だけ「$0.925」（3桁）で、ほかは2桁。図は SVG が固定幅で、1440px でも左に約 100px・右に約 100px の空き
- 直し方: 期間は右端の `.select.sm`（clock＋「すべての期間」、9.4）。費用は全画面で小数2桁（1セント未満だけ3桁）。図は `viewBox` を枠の幅に合わせて伸ばす
- 優先度: 中

**N13. 初回の浮く入力欄の文が枠に貼り付く**
- 画面・幅: 初回（Agent 0）で Stats から C、全幅（`firstrun-compose-on-stats-1440.png`）
- 何が悪いか: 「使える Agent がありません。Settings › Agents で設定してください」の左が箱の左端（x=401）に接し、内側の余白が0。リンクになっていない
- 直し方: 8.4 のとおり 9.6 の案内（短縮版）を箱の中に: 内側 16px 20px、1文＋primary sm「Agents を開く」
- 優先度: 中

**N14. Settings › Agents の補足の行が表の左端に貼り付く**
- 画面・幅: Settings › Agents、全幅（`settings-agents-1440.png`）
- 何が悪いか: 「既定のモデル: opus · sonnet · haiku」が x=473（表の枠の線）から始まり、名前の列（x=521）とずれる。Ollama の「モデル一覧に出していません…」も同じで、1行に収まらず2行目の頭が詰まる。並びが Claude・Gemini・Aider・Codex・Ollama で、使える物と未導入が交互
- 直し方: 補足は `.agent-row` の中の名前の下（左 48px＝開閉の印の右）に 12px `--text-tertiary`。並びは「使える → ログインが必要 → 不明 → 未導入」、同じ状態は Claude Code・Codex CLI・Gemini CLI・Aider・Ollama の順
- 優先度: 中

**N15. 左の欄の下が詰まる（Settings の地と「Lineup ?」が接する）。実行中の数が合わない**
- 画面・幅: Settings の各区分（左の欄の Settings が選ばれた状態）、全幅（`settings-general-1440.png`）
- 何が悪いか: 選ばれた Settings の地（幅 160px）の右端に「Lineup」の文字が接し、`?` は押せない飾り。左の欄は要対応・競合・入力待ち・作業中で4件のタスクを出しているのに「Agent 3 / 4 実行中」
- 直し方: 下の段は `display: flex; gap: 8px`、Settings の行は `flex: 1`、右端に 28px の icon ボタン `?`（`aria-label="キーの一覧"`）。製品名「Lineup」は消す（タイトルの帯で足りる）。n の数え方は 2.2（4状態）に合わせるか、競合を数えない理由を設計に書く
- 優先度: 中

### S4

**N16. 1024px の印だけの左の欄に「競合」の文字が出る** — `home-1024.png`。72px の欄でタスクの印の右に「競合」（12px）が残り、ほかの行と形が違う。`.rail .side-task .tag { display: none }`、状態は印と title で
**N17. 下の帯の「J K」が1つの箱** — 7.2 の決まり（順に押す・別のキーは別の箱）と逆。`<Kbd keys={['J']} /> <Kbd keys={['K']} />`、間 4px
**N18. 作業中の上の帯の下に素の1行が入る** — `task-working-1440.png`「Agent の作業中は Merge できません。作業が終わるまで待ちます」が帯でも区画でもない 12px の行として出て、Merge の title と重複。消して、検証の区画の下に「Agent が終わったら検証します。未実行のまま Merge すると確認が出ます」（9.3）
**N19. 選択の箱の並びが推奨から始まらない** — `home-agentmenu-1440.png`。opus が先頭、推奨の sonnet が2行目。「CLI の既定」の行が Agent ごとに3行あり、実績なしが7行並ぶ。並びは 7.5（推奨 → 件数の多い順 → 実績なし）、「CLI の既定」は実績がある時だけ
**N20. 情報欄の Diff の一覧が `M` の記号のまま** — 3画面とも。`FileChangeBadge`（「変更」30×18px、`--status-waiting`／12%）と行の右に `+18 −6`（7.7・9.3）
**N21. 承認ダイアログの初めのフォーカスが「ファイル全体を見る」** — 7.16 は「キャンセル」。取り消しにくい操作の確認で、Enter の誤操作の向きを安全側に

## 色のコントラスト（測った値）

| 組み合わせ | 比 | 判定 |
|---|---|---|
| `--text-primary` #e8e9ec / `--bg-canvas` #131417 | 約 15.6:1 | 良い |
| `--text-secondary` #a8abb3 / `--bg-canvas` | 8.0:1 | 良い |
| `--text-tertiary` #8d919a / `--bg-canvas`（列見出し・下の帯・補足） | 5.8:1 | AA |
| `--text-tertiary` / `--bg-elevated` #1a1b1f（入力欄の中の補足） | 5.5:1 | AA |
| `--text-disabled` #5a5e66 / `--bg-canvas` | 2.8:1 | 無効の表示としては可 |
| 無効の Merge（`--text-disabled` を `opacity: .4`、地 `--bg-active` も .4） | **1.34:1** | 読めない。`opacity` を外せば 2.6:1 |
| 白 / `--accent` #2f6be8（primary） | 4.8:1 | AA（13px/500 なのでぎりぎり。600 にすると読みやすい） |
| `--text-tertiary` / 選んだチップの地（`--accent` 16%） | 5.0:1 | AA |

## 直す順番（上位10件）

1. N1 ⌘K をコマンドに戻す（`appKeys.ts` の1行）。下の帯・Settings › キーの文も同じ表から
2. N2 見本のタスクごとに Workspace を作り、「Workspace で開く」・Workspaces の行が正しい Workspace を開くように
3. 指摘 11・13 完了は Merge の差分を出し、競合・停止の見本に実ファイル・終了コードを入れて、数字と中身を一致させる
4. 指摘 9・34 Workspace の画面を v3 の 9.9（48px の帯・`lineup-dark`・変更の欄・Commit）に。見本の Terminal は `ZDOTDIR`＋`PROMPT='$ '` でホスト名を消す
5. N3 承認待ちの帯を1つの部品にし、全画面で `.page-head` の下へ
6. N5 タスク画面の Diff を Monaco の DiffEditor（行番号・行の地・ファイルの札・Diff/File）に
7. N4 浮く入力欄に幕を付け、ホームでは上の入力欄を使い、初期の Agent · モデルを1つの関数にそろえる
8. 指摘 23・N7 確認ダイアログを問いの見出し・結果の本文・「〜する」のボタンにし、未実行・失敗の Merge に「検証を実行」を
9. 指摘 12・17・N19 選択の箱を ↑↓・外のクリック・透明な行・推奨が先頭に
10. 指摘 20・28・29 空・初回で列見出し・チップ・下の帯を出さず、初回の Agent を3つにし、ログインのコマンドを表の行へ

