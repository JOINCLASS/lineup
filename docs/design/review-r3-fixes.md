# review-r3 の対応表（T7 の分）

| 指摘 | 内容 | テスト（tests/e2e/review-r3-fixes.test.ts） | 直した・直さない |
|---|---|---|---|
| N8 | Settings の部品の寸法 | 「数の入力と切り替えが設計の寸法」: stepper 高さ 32・−＋ 32×32・値の欄 52 以上、switch 32×18・つまみ 14×14（::after を実測） | 直した（`.stepper`・`button.switch`。設計 7.23）。switch の属性は既存テストが "checked" の文字を禁じるため `aria-pressed` のまま。同時実行上限は既存テストが 1〜16 を前提にするため 1〜100 にしない |
| N14 | Agents のモデル入力の位置 | 「Agents のモデル入力は詳細の見出し列より右」 | 直っていることを確認 |
| 10 | 承認の内容（Agent・Setup・検証・モデル） | 「設定ファイルの承認の内容に…」 | 直っていることを確認 |
| 5 | 「…」メニュー | 「…」はキーで動き、Esc と外クリックで閉じ… | 直した |
| 9・17・28・N17・23・N2 | 6件の再確認 | FR-17 の 6 テスト | 直した（23 は先行タスクで直っていた） |
| 2-1〜2-3・3-1・1-2・1-3 | 同種の問題 | FR-18 の 4 テスト | 直した |

## 全指摘の対応表

`docs/design/review-r3.md` の指摘 77 件（第1回の 1〜34・第2回の N1〜N21・新しい N22〜N43）を 1 件 1 行にした。`tests/e2e/all-screens.test.ts`（T8）が、review-r3 の指摘番号がすべてこの表にあること・テスト欄のファイルが実在すること・「直さない」に理由があることを検査する。

- 本計画（第5版J）の範囲: 上位 10 件（N22〜N31）、「直した」とされたのに未修正だった 6 件（9・17・28・N17・23・N2）、Settings の中身（N8・N14・N32・N33・10）、「…」メニュー（5・N31）、同じ種類の問題（`docs/design/similar-issues.md`）
- 範囲外の指摘は「直さない」とし、理由を書いた。見本 PNG と設計 7.11・7.15・9.9 が食い違うときは設計書を優先した
- 略記: RC = `tests/e2e/review-r3-fixes.test.ts`、AS = `tests/e2e/all-screens.test.ts`

| 指摘 | 内容 | テスト | 直した・直さない |
|---|---|---|---|
| 1 | C で入力が浮かない（幅・リポジトリ名・下の帯・下の列） | tests/quick-compose.test.tsx「浮く入力欄は 680px・リポジトリ名・下の帯があり、下の列は1行で開始は右下」 | 直した（T5。FR-10） |
| 2 | 作業中でも Merge が押せる | tests/task-view.test.tsx「作業中は Merge が無効になる」・tests/verify-freshness.test.ts「作業中タスクの Merge 拒否（API と MCP）」 | 直った（r3 時点）。API・MCP でも拒否するようにした（T1。FR-3） |
| 3 | 長いモデル名が隣の列に重なる | — | 直さない（見本データに長い名前が無く、設計 3.2 の短縮は本計画の範囲外。r9 でも指摘されていない） |
| 4 | 読み込み中に入力欄が消え一覧が跳ねる | tests/e2e/review-r3-fixes.test.ts「読み込み中の Workspace に「見つかりません」が出ず骨組みが出る」 | 直した（入力欄は 0ms から固定。Workspace・Stats の骨組みは T7。FR-18） |
| 5 | 「…」が何も起きない | tests/e2e/review-r3-fixes.test.ts「「…」はキーで動き、Esc と外クリックで閉じ…」 | 直した（T7。FR-14） |
| 6 | 複製がクリップボードへのコピー | tests/task-new.test.tsx | 直った（r3 時点。同じ指示・種類で開く） |
| 7 | Settings の区分が偽のリンク | tests/settings-general.test.tsx | 直った（r3 時点。5 区分のページ） |
| 8 | 本文の余白・上の帯のずれ | tests/e2e/home-rail.test.ts | 直った（r3 時点。Workspace 画面の帯は T4 で作り直し） |
| 9 | Workspaces・Workspace 画面が旧デザイン | tests/workspace-view.test.tsx「Git 欄は設計 9.9 の構成」・tests/e2e/review-r3-fixes.test.ts「9: Workspace の画面に素のチェックボックス・ラジオ・minimap が無く…」 | 直した（T4・T7。FR-7・FR-17） |
| 10 | 承認の帯・ダイアログの内容 | tests/e2e/review-r3-fixes.test.ts「設定ファイルの承認の内容に Agent・Setup command・検証コマンド・モデルが出る」 | 直した（setup・models も一覧に出る。T7。ダイアログの +/− の記号は直さない） |
| 11 | Diff が空で数字と食い違う | tests/task-view.test.tsx「競合タスクの競合件数と帯のファイル名が一致する」・「停止タスクに終了コードと最後の出力が表示される」 | 直した（競合は N29、停止は N38。T6・T7） |
| 12 | Esc が効かない・選択の箱がキーで動かない | tests/quick-compose.test.tsx「入力欄で Esc → 一覧の行にフォーカスが移り、続く J は入力に入らない」・「選択の箱は外クリックで閉じる」 | 直した（T5。FR-9） |
| 13 | 見本データが状態と矛盾 | — | 直さない（見本データの細部。検証出力「demo」・上限 4 に対する数は本計画の範囲外。競合・停止の見え方は N29・N38 で直した） |
| 14 | 1024 で一覧が使えない／1920 で離れる | tests/e2e/home-rail.test.ts | 直った（狭幅の左の欄 88px は維持。1600px 以上は一覧の上限 1440px を styles.css に持つ） |
| 15 | ⌘K の状態が文字だけ・開始できない | tests/e2e/keys-command.spec.ts | 直した（⌘K のコマンドと開始。操作の行のキー・見出し・角丸 12px は直さない: N39） |
| 16 | フォーカスの輪が二重・角丸の外 | tests/e2e/compose.test.ts | 直った（12/15 の直しを維持） |
| 17 | 選択の箱の行がボタンを積んだ形 | tests/e2e/review-r3-fixes.test.ts「17: 選択の箱の行は積んだボタンの地・枠でなく、角丸と余白が箱と同心」 | 直した（T7。FR-17） |
| 18 | 一覧の理由が長文のまま | — | 直さない（`shortReason`（設計 7.8）は本計画の範囲外） |
| 19 | Stats | tests/e2e/stats-recommend.test.ts「1024 幅で上の帯が 48px に収まり横スクロールが無く…」 | 直した（N12・N24・N25・N37 の分。T3） |
| 20 | 空・初回に使えない部品 | tests/stats-unify.test.ts「実績 0（全期間）は設計 7.11 の見出しと1文だけで…」 | 直した（Stats の実績 0 は 7.11 の見出し＋1文。Workspaces の空の注記・初回の浮く入力欄は直さない: N13） |
| 21 | 無効の primary が薄い青 | tests/e2e/approval-empty-contrast.spec.ts | 直った（r3 時点。`opacity` を使わない） |
| 22 | 文言の揺れ | tests/stats-view.test.tsx「単位は数と単位が離れず、1 件でも複数形にしない」 | 直さない（Workspace の Git 欄の「ステージ済み」「マージコミットを作る」・情報欄の `Workspace` の等幅は残した。11 章の語への統一は範囲外。単位の離れだけ直っている） |
| 23 | 確認の見出しが動詞1語 | tests/e2e/review-r3-fixes.test.ts「23: Discard の確認は見出しが問い（？なし）・ボタン「Discard する」…」 | 直した（T6・T7。設計 7.15 の表を優先） |
| 24 | 効かないキーの案内 | tests/task-view.test.tsx「案内する / ? G を案内から外すか動作させる」 | 直した（T5。キー定義を単一にし、`?` を動作させた。FR-11） |
| 25 | 裏の失敗をトーストにする | tests/error-banner.test.tsx | 直った（r3 時点） |
| 26 | 種類の札が全行で枠付き | — | 直さない（設計 7.8 の一覧の札は本計画の範囲外） |
| 27 | 最後の1〜2文字だけ次の行 | — | 直さない（`text-wrap` の全面適用は範囲外。Settings の補足には適用済み） |
| 28 | 初回のコードの札が改行をまたぐ | tests/e2e/review-r3-fixes.test.ts「28: 初回の案内は文の途中にコードの札を置かず…」 | 直した（T7。FR-17） |
| 29 | 初回に5つの Agent | tests/agent-kinds.test.ts | 直った（r3 時点。3 つ） |
| 30 | Agents の区分に丸が無い | — | 直った（r3 時点。設計で解決） |
| 31 | ⌘ と K が別の箱 | — | 直った（r3 時点。⌘K は 1 つの箱。J K は N17） |
| 32 | 経過が細かすぎる | — | 直った（r3 時点。「9時間」「18分」） |
| 33 | 選んだ行と乗った行が同じ地 | — | 直った（r3 時点。行の地の規則は T7 の FR-14 で確認） |
| 34 | Terminal にホスト名 | — | 直った（r3 時点。見本は `$` のみ） |
| N1 | ⌘K が New task を開く | tests/e2e/keys-command.spec.ts | 直った（r3 時点） |
| N2 | 「Workspace で開く」・行が正しい Workspace へ行かない | tests/e2e/review-r3-fixes.test.ts「N2: 「Workspace で開く」でそのタスクの Workspace の木が src まで開き…」 | 直した（T7。FR-17） |
| N3 | 承認待ちの帯が2つの形 | tests/e2e/approval-empty-contrast.spec.ts | 直った（Home・Stats・Workspaces・Settings で同じ帯。高さ 44px は直さない: N43） |
| N4 | 浮く入力欄に幕が無い・初期値が違う | tests/quick-compose.test.tsx | 直した（幕は `--overlay-soft` を維持。幅・下の帯・下の列は T5） |
| N5 | タスク画面の Diff が素の文字 | tests/task-view.test.tsx「Diff の帯が1段である」 | 直した（Monaco の差分。帯を 1 段にし増減・札を入れた: T6。FR-12） |
| N6 | Terminal の欄が粗い | — | 直さない（Terminal の欄の作り直しは本計画に無い。停止時の終了コードと最後の出力は N38 で直した） |
| N7 | 確認が検証の状態を言わない | tests/task-view.test.tsx「未実行・古い検証の Merge で「検証を実行」が出る」 | 直した（T6。FR-13。設計 7.15 の表のとおり） |
| N8 | Settings の中身が薄い | tests/e2e/review-r3-fixes.test.ts「数の入力と切り替えが設計の寸法…」 | 直した（T7。FR-16。同時実行上限は既存テストの 1〜16 を維持） |
| N9 | 文字の階層が平ら | — | 直った（r3 時点） |
| N10 | Workspaces の表の細部 | tests/workspace-view.test.tsx「Workspaces 表に名前・状態・変更数が出る」 | 直さない（列見出しの寸法・並び順の細部（設計 9.8）は範囲外。表の中身と 1 行目のリポジトリ本体は N2 で直した） |
| N11 | 情報欄の数字の区画が狭い | — | 直さない（N41 と同じ。区画の幅の見直しは範囲外） |
| N12 | Stats の期間と種類が同じチップ | tests/stats-unify.test.ts「期間は選択の箱（combobox）で、チップではない」・「0 件の種類はチップに出ない」 | 直した（T3。FR-6） |
| N13 | 初回の浮く入力欄の文が枠に貼り付く | — | 直さない（初回の浮く入力欄の文面（設計 8.4）は範囲外） |
| N14 | Settings › Agents の補足が表の左端に貼り付く | tests/e2e/review-r3-fixes.test.ts「Agents のモデル入力は詳細の見出し列より右」 | 直した（T7。FR-16） |
| N15 | 左の欄の下が詰まる・実行中の数 | tests/e2e/home-rail.test.ts | 直さない（左の欄の下の余白は 12/16 の直しを維持するのみ。実行中の数の数え方は範囲外） |
| N16 | 印だけの左の欄に「競合」の文字 | tests/e2e/home-rail.test.ts | 直った（r3 時点） |
| N17 | 下の帯の「J K」が1つの箱 | tests/e2e/review-r3-fixes.test.ts「N17: 下の帯の「J K」は別々の箱」・tests/quick-compose.test.tsx「Settings・下の帯・? が同じ定義から出て、J K は2つの箱」 | 直した（T5・T7。FR-11） |
| N18 | 作業中の上の帯の下に素の1行 | — | 直さない（検証の区画への文の移動は範囲外。作業中は Merge が無効で理由が出る） |
| N19 | 選択の箱の並び | — | 直さない（「CLI の既定」「実績なし」の並びの整理は範囲外） |
| N20 | Diff の一覧が `M` の記号 | tests/task-view.test.tsx「ファイルの変更の札と増減が帯に出る（増減は表示中の差分と同じ数え方）」 | 直した（帯に `FileChangeBadge` と増減。T6。未追跡は `U`） |
| N21 | 承認ダイアログの初めのフォーカス | tests/config-trust-dialog.test.tsx | 直った（r3 時点。キャンセル） |
| N22 | ホームの入力欄で Esc → J・K が指示に入る | tests/quick-compose.test.tsx「入力欄で Esc → 一覧の行にフォーカスが移り、続く J は入力に入らない」 | 直した（T5。FR-9。上位 10 件） |
| N23 | Workspace とタスク画面で File の中身が違う | tests/workspace-view.test.tsx「Workspace の File・差分がタスク画面と同じ api.diff（base 付き）を読む」 | 直した（T4。FR-7。上位 10 件） |
| N24 | 1024 の Stats で上の帯がはみ出す | tests/e2e/stats-recommend.test.ts「1024 幅で上の帯が 48px に収まり横スクロールが無く…」 | 直した（T3。FR-6。上位 10 件。AS が 1024 の横スクロール 0 も測る） |
| N25 | 実績0の種類で空の図 | tests/stats-unify.test.ts「0 件の種類はチップに出ない」・「実績 0（全期間）は設計 7.11 の見出しと1文だけ…」 | 直した（T3。上位 10 件） |
| N26 | 浮く入力欄の下の列が折り返す | tests/quick-compose.test.tsx「浮く入力欄は 680px・リポジトリ名・下の帯があり、下の列は1行で開始は右下」 | 直した（T5。上位 10 件） |
| N27 | Diff の帯が2段 | tests/task-view.test.tsx「Diff の帯が1段である（タスク画面の Diff 欄に帯が1つだけ）」 | 直した（T6。上位 10 件） |
| N28 | 構文の色が無く overview ruler が出る | tests/task-view.test.tsx「構文の色の規則がテーマにある」・「overview ruler が無い」 | 直した（T6。上位 10 件） |
| N29 | 競合の印が追加の行として出る | tests/e2e/review-r3-fixes.test.ts「競合の札と両側（Base 側・タスク側）があり、数字が表示中のファイル一覧と一致する」 | 直した（T7。FR-15。上位 10 件） |
| N30 | Settings › キーの表が実際と違う | tests/quick-compose.test.tsx「Settings・下の帯・? が同じ定義から出て、J K は2つの箱」 | 直した（T5。FR-11。上位 10 件） |
| N31 | 「…」が Esc で閉じず確認の後ろに残る | tests/e2e/review-r3-fixes.test.ts「「…」はキーで動き、Esc と外クリックで閉じ…」 | 直した（T7。FR-14。上位 10 件） |
| N32 | Agents のモデル入力が左端に貼り付く | tests/e2e/review-r3-fixes.test.ts「Agents のモデル入力は詳細の見出し列より右」 | 直した（T7。Ollama の文言は直さない） |
| N33 | Settings › 設定ファイルの本文が1行だけ | tests/e2e/review-r3-fixes.test.ts「設定ファイルの承認の内容に Agent・Setup command・検証コマンド・モデルが出る」 | 直した（承認の内容。T7。帯の出し分けは直さない） |
| N34 | `--text-disabled` が設計から変わった | — | 直さない（`#7a7e87` は無効の Merge の文字が `--bg-active` 上で 3:1 以上になるための意図的な値。設計の表の値より読めることを優先した） |
| N35 | 初回の注記に PATH の全文 | — | 直さない（初回の注記は範囲外。PATH はホームのパスを含むため、撮影では伏せている） |
| N36 | Diff の欄が 0.8〜1.5 秒空白 | — | 直さない（骨組みは Workspace と Stats に入れた（FR-18）。タスク画面の Diff の欄は範囲外） |
| N37 | Stats の種類・期間がアドレスに残らない | tests/stats-unify.test.ts「種類と期間がアドレスに残り、再読込（parseRoute）で復元される」 | 直した（T3。`?kind=` `?range=`。FR-6） |
| N38 | 停止の帯・Terminal に出力が無い | tests/e2e/review-r3-fixes.test.ts「停止で Terminal に終了コードと最後の出力が出る」 | 直した（T7。FR-15） |
| N39 | ⌘K の操作の行の細部 | — | 直さない（S4 の細部。⌘K は 12/15 の直しを維持） |
| N40 | Workspace を開くと承認ダイアログが勝手に開く | — | 直さない（再現条件が承認待ちの環境に限られ、本計画の範囲外。確認や許可確認に自動で Yes を送る経路は無い） |
| N41 | 情報欄の経過の補足が主の値と同じ | tests/task-workspace-ui.test.tsx「待ちが無いとき「うち待ち」が出ない」 | 直さない（待ちが 0 のときの出し分けは既存。補足の見直しは範囲外） |
| N42 | 一覧の Diff と情報欄で単位が違う | — | 直さない（11 章の単位への統一は範囲外） |
| N43 | 承認の帯の高さが 40px | — | 直さない（高さ 40px は各画面で同じ。44px への変更は見本との差が小さく範囲外） |
