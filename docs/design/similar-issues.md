# Lineup 同じ種類の問題の洗い出し（デザイン部・2026-12-16）

- 対象: `~/workspace/ai-workbench` の main（`820da70`。12/15 の CEO 指摘の直し〔`454c918`・`820da70`〕を含む）。読み取りと撮影・計測のみ。リポジトリのファイルは変えていない
- 起動: `WORKBENCH_DEV_NO_TOKEN=1 LINEUP_DEMO=1 npm run dev`（4330）。終わったあと止めた
- 道具: Playwright＋Chromium。1440×900 と 1024×700。読み込みは `page.route('**/api/**')` で応答を 1.5 秒遅らせ（`/api/events` は除く）、開いてから 300・900・1700・2400・5000ms の画面と、見えている文字・要素の位置・`layout-shift` を記録した。承認待ちは `/api/config-trust` を差し替えて作った
- 画像: `shots-similar/`（184 枚）。`load-*`＝読み込み中、`focus-*`＝フォーカス（2 倍で拡大）、`float-*`＝浮く部品、`indent-*`＝左端の揃え。ユーザー名・ホスト名・一時フォルダのパスは写っていない（見本の Workspace の Terminal は `$` だけ、パスは `worktrees/demo-02` の相対だけ）
- `docs/design/review-r3.md`（第3回）にある指摘は重ねて書かず番号だけ載せる
- 重さ: **重**＝間違った操作・判断を招く／**中**＝明らかに粗い・CEO が見つけたものと同じ見え方／**軽**＝細部

## 件数

| 種類 | 新しく見つけた件数 | 第3回に既にあるもの（参照のみ） |
|---|---|---|
| 1. 読み込み待ちで中身が出ない・違う文が出る・跳ねる | 12 | 4（骨組みの 36px のずれ）、N36（Diff の空白） |
| 2. フォーカスの輪・枠 | 10 | 16（⌘K。直った） |
| 3. 幕・影・重なり方 | 6 | N39（⌘K の角丸 8px） |
| 4. 一覧・木の階層と左端 | 8 | N10（Workspaces の列見出し）、N32（Agents のモデルの入力）、15・N19（⌘K・選択の箱） |

---

## 1. 読み込み待ち（データを待って部品ごと描かない・空の文・高さが跳ねる・間違った文）

### 1-1【重】New task の入力欄が、推奨が届く前に別のモデル（opus）を選んだ状態になり、そのまま開始できる
- 画面: 浮く入力欄（C、どの画面でも）とホームの常設の入力欄
- 再現: API を 1.5 秒遅らせて C。下の列の Agent が「Agent を確認中…」（〜1.6 秒）→「**Claude Code · opus**」（1.6〜3.5 秒）→「Claude Code · sonnet 推奨」（3.5 秒〜）と2回変わる。ホームでも 2.6 秒で opus、5 秒で sonnet 推奨（`load-qc-stats-C-80ms-1440`・`load-qc-stats-C-2600ms-1440`）
- 測った値: 要求の順は `/task-options`・`/agents/status`（0ms）→ `/stats/recommend?kind=…`（1.6 秒。種類の推定の後で初めて出る）。`loading` は `!choices || !options` なので、推奨が未着でも opus の時点で ⌘↵ が効く。種類の印も「種類」→「不具合修正」に変わり、横の Base branch の印が x=678→736 へ 58px 動く
- 何が悪いか: 「確認中」の後に出る値は確定した値に見える。この間に ⌘↵ を押すと、推奨（平均 $0.44）でなく opus（平均 $1.60）で Agent が動く。製品の中心の「タスクごとのモデルの使い分け・費用対効果」に反する。CEO が見つけた「読み込み中に間違った文が出る」と同じ種類で、こちらは操作の結果まで変わる
- 直し方: `HomeScreen`・`QuickCompose` で、推奨（`loadRecommendation`）が返るか失敗するまで `loading` を真にし、Agent の印は「Agent を確認中…」のままにする（`loading = !choices || !options || rec === undefined`。推奨の取得は 2 秒で打ち切って、そのときは既定へ）。種類と Agent の印に `min-width`（種類 96px・Agent 200px）を付けて、値が入っても右の印が動かないようにする

### 1-2【重】Workspace の画面を URL で開くと、読み込みの間「Workspace が見つかりません / ダッシュボードへ戻る」が出る
- 画面: `/workspaces/:id`（Workspace で開く・リロード・アドレスの共有）
- 再現: `/workspaces/67cad23470a1` を開く。0.3〜1.7 秒、左上（x=240・y=24、上の帯なし）に「Workspace が見つかりません」とリンク（`load-workspace-900ms-1440`）
- 原因: `main.tsx` が `ws ? <WorkspaceView/> : <NotFoundView/>` で、`workspaces` が空の配列（未取得）と「無い」を区別していない
- 何が悪いか: 開いた直後に「無い」と言われると、押した利用者は消えたと思って戻る。CEO の指摘「読み込み中に間違った文（使える Agent がありません 等）」そのもの
- 直し方: `!loaded ? <WorkspaceSkeleton/> : ws ? … : <NotFoundView/>`。骨組みは本物と同じ格子（上の帯 48px・木 240px・右 260px・下の Terminal）で、木は灰色の帯 5 本（高さ 26px・幅 40〜70%）。タスク画面（`/tasks/:id` の「読み込み中…」、1-10）も同じ作り

### 1-3【重】Stats を開くと、読み込みの間「実績がありません。タスクを完了または Discard すると、ここに成績が貯まります」が出る
- 再現: `/stats`。0.3〜1.7 秒この文だけ（`load-stats-900ms-1440`）。2.4 秒で数字・図・表に変わり、上の帯に期間と種類のチップが後から出る。推奨の表は「読み込み中…」の文が各行に入り、出そろうまでに表の行が動く（`layout-shift` 0.008、1024px は 0.046）
- 原因: `Stats` の `rows` の初期値が `[]` で、`StatsView` の `empty = rows.length === 0` が読み込み中も真
- 何が悪いか: 52 件の実績がある利用者に「実績がない」と言う。初回の人向けの案内が毎回一瞬出る
- 直し方: `rows` の初期値を `null` にし、`null` の間は骨組み（上の数字の枠 5 つ〔高さ 98px〕・図の枠・表の行 4 本）を出す。上の帯の期間・種類のチップは読み込み中も同じ幅で出し `disabled`（数字の所は空白）にして、帯の中身が後から増えないようにする

### 1-4【中】Workspaces の表が、読み込みの間すべて「タスクなし・変更 0」で出て、その後に並び替わる
- 再現: `/workspaces`。0.3〜1.7 秒、6 行がブランチ名（`demo/demo-02` 等）・「タスクなし」・変更数 0・Agent「—」で出る（`load-workspaces-900ms-1440`）。2 秒で題名・状態・数に変わり、`main` の行が先頭（y=81）から最後（y=274）へ移る。列の位置も変わる（変更数の文字 x=997→951、ブランチ x=1026→983）。開いた直後にも `BODY` が 16px→0px と動く（サーバーが埋め込む素の `<ul class="ws-list">` が一瞬出る）
- 原因: `window.__WORKSPACES__` で Workspace だけ先に入り、`tasks` が空のまま表を描く
- 直し方: タスクの読み込みが終わるまで表は骨組みの行（38px × 6）にする。表は `table-layout: fixed` と列幅の指定（名前 auto・状態 120・変更数 72・ブランチ 200・Agent 140・経過 72）で、中身で列が動かないようにする。サーバーの埋め込みの `<ul>` は `hidden` で出す

### 1-5【中】Workspace の画面の中: 読み込みの間「Terminal がありません。「＋」で追加してください」「変更 0 / 変更はありません」が出る
- 再現: Workspaces から Workspace の画面へ移る（Workspace の API を 1.5 秒遅らせる）。下の欄に「Terminal がありません…」、右の欄に「変更 0」「変更はありません。ファイルを編集するとここに表示されます」、木は空（`load-nav-ws-1000ms-1440`）。2 秒後に Terminal が出る
- 何が悪いか: 「＋で追加してください」と操作を促す文が、すぐ自動で出てくる Terminal の前に出る。押すと Terminal が2つになる
- 直し方: `terminals`・`changes`・木の状態を `null`（未取得）で始め、未取得の間は骨組み（Terminal はタブの形 1 つ、変更の欄は帯 3 本、木は帯 5 本）。空の文は「取得した結果が0件」のときだけ

### 1-6【中】左の欄・ホームの数が、読み込みの間すべて 0 と仮の名前で出る
- 再現: どの画面でも開いた直後 1.5 秒（`load-home-900ms-1440`）
  - 左の欄: リポジトリ名「repository」と印「R」→「demo-repo」「D」。Tasks 0→57、Workspaces 0→6。「Agent 0 / 4 実行中」→「3 / 4」。要対応・作業中の群は後から出る（左の欄の高さが 190px 増える）
  - ホーム: 上の帯のチップ「すべて 0・進行中 0・完了 0」、入力欄の右「Agent 0 / 4 実行中」
  - Settings › Agents の「実績」列が全部「0 件」（`tasks` 未取得。Claude Code は本当は 31 件。`load-set-agents-1700ms-1440`）
- 何が悪いか: 0 は「無い」という事実として読まれる。実行中の数が 0 から 3 に変わるのは、Agent が今動き出したように見える
- 直し方: 数を出す所は、未取得の間は数字を出さず同じ幅の骨組み（`.count` は 16×10px の灰色）。リポジトリ名は `RepoInfo` が来るまで 96×10px の骨組み（「repository」の仮の名前をやめる）。実績の列は未取得の間「—」

### 1-7【中】承認待ちの帯が後から出て、本文を 40px 押し下げる
- 再現: 承認待ちの状態で各画面を開く。帯（y=48・高さ 40）が本文の後から入り、入力欄・一覧・Stats・Settings の本文が 40px 下へ動く（`layout-shift` ホーム 0.021・Stats 0.035・Workspaces 0.022・Settings 0.022。`load-band-stats-pending-4000ms-1440`）。ホームでは読み始めた一覧の先頭の行が y=215→291 に動く
- 原因: `/api/config-trust` を最初の `refresh()` と別に取り、届いた時点で帯を差し込む
- 直し方: 初回は `configTrust` も `Promise.all` に入れて、本文と帯を同時に出す（`loaded` を両方そろってから真に）。2回目以降（設定ファイルが変わったとき）は今のままでよい

### 1-8【中】承認の帯の「内容を見て承認」を押してから約 1.5 秒、何も出ない
- 再現: 承認待ちで帯のボタンを押す。100・800・1300ms では幕もダイアログも無く、2.2 秒で出る（`load-approval-click-800ms-1440`）
- 原因: `ConfigTrustDialog` が `status` を取り直すまで `null` を返す
- 直し方: 押したらすぐ `Modal`（幕・枠・見出し「設定ファイルの変更を承認」）を出し、中身だけ骨組み（変更の行 3 本）。ボタンは取得中 `aria-busy`

### 1-9【中】Settings › Agents が、見出しの行だけの表 → 中身、の順で出て、下の注記とリンクが約 250px 跳ぶ
- 再現: `/settings/agents`。0.3〜1.5 秒は表の見出しの行だけで、その直下に「見つけ方: …」「＋ 自作の Agent を workbench.config.json に足す」（`load-set-agents-900ms-1440`）。行が入るとそれが下へ移る（`layout-shift` 0.02、1024px は 0.057）
- 直し方: `agents` が `null` の間は行の骨組み 5 本（高さ 52px）。`SettingsScreen` の `agents ?? []` をやめて `null` を渡す。左の区分の Agents の丸（要ログインの数）も未取得の間は出さない（今は後から出る）

### 1-10【中】タスク画面が「読み込み中…」の素の1行で始まる（上の帯も無い）
- 再現: `/tasks/demo-02` を開く。0.3〜1.7 秒、x=240・y=24 に 13px の「読み込み中…」だけ（`load-task-attention-900ms-1440`）。上の帯・情報欄・Diff・Terminal は 2.4 秒で一度に出る。その後 Diff の行が 90〜108px 下へ動く（`layout-shift` 完了 0.035・1024px は 0.060）。Diff の空白そのものは第3回 N36
- 直し方: 1-2 と同じく、本物と同じ格子の骨組み（上の帯 48px に題名の帯 240×12px、左の情報欄 320px に帯、右の Diff は行番号の列＋帯 5 本、下の Terminal の枠）。Diff の行が後から動くのは、Monaco の高さが決まる前に描くため。Diff の欄の高さを先に決めて（`flex: 1; min-height: 0` の箱の中で `automaticLayout`）から `DiffEditor` を出す

### 1-11【軽】⌘K を読み込み前に開くと、タスクの題名で探しても当たらず「「…」で開始」だけが出る
- 再現: 開いた直後に ⌘K →「保存ボタン」。0.15 秒では「「保存ボタン」で開始」の1行だけ。3 秒後に「設定画面の保存ボタンが反応しない」が下に増える（`load-cmdk-before-tasks-1440`）
- 何が悪いか: そのとき ↵ を押すと、既にあるタスクを開くつもりが新しいタスクを始める
- 直し方: タスク未取得の間は「タスク」の群に「読み込み中」の1行（骨組み）を出す。開始の行は、題名が一致するタスクが無いと分かった後だけ先頭にする

### 1-12【軽】Settings の値を仮の値で出してから正しい値に変える
- 一般: 同時実行上限は `useState('4')`、トークンの保存は `useState(true)` で始まり、取得後に置き換える（見本では同じ値なので目に見えないが、上限を 6 にした人は 4→6、保存を切った人は切り替えが入→切に動く）。タスク: 上限が「—」→ 値
- 直し方: `null` で始め、未取得の間は入力と切り替えを骨組み（入力 72×32px・切り替え 32×18px の灰色）にする

---

## 2. フォーカスの輪・枠（角丸の部品の四角い輪・二重・はみ出し・部品ごとのばらつき）

数え方: 全画面で Tab を最大 60 回押し、止まった要素の computed style（outline・outline-offset・box-shadow・border-radius）と、輪を切る祖先（overflow が visible でない）と、祖先の `:focus-within` の輪を記録した（`focus-*.png` は 2 倍で拡大）。クリックでも同じ部品を測った。

### 2-1【中】タスクの題名を直す入力が、ブラウザ既定の灰色の箱と四角い輪で出る（⌘K で直したものと同じ見え方）
- 再現: タスク画面で題名を押す（F2 と同じ入力）。`input.here.title-input`: 地 `#3b3b3b`・枠 2px inset `#858585`・角丸 0、その外に 2px `#8ab0ff` の四角い輪（`focus-task-title-edit`）
- 原因: CSS は `.title-edit input:focus-visible { outline: none }` で消すつもりだが、入力は `.title-edit` の中でなく `.title-input` なので当たらない。`.title-input` には `min-width` と字の太さしか無い
- 直し方: `.title-input { height: 28px; padding: 0 6px; margin-left: -7px; border: 1px solid var(--accent); border-radius: var(--radius-sm); background: var(--bg-elevated); box-shadow: 0 0 0 3px var(--accent-subtle); outline: none; }`（`.input:focus` と同じ形）。外す規則の選択子を `.title-input:focus-visible` に直す

### 2-2【中】Workspace の ⌘P（ファイル名で開く）の入力が、ブラウザ既定の箱＋四角い輪で、角丸 8px の箱の中に入る
- 再現: Workspace の画面で ⌘P。入力は地 `#3b3b3b`・枠 2px inset・角丸 0・2px の四角い輪（`focus-ws-file-palette`）。⌘K で 12/15 に直した形が、もう1つの検索の箱に残っている
- 直し方: ⌘K と同じ部品にする（`.command-palette` の `input`: 高さ 48px・枠なし・下に 1px `--border-subtle`・地は透明・`outline: none`、箱は `overflow: hidden`）。できれば `FilePalette` を `CommandPalette` と同じ `Modal` の作りに寄せる（3-2・3-3 も同時に直る）

### 2-3【中】「Workspace を作成」のダイアログの入力が全部ブラウザ既定で、Base branch は輪が二重・箱の中に箱
- 再現: Workspaces → New workspace（`focus-create-ws-dialog-open`）
  - ブランチ名: 高さ 27px・地 `#3b3b3b`・2px inset の枠・角丸 0・四角い 2px の輪（開いた瞬間にフォーカス）
  - Setup command の `textarea`: 同じ既定の見た目・四角い輪（クリックでも出る。`focus-create-ws-click-textarea`）
  - Base branch: 外の `.select` が `:focus-within` で 1px `--accent`＋3px `--accent-subtle`、中の `.select-trigger` が 2px `#8ab0ff`（offset 2px）。輪が2本重なり、外の枠と中の枠の間に 8px の段がある（`focus-create-ws-tab1-select`）
  - 「作成」のボタンは幅いっぱいの青（他のダイアログは右下に寄せた `.dialog-foot`）
- 直し方: 入力は `.input`、複数行は `.textarea`、選択は `.select` の1枚の箱（中の `.select-trigger` は枠なし・`outline: none`）。ダイアログは `Modal` の `footer` を使う形（`.dialog`・右下に「キャンセル」「作成する」）

### 2-4【中】選択の箱を開くと、青い印が3つ同時に出る
- 再現: ホームの入力欄で Agent の印を押し、↓ を2回（`focus-home-agent-menu-arrow`）
  1. 入力欄の外枠: `:focus-within` の 1px `--accent`＋3px `--accent-subtle`
  2. 押した印（`.opt`）: 2px `#8ab0ff`、offset 2px（キーを押すと `:focus-visible` になる）
  3. 箱の中の今の行（`.combo.active`）: 1px `--accent-text` の outline、offset -1px
  - さらに選んでいる行（sonnet）は地 `--bg-active` とチェック
- 何が悪いか: どれが「今キーが効く所」か分からない。第3回 16 で直した「二重の輪」と同じ種類
- 直し方: 箱が開いている間は `.composer:has(.popover) { box-shadow: none; border-color: var(--border-strong) }`、`.opt[aria-expanded="true"] { outline: none; background: var(--bg-active) }`。箱の中の今の行は地 `--bg-hover`＋左に 2px `--accent` の線（`.select-list li[aria-selected]` と同じ）にして outline をやめる

### 2-5【中】Workspace の木: 行の輪が四角で右が切れる、「新規ファイル」の輪は上・左・右が切れる
- 再現: Workspace の画面で Tab。`button.tree-item` の輪は角丸 0・offset 2px で、`.tree`（`overflow: auto`）に右側が切られる（`focus-ws-tree-item`）。`button.tree-new` は `.file-tree`（`overflow: auto`）に上・左・右を切られ、下の線しか見えない（`focus-ws-tree-new`）。クリックした行は地 `#32343a`（旧変数 `--bg-select`）で、ホームの選んだ行（`--bg-active`）と違う
- 原因: CSS の `.tree-row:focus-visible { outline-offset: -2px }`（角丸 6px）は設計の class 名で、画面の部品は旧い `.tree-item`（`border-radius: 0`）のまま
- 直し方: 部品を `.tree-row` に移すか、`.tree-item, .tree-new { outline-offset: -2px; border-radius: var(--radius-md); }`。選んだ行は `--bg-active`

### 2-6【中】タスク画面の Diff / File の切り替え: 輪の3辺が切れて、縦の線1本だけ見える
- 再現: タスク画面で Tab で「Diff」へ（`focus-task-seg-diff`）。輪は `.diff-tabs .seg { overflow: hidden }` に左・上・下を切られ、右の縦線だけ見える。File では右・上・下が切れる
- 直し方: `.diff-tabs .seg button:focus-visible { outline-offset: -2px; border-radius: 3px; }`（切り替えの中に収める）

### 2-7【軽】Monaco（Diff・File・Workspace の編集）だけフォーカスの色が VS Code の既定
- 測った値: `.native-edit-context` に 1px solid `#007fd4`（offset -1px・角丸 0）。ほかの部品は 2px `#8ab0ff`（`--focus-ring`）
- 直し方: `defineLineupTheme()` の `colors` に `'focusBorder': '#00000000'` を足して Monaco の輪を消し、編集中の欄は欄の見出しの下線（`.editor-pane.focused > .editor-tabs` の 2px）だけで示す。下線の色は旧 `--focus` `#7cb7ff` でなく `--focus-ring`

### 2-8【軽】入力欄のフォーカスの見え方が5種類ある
| 入力 | 見え方 |
|---|---|
| `.input`（Settings の上限・モデル名） | 枠 `--accent`＋3px `--accent-subtle`（設計どおり） |
| `.filter-input`（ホームの題名で絞り込む） | 枠 `--accent` だけ（3px が無い。`focus-home-filter-input`） |
| 入力欄（`.composer`） | 外枠の `:focus-within`（`.input` と同じ形） |
| 題名・⌘P・Workspace を作成 | 既定の箱＋四角い 2px の輪（2-1〜2-3） |
| ⌘K・浮く入力欄の中 | 印なし（箱そのものが前に出ているのでよい） |
- 直し方: 1行の入力は全部 `.input` の形にそろえる（`.filter-input:focus { box-shadow: 0 0 0 3px var(--accent-subtle) }` を足す）。2-1〜2-3 を直せば残りは表の1・3・5 行目の3種類で、使い分けを design-spec の 4 章に1行ずつ書く

### 2-9【軽】文字のリンクの輪が四角（角丸 0）
- 対象: パンくずの「Tasks」「Settings」、Workspaces の表の題名とブランチ、Workspace の画面の戻るリンク（`a.task-back`）、情報欄の「Workspace を開く」、Settings › Agents の「公式の導入手順」。どれも角丸 0 の 2px の輪が文字にぴったり付く。ボタン・ナビは角丸 6px
- 直し方: `a:focus-visible { border-radius: var(--radius-sm); }`

### 2-10【軽】Settings › Agents で Tab で下へ進むと、画面の下端のボタンの輪の下辺が切れる
- 測った値: Ollama の「コピー」「Terminal で実行」で、輪の下辺が `.page-body` の下端の外（`clip … sides B`）
- 直し方: `.page-body { scroll-padding-block: 16px }`（フォーカスで送るときに 16px の余白を残す）

---

## 3. 幕・影・重なり方

測ったもの（1440×900。`float-*.png`）

| 部品 | 幕 | 面の地 | 枠 | 角丸 | 影 | z-index | 上端 |
|---|---|---|---|---|---|---|---|
| 浮く入力欄（C） | `.32` | `#1a1b1f` | `#2a2c31` | 12 | `0 8 24 .45` | 60 | 96 |
| ⌘K | `.32` | `#1a1b1f` | `#3b3e45` | 8（N39） | `0 8 24 .45` | 50 | 96 |
| 確認（Merge・Discard）・承認 | `.6` | `#1a1b1f` | `#2a2c31` | 12 | `0 8 24 .45` | 50 | 中央 |
| 選択の箱（`.popover`）・`.menu` | なし | `#1a1b1f` | `#2a2c31` | 8 | `0 8 24 .45` | 5・6 | — |
| `Select` の箱（`.select-list`） | なし | `#1a1b1f` | `#3b3e45` | 6 | `0 8 24 .45` | 30 | — |
| トースト | なし | `#1a1b1f` | `#2a2c31`（失敗は旧 `#e06c75`） | 8 | `0 8 24 .45` | 1000 | 右下 |
| **タスク画面の「…」（`.menu-pop`）** | なし | **`#2b2d30`** | **`#393b40`** | **4** | **なし** | 20 | — |
| **Workspace の「…」（`.ws-menu`）・木の右クリック（`.tree-menu`）** | なし | **`#2b2d30`** | **`#393b40`** | **6** | **`0 4 16 .5`** | 10・20 | — |
| **Workspace の ⌘P（`.palette`）** | **なし** | **`#2b2d30`** | **`#393b40`** | 8 | **`0 8 32 .6`** | 40 | **24** |
| **Workspace を作成・ショートカット一覧（`.modal`）** | `.6` | **`#2b2d30`** | **`#393b40`** | **8** | **なし** | 50 | 中央 |

### 3-1【重】1024×700 で、浮く入力欄の Agent の選択の箱が画面の下に 107px はみ出し、「設定が要る」の群に届かない
- 再現: 1024×700 で C → Agent の印を押す。箱は y=309〜807（高さ 498px）で画面（700px）を越え、`overflow: hidden`・`max-height` なし。幕が `position: fixed` なので下へ送れない。Codex CLI の最後の行の途中で切れ、Aider・Ollama（設定が要る）が見えない（`float-qc-agent-menu-1024`）。1440×900 では入る
- 直し方: `.popover { max-height: min(420px, calc(100vh - var(--pop-top) - 16px)); overflow-y: auto; }`（開くときに `--pop-top` を入れる）。下に 240px 取れないときは上へ開く

### 3-2【中】浮く部品の面が新旧2系統ある（地・枠・角丸・影が違う）
- 上の表の太字の5つは旧い変数（`--bg-raised` `#2b2d30`・`--line` `#393b40`）のまま。タスク画面の「…」は影なし・角丸 4px で、地が周りより明るい平らな板に見える（`float-task-menu-1440`）。ショートカット一覧と Workspace を作成も影なし・角丸 8px で、確認ダイアログ（12px・影あり）と別物に見える（`float-ws-shortcut-help-1440`・`float-create-ws-1440`）
- 直し方: メニュー（`.menu-pop`・`.ws-menu`・`.tree-menu`）は `.menu` の規則にまとめる（地 `--bg-elevated`・枠 `--border`・角丸 `--radius-lg`・影 `--shadow-popover`・内側 4px）。ダイアログ（`.modal`）は `.dialog`（角丸 `--radius-xl`・影 `--shadow-popover`）に。⌘P は 2-2 のとおり ⌘K と同じ部品に

### 3-3【中】幕の濃さの決まりが画面ごとにずれている
- 今: 確認・承認 `.6`（正しい）。浮く入力欄・⌘K `.32`（12/15 に直した）。**ショートカット一覧（見るだけ）`.6`**、**Workspace を作成（入力）`.6`**、**⌘P（検索）幕なし**
- 直し方（決まり）: 取り消せない操作の確認・承認だけ `--overlay`（.6）。入力・検索・見るだけ（浮く入力欄・⌘K・⌘P・Workspace を作成・ショートカット一覧）は `--overlay-soft`（.32）。メニュー・選択の箱・トーストは幕なし。`.modal-backdrop` に種類の class（`.soft`）を足して `:has()` の個別指定をやめる。design-spec の 7 章に表で書く

### 3-4【中】トーストが、タスク画面の追加の指示の「送信」ボタンに重なる
- 再現: タスク画面でパスのコピーなど通知の出る操作をする。トースト（右 16・下 16、360×69px、z 1000）が下の入力欄の右端（⌘↵・送信・↑、y=851〜891）を覆う（`float-toast-1440`）。失敗のトーストは自動で消えないので、閉じるまで送信できない
- 直し方: 下に入力欄がある画面では `.toast-stack { bottom: calc(var(--space-4) + 56px) }`（入力欄の高さ 40＋余白 16）。または全画面で上の帯の下・右上（`top: 56px; right: 16px`）に出す

### 3-5【軽】重なりの順（z-index）が数字の取り決めなしに散らばっている
- 今: `.popover` 5・`.pane-handle` 5（同じ）・`.menu` 6・`.ws-bar` 10・`.menu-pop` 20・`.tree-menu` 20・`.select-list` 30・`.palette` 40・`.modal-backdrop` 50・`.overlay-layer` 60・`.toast-stack` 1000・`.config-trust-backdrop` 1000。選択の箱と分割の取っ手が同じ 5 で、取っ手の近くでは箱の上に取っ手が出得る
- 直し方: `--z-popover: 20; --z-overlay: 50; --z-toast: 100` の3段の変数にまとめる（浮く入力欄と ⌘K とダイアログは同じ段。後から開いたものが上）

### 3-6【軽】失敗のトーストの枠が旧い色
- `.toast.error { border-color: var(--state-failed) }`（`#e06c75`）。設計は `--danger`（`#cf3a3f`）か `rgb(229 72 77 / .4)`（`.banner` と同じ）。成功も旧 `--state-success`

（⌘K の角丸 8px は第3回 N39。ここには重ねない）

---

## 4. 一覧・木の階層と左端の基準線

ホームの一覧（12/15 の直し）は 1024・1440 とも、群の見出しの状態の印 x=264 → 行の状態の印 x=286（矢印 14＋間 8）、列見出しの題名 x=322＝行の題名 x=322 で、正しくそろっている。同じ物差しで他を測った（`indent-*.png`）。

### 4-1【中】Workspace の木: 1段の字下げが 12px で、子の印が親の名前より左。開閉の矢印も無い
- 測った値（1440・`indent-ws-tree-open-1440`）: `src` の印 x=253・名前 x=271、子の `settings.ts` の印 x=265（親の名前より 6px 左）。字下げは `.tree { padding-left: 12px }` の入れ子だけ。フォルダとファイルは印の形だけで区別し、開閉の矢印が無い。開いたフォルダの行は地 `#32343a` で選んだ行と同じ色。「新規ファイル」は幅いっぱい（x=240〜479）・文字は中央（x=333）で、行の箱（x=244）と左がずれる
- 何が悪いか: ホームで直したのと同じく、どこからが子かが読み取りにくい。深くなると 12px の段では見分けがつかない（VS Code・Cursor は 1段 8〜16px＋矢印の列）
- 直し方: 設計の `.tree-row`（`padding-left: calc(var(--space-2) + var(--depth) * 12px)`）に移し、1段を 16px にして、フォルダに 16px の矢印（`ChevronRight`／`ChevronDown`）、ファイルは同じ幅の空き。子の印が親の名前の真下（親の印＋16px＋間 6px）に来る。「新規ファイル」は欄の見出しの右の印だけのボタン（28×28）にして、木の左端を 1 本にする

### 4-2【中】左の欄の「要対応」「作業中」の群: 見出しと行の印が同じ左端（ホームで直したのと同じ形）
- 測った値: 群の見出し「要対応」の文字 x=16、その中の行の状態の印 x=16、上のナビ（Tasks）の印も x=16（`indent-sidebar-1440`）。見出しと行の間に階層の差が無い
- 直し方: 行（`.side-task`）を見出しより 8px 字下げする（`padding-left: calc(var(--space-2) + 8px)`、印 x=24・題名 x=46）。題名の幅は 8px 減るが、240px の欄で 162px 残る。ホームと同じく見出しに開閉の矢印を付けるなら、行の印を矢印の右（x=38）に

### 4-3【中】Settings の左の区分の文字が、上の帯のパンくずより 8px 左
- 測った値: パンくず「Settings」x=264（Home・Stats・Workspaces の画面名と同じ線）、左の区分「一般」「Agents」… の文字 x=256（箱 x=248）。全 Settings の画面で同じ（`indent-settings-general-1440`）
- 直し方: `.subnav` の左の余白を 16px にして（今は 8px）、区分の文字を x=264 にそろえる。選んだ区分の地は x=256 から（文字の 8px 外）

### 4-4【中】⌘K の結果: 操作の名前とタスクの題名の左端が 24px ずれ、群の見出しも無い
- 測った値: 操作の行は印 x=457・名前 x=481、タスクの行は印が無く題名 x=457（`indent-cmdk-1440`）。結果の中に2本の基準線があり、「操作」と「タスク」の境目が見出しでなく字下げの違いに見える。タスクの状態は右端の文字（要対応・入力待ち…）
- 直し方: タスクの行にも `TaskStatusIcon`（16px）を同じ列に置いて、名前をすべて x=481 にそろえる。「操作」「タスク」の見出し（11px・`--text-tertiary`・x=457、高さ 28px）を群の頭に入れる（第3回 15 の直しと同時に）

### 4-5【中】Agent の選択の箱: 群の見出しと行の名前が同じ左端で、Agent 名を行ごとに繰り返す
- 測った値: 見出し「Agent · モデル」「設定が要る」の文字 x=318、各行の Agent 名 x=318（選んだ行のチェックの印 x=290）。Claude Code・Gemini CLI・Codex CLI がそれぞれ4〜3行続き、Agent→モデルの親子が並びでしか分からない（`indent-agent-box-1440`）
- 直し方: Agent ごとに見出しの行（Agent 名・12px/600・x=290、高さ 28px、押せない）を置き、その下のモデルの行は x=318 からモデル名だけ（「· sonnet」の「·」もやめる）。件数・合格率・費用の列はそのまま。「CLI の既定」は各 Agent の最後の1行（第3回 N19 の並びの直しと同時に）

### 4-6【軽】左の欄の Settings だけ、ほかのナビより 4px 右
- 測った値: Tasks・Stats・Workspaces は箱 x=8・印 x=16・文字 x=40、Settings は箱 x=12・印 x=20・文字 x=44（`.side-foot` の左右の余白 12px、`.side-body` は 8px）
- 直し方: `.side-foot { padding-inline: var(--space-2) }`（8px）にそろえる。下の「Agent 3 / 4 実行中」（x=12）も同じく x=16 の文字の線へ

### 4-7【軽】タスク画面の情報欄: Diff のファイルの一覧だけ左端が 8px 外へ出て、札が節の線から 5px ずれる
- 測った値（1440）: 節の見出し（指示・検証・Diff）と表の項目名 x=260。Diff の一覧の行の箱 x=252（8px 外へ出る）、札「M」x=265。数字の区画の中の文字 x=273（`indent-task-info-1440`。1024 も同じ差）
- 直し方: `.files li { margin: 0 calc(-1 * var(--space-2)); padding: 0 var(--space-2); }` のまま地だけ外へ出し、札を x=260 に（今は箱の内側の余白 13px → 8px）。数字の区画は枠の中なので 273 のままでよい

### 4-8【軽】Stats の左端が3本（節の見出し 264・数字の枠の中 281・表の1列目 277）
- 直し方: 数字の枠（`.metric`）の左の余白を 12px にして表のセル（12px）とそろえ、中の文字を x=277 に。節の見出しは枠の外なので 264 のままでよい

（Workspaces の列見出し x=252 と画面名 x=264 のずれは第3回 N10、Settings › Agents のモデルの入力が表の左端に貼り付くのは N32。ここには重ねない）

---

## 見つからなかった所（調べた範囲と結果）

- 確認ダイアログ（Merge・Discard）と承認のダイアログ: 幕 .6・角丸 12px・影・初めのフォーカスがそろっている。Tab の輪も角丸どおり
- 浮く入力欄と ⌘K: 幕 .32・上端 96px・輪なし（12/15 の直しが効いている）。浮く入力欄は開いた 80ms で入力欄が出て、高さ 210px は読み込みの前後で変わらない
- ホームの一覧: 1024・1440 とも字下げと列がそろう（上の数字）。J/K の選択は地と左の線だけで、輪と二重にならない
- Settings の `.input`（上限・モデル名）と切り替え: クリック・Tab とも設計どおり
- 横スクロール・文字の重なり: 今回の撮影の範囲では新しいものは無い

## 範囲外で気づいたこと（今回の4種類ではない）

- ⌘K で操作の名前（例「承認」「Settings」）を打って ↵ を押すと、先頭の「「承認」で開始」が選ばれ、操作でなく新しいタスクの入力欄が開く（開始の行が常に先頭のため）。一致する操作があるときは操作を先頭に
- 旧い CSS の `body { background: var(--bg) }`（`#1e1f22`）が新しい `--bg-app`（`#0e0f11`）を上書きしている（`styles.css` 後半の旧い `:root` と `body` の規則）。3-2・2-5 の旧変数と一緒に旧い規則を消すとよい
