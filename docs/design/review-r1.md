# Lineup 画面レビュー 第1回（デザイン部・2026-12-14）

- 対象: `~/workspace/ai-workbench` の main（`f00c420`）。作業用に複製して `npm ci` し、127.0.0.1 で3つ立てて見た
  - 見本データ: `WORKBENCH_DEV_NO_TOKEN=1 LINEUP_DEMO=1 PORT=4471 npm run dev`
  - 見本データなし（タスク0・Agent あり）: 空のリポジトリ＋空の設定フォルダ、PORT=4472。途中で `workbench.config.json` を置いて承認待ちを作った
  - 初回（使える Agent が0）: PATH から Agent の CLI を外して PORT=4473
  - 多数・長い題名・引用符・長いモデル名: 見本の一時フォルダの tasks.json に 36 件足して撮り、撮影後に戻した
- 撮影: Playwright＋Chrome。1440×900・1280×800・1920×1080・1024×768。画像は `shots-review-r1/`（拡大は deviceScaleFactor 2 の `zoom-*.png`）
- 比べた相手: Linear・Raycast・Cursor・Vercel ダッシュボード・GitHub の新しい UI（2026-12 時点の水準）。設計 v2（`design-spec.md`・`mockups/`）
- 撮影の前提: 開発サーバーの HMR 用ポート 24678 がほかのプロセスに使われていて、Vite の WebSocket が失敗し「操作に失敗しました」のトーストが出た（`home-1440` を最初に撮ったとき）。環境の都合なので撮影では握りつぶしたが、指摘 25 の設計の問題は残る
- 見本データの限界: 見本のタスクには生きた Agent も Workspace の変更も無いため、Diff・Terminal の中身・「Terminal で答える」・「Agent に直させる」は実際の動きを確かめられなかった。そこは「見本の作り」として別に書いた（指摘 13）

## 総評: 50 点 / 100

| 観点 | 配点 | 点 | 理由（要点） |
|---|---|---|---|
| 視覚の一貫性 | 15 | 7 | Tasks・タスク画面・Stats・Agents は v2 の色・文字・線でそろった。しかし Workspaces・Workspace 画面・Settings のダイアログ・承認ダイアログは旧デザインのままで、同じアプリに2つの見た目がある。全画面で本文に 16px の余白が残り、上の帯が左の欄と 16px ずれる |
| 情報の優先順位 | 15 | 9 | ホームの状態ごとのグループ・左の欄の要対応は良い。一覧の理由が長文のまま切れ、競合・停止の理由が出ない。タスク画面は Diff が空で、数字の4区画が主役になっている |
| 操作の分かりやすさと手数 | 15 | 6 | 設計の中心「どの画面でも C → 書く → ⌘↵（画面を移らない）」が無い（C はホームへ移るだけ）。「指示を複製して書き直す」はクリップボードにコピーするだけ。「…」は押しても何も起きない。Settings の区分4つがホームへのリンク |
| 状態の見え方 | 15 | 6 | 読み込み中に入力欄が 0.85 秒消えて一覧が 135px 跳ね、Agent 名が ID（claude）から表示名に変わる。作業中でも Merge が押せる。完了・競合で「2 files」と書きながら Diff が「変更ファイルなし」 |
| フィードバック | 10 | 5 | 上限のとき ⌘↵ を押しても何も起きない。トーストは整っている。確認ダイアログは良い |
| キーボード・フォーカス・a11y | 15 | 7 | J/K/↵・⌘K は動く。入力欄で Esc が効かず一覧へ戻れない。選択の箱が ↑↓ で動かず外を押しても閉じない。入力欄のフォーカスの輪が角丸の枠からはみ出す。`?`・`/`・`G T` が無いのに下の帯で案内している |
| 文言・仕上げ・幅 | 15 | 10 | 文言の芯（状態7つ・用語）は v2 どおり。ただ「止まった」「やめる」「エージェント」「端末」が残る。長いモデル名が隣の列に重なる。1024px で題名が3文字になる |

比べた相手との距離: Linear・Raycast を 95、Vercel 92、GitHub 88、Cursor 85 とすると、Lineup の Tasks・タスク画面の「静止画」は 70 点台まで来た。点を下げているのは見た目の細部より、**設計の約束（浮かせた入力・Merge の条件・承認の帯・Settings のページ）が実装されていない所と、旧デザインの画面が混ざっている所**。プロの道具として最初に信用を失うのは、押しても動かないボタン（「…」・Settings の区分）と、数字と中身が食い違う画面（「2 files」と「変更ファイルなし」）。

## 指摘の一覧（重い順）

重さ: **S1** 使えない・誤解させる／**S2** プロの水準を明らかに下回る／**S3** 目に付く仕上げの粗さ／**S4** 細部。各指摘の末尾に「実装のずれ」か「設計の弱さ」かを書いた。

### S1

**1. C で入力が浮かない（どの画面でもホームへ移る）** — 実装のずれ
- 画面: タスク画面・Stats・Workspaces で C／左の欄の New task。`c-on-task-goes-home-1440.png`（完了タスクの画面で C を押した直後。ホームへ移り、しかも読み込み中で入力欄が無い）
- 問題: `main.tsx` の `create` が `nav('/tasks/new')` → ホームへ移すだけ。`QuickCompose`（`.overlay-layer > .quick-compose`）は CSS だけあって部品が無い
- なぜ: v2 の変更履歴 1・2 の中心（「画面を移らず始める」・手数3）。Linear の C、Raycast、Cursor の ⌘I は、どれも今の画面の上に浮かせて開き、閉じたら元の場所に戻る。移ると、見ていた Diff・Terminal の位置を失う
- 直し方: `QuickCompose` を作る。`.overlay-layer`（`position: fixed; inset: 0; background: var(--overlay)`）の中に `.quick-compose`（幅 680px、1366px 未満 640px、上 96px、`--radius-xl` 12px、`--shadow-popover`）。中身は同じ `Composer`（下書きは共通の localStorage）。見出しの帯 40px「New task · {リポジトリ名}」＋右に `Esc`、下の帯 36px「開始するとすぐに Agent が動きます（いま n / 上限 実行中）」／「⌘⇧↵ 開始して開く」。`role="dialog" aria-modal="true" aria-label="New task"`、Tab を閉じ込め、閉じたら元のフォーカスへ戻す。`create` はホームなら上の入力欄にフォーカス、それ以外は `setQuickOpen(true)`

**2. 作業中・検証未実行でも Merge が押せる** — 実装のずれ
- 画面: タスク画面（作業中）。`task-working-1440.png`・`task-merge-click-1440.png`（作業中のタスクで Merge を押すと「変更なしで完了にしますか？」が出る）
- 問題: 設計 9.3 は作業中は Merge 無効（title「Agent が作業中です。終わると押せます」）、要対応・入力待ち・停止は検証が合格のときだけ押せる。実装は常に primary で押せる
- なぜ: Agent が書いている途中の Workspace を main に入れられる。取り消しにくい操作の条件を見た目で示すのは GitHub の「Merge pull request」（必須チェックが通るまで灰色＋理由）の基本
- 直し方: `TaskView` の Merge に `disabled={state === 'working' || verify !== 'passed'}`、`title` に理由（作業中／「Merge するには検証の合格が要ります」）。無効の見た目は 指摘 21 の disabled の決まりで。検証の区画の下に「Merge するには検証の合格が要ります」（12px `--text-tertiary`）

**3. 長いモデル名が隣の列（Diff）に重なる** — 実装のずれ＋設計の弱さ
- 画面: ホーム。`stress-home-1440.png`・`stress-home-1024.png`（`Aider · openrouter/anthropic/claude-3.7-sonnet:thinking` が「変更なし」に重なる）。タスク画面の情報欄でも `stress-task-longtitle-1440.png`（`Aider · openrouter/anthropic/clau` で枠に切られ、省略記号も無い）
- 問題: `.row .cell.agent` に `overflow: hidden` と省略が無い。設計 7.8 は「200px で切れない」と書いたが、Ollama・Aider・OpenRouter のモデル名は 40 文字を超える
- なぜ: 文字の重なりは一覧の読み取りを壊す。Linear・GitHub は列の中で必ず省略し、全文を title／ツールチップに出す
- 直し方: `.row .cell.agent { display: flex; min-width: 0; overflow: hidden; white-space: nowrap; }`、`.cell.agent b { flex: none; }`、`.cell.agent span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }`、セルに `title="{Agent} · {モデル}"`。情報欄の `.dl dd` にも `min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap` と title。Stats の表の名前の列も同じ（`stress-stats-1440.png`）

**4. 読み込み中に入力欄が消え、一覧が跳ね、Agent 名が ID で出る** — 実装のずれ
- 画面: ホーム。`home-load-400ms.png`（入力欄が無く、Agent 列が `claude · sonnet`）→ `home-load-1000ms.png`。1024px で 1.8 秒たっても同じ状態だった `home-1024.png`
- 問題: 入力欄は `/api/agents/status`（読み込みから約 0.86 秒。Agent の CLI を起動して確かめるため）が返るまで描かれない。その間 `.home-compose` が 32px の空の帯になり、返ると一覧が 135px 下へ跳ねる。表示名も同じ API を待つので、最初は ID
- なぜ: 一番よく使う入力欄が最初の 1 秒に無い。レイアウトの跳ね（CLS）はプロの道具で最も安く見える。Linear・Raycast は入力欄を最初の描画から置き、選択肢だけ後から埋める
- 直し方: ① 入力欄は最初から描く。Agent · モデルの `.opt` は検出が終わるまで `<span class="skeleton" style="width:140px;height:12px">` にし、開始ボタンは `disabled`（title「Agent を確かめています」）。② 表示名は `/api/agent-kinds`（約 0.17 秒で返る）の `label` から作り、`agents/status` を待たない。③ 検出の結果をサーバーで覚え（設計 9.5「画面を開くたびに CLI を起動しない」）、再検出のときだけ CLI を起動する

**5. 「…」（その他）を押しても何も起きない** — 実装のずれ＋設計の弱さ
- 画面: タスク画面の上の帯の右端。`task-more-menu-1440.png`
- 問題: `TaskView.tsx` 124 行の `<button aria-label="その他">` に `onClick` が無い
- なぜ: 押して何も起きない操作は、ほかのボタンまで疑わせる。完了・Discard 済みでは上の帯にこのボタンしか無い
- 直し方: メニュー（`.popover`、幅 220px、行 32px）を付ける。中身は 設計の改訂案 R7 のとおり: 題名を直す（`F2`）・指示を複製して書き直す・Workspace を開く・ブランチ名をコピー・Agent を停止（作業中のみ）・区切り線・Discard（danger）。作るまでは出さない

**6. 「指示を複製して書き直す」がクリップボードへのコピーで終わる** — 実装のずれ
- 画面: Discard 済みのタスク画面の帯。`task-discarded-duplicate-1440.png`（ホームへ移り、入力欄は空、トースト「指示をコピーしました」）
- 問題: 設計 8.1 は「浮かせた入力に同じ指示と同じ種類を入れて開く（2手: 押す・⌘↵）」。実装は貼り付けが要り、種類も引き継がない
- 直し方: 指摘 1 の `QuickCompose` を `{ prompt, kind }` を入れて開く。Agent · モデルは推奨から選び直す。トーストは出さない

**7. Settings の区分（一般・タスク・設定ファイル・キー）がホームへのリンク。左の欄の Settings は旧ダイアログ** — 実装のずれ＋設計の弱さ
- 画面: `agents-1440.png` の左の区分、`settings-dialog-1440.png`
- 問題: `AgentsView.tsx` 49〜53 行の4つが `href="/"`。左の欄の Settings は `SettingsDialog`（旧デザイン: 素のチェックボックス・素の数値入力・背景の色が違う・文言「止まった」）。Settings › Agents へは左の欄から行けない（入力欄の「設定 →」と初回の画面からだけ）
- なぜ: 設計 2.1 は Settings をページ（`/settings/:section`）と決めた。2つの設定の入口が別の見た目で、片方は偽のリンク
- 直し方: 左の欄の Settings を `<a href="/settings/agents">`（一般ができるまでは Agents を最初の区分に）。作っていない区分は subnav から外す。`SettingsDialog` の2項目（トークンを保存・同時実行の上限）は「一般」の区分のページに移し、`.input`（32px）と自前のチェックボックス（16px、角丸 4px、`--accent`）で作る。設計側の不足は R6

### S2

**8. 本文の全画面に 16px の余白が残り、上の帯が左の欄と揃わない** — 実装のずれ
- 画面: 全画面。`task-attention-1440.png`（タイトルの帯の文字の中心が y=40、左の欄のリポジトリ名は y=24。右と下に 16px の空き）。見本 `mockups/task-attention-1440.png` と並べると分かる
- 問題: `styles.css` 622 行の旧い `main { padding: var(--space-4); overflow: auto; }` が `<main class="main">` に効いている（`.main` は padding を持たない設計）
- なぜ: 窓の上端の帯（信号ボタン・リポジトリ名）と本文の帯の高さがずれると、Electron の窓として素人っぽく見える。Linear・Cursor は左の欄と本文の上の帯を同じ 48px の線で揃える
- 直し方: 622 行を `main:not(.main)` に絞るか削除し、`.main { padding: 0; overflow: hidden; }`。639 行の `main:has(.workspace-view)` の例外も不要になる

**9. Workspaces と Workspace 画面が旧デザインのまま** — 実装のずれ＋設計の弱さ
- 画面: `workspaces-1440.png`・`empty-workspaces-1440.png`・`workspace-file-1440.png`・`workspace-diff-1440.png`・`zoom-workspace-buttons.png`
- 問題: Workspaces は上の帯（48px）が無く、先頭に「動作中のエージェントはありません。次の行動を選んでください」と素の箇条書き、「ホームへ戻る」ボタン、カードの格子（設計 12 章で禁止）。カードの状態は丸の色が別の対応表（作業中が緑、Discard 済みが赤、競合が「止まった」）。時間が「18分0秒」、Agent が ID。空のときは素の `<ul>` で「タスクの無い Workspace ・main」。Workspace 画面は面の色が v2 の変数と違う明るい灰、ボタンのアイコンが文字の上にずれて間が無い（「分割」「Merge」「エージェントを起動」）、Commit ボタンが右端で切れる、Git の欄に `??`（git の生の記号）、Diff の追加行が Monaco 既定のオリーブ色（`--diff-add-bg` でない）、`?file=src/login.ts` で来ても木で `src` が開かず選ばれない（設計 9.8）
- なぜ: 状態の色と言葉が画面ごとに違うと、7状態の統一（v2 の変更 7）が崩れる。Workspace 画面は「たまに Diff を読んで少し直す」ための画面で、使う頻度は低くても品質の差が一番目立つ
- 直し方: Workspaces は Tasks と同じ `.page-head`（「Workspaces」＋件数）＋表（行 40px: 状態の印 `TaskStatusIcon`｜タスクの題名｜ブランチ（等幅）｜変更（`2 · +48 −12`）｜Agent · モデル（表示名）｜最終更新（`RelativeTime`）｜右に「開く」）。空は 7.11 の形（左揃え、見出し＋本文1文）。Workspace 画面は R5 の設計を先に足してから。それまでの最小の直し: `.workspace-view` の面を `--bg-canvas`／`--bg-elevated` に、ボタンを `Button` 部品（inline-flex・gap 6px）に、Monaco の差分の色を `diffEditor.insertedLineBackground: #3fb27f21`（= `--diff-add-bg`）・`removedLineBackground: #e5484d21` に、`??` を「新規」、`M` を「変更」の札に

**10. 承認待ちの帯がホームにしか出ず、承認ダイアログが設計と違う** — 実装のずれ
- 画面: `approval-home-1440.png`（帯あり）、`approval-stats-1440.png`（帯なし）、`approval-dialog-1440.png`（見本 `mockups/approve-1440.png`）
- 問題: 帯は設計 2.3・9.7 で全画面（タスク画面は除く）。ダイアログは `agents` `verifyCommands` という設定の鍵の名前を見出しにし、素の箇条書きと JSON の生の配列 `["npm test","npm run lint"]`。Setup command が「agents」の見出しの下に入る。「ファイル全体を見る」が無い。左の欄の `.side-alert` が下の欄でなくナビの下に出る
- なぜ: 承認は「この Mac でコマンドを実行してよいか」を決める安全の操作で、読み違えてはいけない。GitHub の権限の確認は、何が増えるかを区分ごとに `+`/`−` で見せる
- 直し方: 帯は `main.tsx` の `<main>` の直下（各画面の `.page-head` の下に差し込める `StatusBand` を `pendingApproval && route.page !== 'task'` で）。ダイアログは見本どおり `.change-list > .change-group`（見出し 12px `--text-tertiary`: 検証コマンド・Agent・モデル・Setup command）＋行 24px（`+` 緑／`−` 赤、等幅 13px の値、右に用途 12px）。前回の承認との差だけ出し、変わらない行は灰色で「変更なし」。左下に ghost「ファイル全体を見る」。`.side-alert` は `.side-foot` の一番上へ。`role="dialog"` も付ける（今は `aria-modal` だけ）

**11. タスク画面の Diff が空で、数字と食い違う** — 実装のずれ（見本データの影響あり）
- 画面: `task-done-1440.png`（変更「2 files」、Diff の欄「2 files · +48 −12」なのに右は「変更ファイルなし」）、`task-conflict-1440.png`（同じ）、`task-discarded-1440.png`（「1 files」なのにファイルの一覧が無い）
- 問題: 右の作業面は Workspace の今の変更だけを読む。完了（Merge 後）・Discard 済みでは記録した `finalDiff`／`lastDiff` を使う設計（9.3「Diff（Merge した変更）」「Diff の一覧は灰色で開けない」）なのに使っていない。情報欄の Diff の区画にファイルの行が無い。右の空の文言も「変更ファイルを選ぶと Diff を表示します」（選べるファイルが無いのに）
- なぜ: 数字と中身が食い違う画面は、ほかの数字（費用・合格率）まで信用されなくなる。Merge した後に「何を入れたか」を見られない道具はレビューに使えない
- 直し方: 完了は Merge のコミット（`mergedAt` のコミットと merge-base）の差分を読む。読めなければ `finalDiff.files` を一覧だけ出し、右に「Merge 済みの差分はこのコミットで見られます: {sha 7桁}」。Discard 済みは一覧を `--text-disabled` で出し開けない。変更0のときの右の文言は「変更はまだありません」。単位は 1 のとき「1 file」

**12. 入力欄で Esc が効かず、一覧のキー操作へ戻れない／選択の箱がキーで動かない・外を押しても閉じない** — 実装のずれ
- 画面: ホーム。`C` → `Esc` の後もフォーカスが入力欄に残り、続けて `J` `↵` が入力欄に入る。選択の箱を開いて `↓` を押してもフォーカスは選択の札のまま。箱の外（上の帯）を押しても箱が残る。`home-compose-agentmenu-1440.png`・`home-compose-kindmenu-1440.png`
- なぜ: キーボードで使う人の基本の往復（書く → やめる → 一覧へ）が切れる。Linear・Raycast の選択の箱は ↑↓↵Esc と外のクリックで必ず閉じる
- 直し方: textarea の `onKeyDown` で `Escape` → `blur()`（下書きは残す）。`.popover` は `role="listbox"` の中の `role="option"` を `aria-activedescendant` で動かす（↑↓、↵ で決定、Esc で閉じて元の `.opt` にフォーカス）。`pointerdown` を document で受けて外なら閉じる。設計 7.5 の「探す」（36px）と下の段（推奨の決め方＋「Stats で見る」）も足す

**13. 見本データが「要対応・作業中」を名乗りながら Agent が動いていない** — 見本の作り（実装のずれ）
- 画面: `task-attention-1440.png`（帯「確認画面が出ています。端末で判断してください」＋「Terminal で答える」なのに Terminal は「エージェントは動いていません」）、`task-working-1440.png`
- なぜ: README・比較画像・外部評価はこの見本で撮るため、見本が矛盾すると設計の良し悪しを判断できない（第6回の評価で起きたこと）
- 直し方: LINEUP_DEMO のときだけ、Terminal に見本の出力（`mockups/task-attention.html` の Terminal の行）を読み取り専用で流し、Diff に見本の差分（各タスクの `files` に実在するファイルを一時リポジトリへ作って枝に積む）を出す。生きたプロセスが無いことは画面の右下に小さく「見本データ」と出してよい（見本だけ）

**14. 1024px で一覧が使えない／1920px で列が離れすぎる** — 設計の弱さ（＋実装）
- 画面: `home-1024.png`・`stress-home-1024.png`（題名が「設定画面…」の3〜4文字、経過が「10時間1…」）、`home-1920.png`（題名と種類の間が 800px 空く）、`task-conflict-1024.png`（帯の主文が切れて競合のファイルが読めない）
- 問題: 設計は最小 1200px としか決めておらず、1366px 未満の列（`20px minmax(0,1fr) 200px 120px 64px 56px 64px`）だと 1024px で題名の列が 84px になる。左の欄は 240px のまま
- なぜ: 13 インチの MacBook で窓を半分にすると 1024〜1200px になる。Linear は狭いと列を優先度順に落とし、左の欄を畳む
- 直し方: R1 のとおり。1200px 未満は左の欄を 56px の印だけの欄（`[`で開閉）、列を「状態｜題名（最低 240px）｜Agent · モデル 160px｜経過 64px」に。1600px 以上は一覧を `max-width: 1440px` にして左寄せ（右の余白は `--bg-canvas`）

### S3

**15. ⌘K の状態が文字だけで、「止まった」と出る。文を打っても開始できない** — 実装のずれ
- 画面: `cmdk-1440.png`（「ルーティングの見直し 止まった」— 実際は競合、「README の導入手順を更新 止まった」）、`cmdk-start-1440.png`（「一致するものがありません」を中央に）
- 直し方: タスクの行の左に `TaskStatusIcon`（14px）、右の文字は 7.6 の名前（`statusLabel` を `TASK_STATES` から）。候補を「操作」「タスク」の見出し（28px、12px `--text-tertiary`）で分ける。どれにも当たらないときも先頭に「「{文}」で開始 ⌘↵」（`ArrowUp` 14px）。一致0の文は左揃え。完了のタスクも検索に含める（今は進行中の5件だけ）。「Agents を開く」「再検出」を足す（設計 2.4）

**16. 入力欄・⌘K・題名の入力でフォーカスの輪が二重になり、角丸の外にはみ出す** — 実装のずれ
- 画面: `home-compose-typed-1440.png`（textarea の四角い青い輪が角丸 8px の枠の外へ出る）、`cmdk-1440.png`、`task-title-edit-1440.png`
- 問題: 619 行の `:focus-visible { outline: 2px solid #7cb7ff; outline-offset: 2px; }` が `.composer-input { outline: none }` と同じ強さで後に書かれているため勝つ。色も変数（`--focus-ring: #8ab0ff`）と違う直書き
- 直し方: `:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }`。中の入力は `.composer-input:focus-visible, .palette-input:focus-visible, .title-edit input:focus-visible { outline: none; }` とし、外枠に `.composer:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-subtle); }`（⌘K の入力の帯も同じ）

**17. 選択の箱の行が一つずつ盛り上がったボタンに見える** — 実装のずれ
- 画面: `zoom-agent-popover.png`・`home-compose-kindmenu-1440.png`
- 問題: `.combo` が `<button>` の既定の地（`rgb(43 45 48)`、変数に無い色）と枠を持ったまま。行の間に 1px の隙間ができ、カードを積んだ形になる。種類の箱に「推定」と理由が無い
- 直し方: `.combo { appearance: none; background: transparent; border: 0; border-radius: var(--radius-md); width: 100%; text-align: left; }`、`.combo:hover, .combo.active { background: var(--bg-hover); }`、`.combo.on { background: var(--bg-active); }`。種類の箱は推定した行の右に「推定 ·『直して』から」（12px `--text-tertiary`）

**18. 一覧の理由が長文のまま切れる。競合・停止の理由が無い** — 実装のずれ
- 画面: `home-1440.png`（「確認画面が出ています。…」）。見本 `mockups/home-1440.png` は「コマンドの許可待ち」「README.md で競合」「終了コード 1」
- 直し方: 一覧用に `shortReason`（12 文字まで）を作る: attention は `attentionReason` の種類から「コマンドの許可待ち」「ログイン待ち」「確認待ち」、conflict は「{最初のファイル名} で競合」、stopped は「終了コード {n}」か「停止しました」。長い文はタスク画面の帯へ

**19. Stats: 期間の選択が無い・点が上端に張り付き名前が重なる・1点でも図を出す** — 実装のずれ＋設計の弱さ
- 画面: `stats-1440.png`（点が 100% の線＝枠の上端、名前が点の左に寄る）、`stress-stats-1440.png`（同じ座標の3点の名前が重なって読めない。名前が図の外へはみ出す）、見本 `mockups/stats-1440.png`
- 問題: 右上の期間（過去 7/30/90 日・すべて）が無い。縦軸の上端が 100% ちょうどで点の半径 5px が枠に掛かる。同じ点に重なった名前を避けない。表の Agent が `ollama`・`aider`（ID）。上の数字の補足（「合格 3 / 検証 3」「費用が取れない n 件を除く」）が無く、区画の高さがそろわない
- 直し方: 期間は `.select.sm`（自前の選択、素の `<select>` は不可）。縦軸の上を 104% まで取り、目盛りは 100% まで。同じ座標の点は1つにまとめ「3 組み合わせ」と書き、乗ると一覧（R3）。名前は図の内側に収まる向きを選ぶ（右に入らなければ左）。組み合わせが1つのときは図を出さず「比べる組み合わせが 1 つだけです。2 つ以上で図が出ます」。表の名前は表示名

**20. 空の状態・初回の画面に、使えない部品が残る** — 実装のずれ＋設計の弱さ
- 画面: `firstrun-home-1440.png`（上の帯に「すべて 0・進行中 0・完了 0」と Agent・種類の絞り込み、下の帯に「J K 移動・↵ 開く」）、`empty-home-1440.png`（行が無いのに列見出し）、`empty-stats-1440.png`（種類0件なのに「不具合修正」を選んだ状態、「費用の合計 $0.00 全体 $0.00」）
- なぜ: 押しても意味の無い部品は、最初の1分の印象を下げる。Linear・Vercel の空の画面は、次にする1つの操作だけを残す
- 直し方: 初回は上の帯を「Tasks」だけにし、下の帯を出さない。タスク0は列見出しを出さず、空の文の上に入力欄だけ。Stats は完了0件なら上の数字を出さず、7.11 の空の状態（「まだ実績がありません」＋「タスクを完了か Discard すると、ここで Agent · モデルを比べられます。」）。種類の選択は「すべて」を初期値に

**21. 無効の primary が「押せる青の薄い版」に見える** — 設計の弱さ
- 画面: `zoom-composer-bar.png`（上限 4/4 で開始ボタンが暗い青）、`empty-home-1440.png`（指示が空でも同じ見た目）
- 直し方: R4。`.btn.primary:disabled { background: var(--bg-active); color: var(--text-disabled); border-color: var(--border); }`（不透明度で薄めない）。上限のときは `.composer-meta` の「上限 4 / 4」の右に「（タスクを終えると始められます）」を 1366px 以上で文字でも出す。⌘↵ を押したら入力欄の上に 7.13 の1行（「同時に動かせる Agent は 4 つまでです」）を 4 秒

**22. 文言の揺れ（禁止した語・英日の混在）** — 実装のずれ
- 「止まった」: ⌘K（`cmdk-1440.png`）・Workspaces のカード・Settings のダイアログ（「完了・Discard・止まった以外のタスクの数」）→「停止」
- 「やめる」: Stats の空（「タスクを完了またはやめると」）→「Discard すると」
- 「エージェント」: Terminal の空（「エージェントは動いていません」）・Workspaces・Workspace 画面の「エージェントを起動」→「Agent」
- 「端末」: 要対応の帯（「端末で判断してください」）→「Terminal」
- 「未実行です」→「未実行」（7.6）、「1 files」→「1 file」、「うち待ち 0秒」→ 0 のときは補足を出さない、「10時間0分」「18分0秒」→「10時間」「18分」（0 の単位を書かない）
- 情報欄の Workspace のリンク「`Workspace` を開く」は前半だけ等幅になっている → Workspace の名前（`task/login-redirect`、等幅）をリンクにする（設計 9.3）

**23. Discard の確認・Merge の確認の見出しが動詞1語** — 実装のずれ
- 画面: `task-discard-confirm-1440.png`（見出し「Discard」）、`task-merge-click-1440.png`（見出し「Merge」、本文に問い）
- 直し方: 見出しを問いにする（「このタスクを Discard しますか」「変更なしで完了にしますか」）。本文は結果だけ（「Workspace {名前} とブランチを削除します。元に戻せません。」）。ボタンは動詞（「Discard する」「完了にする」）

**24. 下の帯のキーの案内に、効かないキーがある** — 実装のずれ
- 画面: `zoom-footer.png`（「/ 絞り込み」）、左の欄の `?`（押せない飾り）。`question-key-noop-1440.png`（? を押しても何も出ない）
- 問題: `appKeys.ts` に `/`・`?`・`G T/S/W` が無い。キーの一覧（`ShortcutHelp`）は Workspace 画面にしか無い
- 直し方: `/` は Tasks で `.filter-input` を開いてフォーカス、`?` は全画面で `ShortcutHelp`（7.16 の表をそのまま）、`G` の後 1 秒以内の `T/S/W` で移動。左の欄の `?` を `<button aria-label="キーの一覧">` に

**25. 利用者の操作でない失敗にも「操作に失敗しました」のトーストを出す** — 設計の弱さ
- 画面: `home-1440.png` の最初の撮影（開発用の WebSocket の失敗で右下に赤いトースト）
- 問題: `errors.ts` が `unhandledrejection` をすべてトーストにする
- 直し方: 利用者が押した操作の失敗だけをトーストにし、裏の通信の失敗は左の欄の下に「接続が切れました · 再接続中」（12px `--status-waiting`）を出す。トーストの文は「{何}に失敗しました」（「Merge に失敗しました」）と対象を書く

### S4

**26. 種類の札が全行で枠付き** — 設計の弱さ。`zoom-discard-group.png`。一覧で枠付きの札が縦に並び、題名より目立つ。R2: 一覧の種類は枠なしの 12px `--text-secondary` の文字にし、枠付きの札は入力欄とタスク画面だけ
**27. 説明文の最後の1〜2文字だけが次の行に落ちる** — `agents-1440.png`（「くださ / い。」）、`empty-stats-1440.png`（「貯まり / ます」）。説明の `<p>` に `text-wrap: pretty;` と `word-break: auto-phrase;`（Chrome。Electron なので効く）
**28. 初回の補足でコードの札が改行をまたぐ** — `firstrun-home-1440.png`・見本も同じ（「( claude · codex login · / gemini )」）。R8: 3つのログインのコマンドは表の各行の右（状態が「ログインが必要」のとき）に出し、補足の文からコードを抜く
**29. 初回に5つの Agent を並べる** — 設計 9.6 は3つ（Claude Code・Codex CLI・Gemini CLI）。`firstrun-home-1440.png`。Aider・Ollama は下の注記へ
**30. Agents の区分の「Agents」に、設定が要る数の丸が無い** — `agents-1440.png`（Codex CLI が未導入でも出ない）。未導入は数えないなら設計に書く（R9）
**31. ⌘ と K を別々のキーの箱で出す** — `zoom-footer.png`・`zoom-composer-bar.png`。Linear・Raycast は1つの箱に「⌘K」。`Kbd` に `keys={['⌘','K']}` を渡して1つの箱（左右 4px、間 2px）で
**32. 経過の値が「8時間1分」と細かすぎる** — 1時間を超えたら「8時間」、1日を超えたら「1日 2時間」
**33. 選んだ行（J/K）と乗った行の地がほぼ同じ** — `home-hover-1440.png`。選んだ行は左の 2px の線だけで区別している。選んだ行の地を `--bg-active`、乗った行を `--bg-hover` に分ける
**34. Workspace 画面の Terminal にホスト名が出る** — 画面写真・録画に実名が写る。撮影用の見本ではシェルの `PS1` を `$ ` にする（見本だけ）

## 実装が設計とずれている所（まとめ）

| 設計の章 | 実装 | 指摘 |
|---|---|---|
| 8.1・9.2 浮かせた入力 | 無い（ホームへ移る） | 1・6 |
| 9.3 Merge の条件 | 常に押せる | 2 |
| 7.8 Agent · モデルの省略 | はみ出して重なる | 3 |
| 9.1 読み込み中（入力欄はすぐ使える） | 入力欄が 0.85 秒以上無い | 4 |
| 9.3「…」 | 動かない | 5 |
| 2.1・9.5 Settings のページ | 区分が偽のリンク・旧ダイアログ | 7 |
| 3 枠（本文の上の帯 48px、左の欄と揃う） | 本文に 16px の余白 | 8 |
| 9.8 Workspaces（表・題名）・木 | 旧デザインのカード・`?file=` で木が開かない | 9 |
| 2.3・9.7 承認の帯・ダイアログ | ホームだけ・JSON の生の表示 | 10 |
| 9.3 完了・Discard 済みの Diff | 空・食い違う | 11 |
| 7.5・7.16 キー操作 | Esc・↑↓・外のクリックが効かない | 12 |
| 2.4 ⌘K で開始・状態の印 | 無い・「止まった」 | 15 |
| 9.4 期間・上の数字の補足 | 無い | 19 |
| 9.6 初回（3つ・上の帯） | 5つ・部品が残る | 20・29 |
| 7.16 `/` `?` `G` | 無い | 24 |
| 14 構造の約束 | `.quick-compose`・`.side-foot .side-alert`・`.dialog.wide .change-list` が無い | 1・10 |

## 設計 v2 自体を直すべき点（design-spec.md の改訂案）

v2 は Tasks・タスク画面・入力欄の作りは良い。弱いのは「設計していない画面」と「幅・量・時間で崩れる所」を決めていない点で、そこが実装で旧デザインのまま残った。

**R1. 3章 寸法に「幅ごとの並び」を足す（指摘 14）**

| 窓の幅 | 左の欄 | ホームの列 | タスク画面 |
|---|---|---|---|
| 〜1199px | 56px（印だけ。`[` で開閉、開くと上に重ねる） | 状態 20｜題名 minmax(240px,1fr)｜Agent · モデル 160｜経過 64 | 情報欄 280px、帯の操作は印だけ（title に文字） |
| 1200〜1365px | 240px | v2 のまま（種類を隠す） | 情報欄 300px |
| 1366〜1599px | 240px | v2 のまま | 320px |
| 1600px〜 | 240px | 一覧の最大幅 1440px（左寄せ） | 情報欄 360px、Diff と Terminal を左右に並べられる（切り替え） |

最小の窓を 1024×700 にする（13 インチで窓を半分にした幅）。

**R2. 7.8 一覧の行: 列の省略と種類の出し方（指摘 3・26）**
- 「200px で切れない」を消し、「Agent は省略しない・モデルは末尾を省略し title に全文」に変える。モデル名が 24 文字を超えるときは、表示名の設定（`models[].label`）を使う
- 一覧の種類は枠なしの文字（12px `--text-secondary`）。枠付きの札は入力欄・タスク画面・Stats の選択だけ

**R3. 9.4 図: 重なりと少数の扱い（指摘 19）**
- 縦軸は上を 104% まで取る（目盛りは 100% まで）。点の名前は図の内側に収める
- 同じ座標（費用の差 $0.01 未満・合格率の差 1% 未満）の点は1つにし、名前は「{n} 組み合わせ」、乗ると一覧
- 組み合わせが1つのときは図を出さず1文。表だけで比べられる

**R4. 7.1 ボタンに disabled の見た目を足す（指摘 21）**
- `disabled` は不透明度で薄めない。地 `--bg-active`・文字 `--text-disabled`・枠 `--border`。primary も同じ。理由は必ず title に

**R5. Workspace の画面を設計する（9.8 を作り直す。指摘 9）**
v2 は木のアイコンしか決めていない。最小の決め事:
- 上の帯 48px: パンくず `Workspaces › {タスクの題名}`（無ければブランチ名）＋ブランチ（等幅の札）＋右に「タスクを開く」（あれば）・検索・分割
- 左 240px: ファイルの木（行 26px）。右 300px: 変更（行 30px、状態は「変更・新規・削除・競合」の札、素のチェックボックスでなく行の右に「Stage」の sm ボタン）・Commit の入力（`.input` 32px、1行、⌘↵）
- 中央: エディタのタブ（36px、1行で入りきらなければ横に流す）・Monaco の配色は `--diff-add-bg`／`--diff-del-bg` を使うテーマを定義
- 下: Terminal（v1 のまま。`TerminalTabs` の × は 16px のアイコンボタン）
- 見本 `mockups/workspace.html` を足し、14 章に構造の約束を足す

**R6. Settings の残りの区分を設計する（指摘 7）**
- 一般: 同時実行の上限（数値の入力 32px・±のボタン）、トークンを保存（説明1文つきの切り替え）、既定の Base branch
- タスク: 種類（`taskKinds`）の並べ替えと推定の言葉、推奨の決め方（minCount・合格率）
- 設定ファイル: 承認の状態・最後に承認した日時・「内容を見て承認」・ファイル全体
- キー: 7.16 の表（読むだけ）
- 作らない区分は subnav に出さないと明記する

**R7. タスク画面の「…」の中身を決める（指摘 5）**
題名を直す（F2）・指示を複製して書き直す・Workspace を開く・ブランチ名をコピー・Agent を停止（作業中のみ）・区切り・Discard（danger）。完了・Discard 済みは「指示を複製して書き直す」「ブランチ名をコピー」だけ

**R8. 9.6 初回: ログインのコマンドを表の行に入れる（指摘 28）**
補足の文からコードの札を抜き、各行の状態が「ログインが必要」のとき導入のコマンドの代わりにログインのコマンドを出す。補足は「入れたら Terminal で一度起動してログインし、「再検出」を押します。」の1文

**R9. 9.5 Agents の丸の数え方を書く（指摘 30）**
「設定が要る」に未導入を数えるか決める。案: ログインが必要・不明だけを数える（未導入は使わない選択もあるため）

**R10. 読み込み中・裏の失敗の決まりを足す（指摘 4・25）**
- 7.12 に「入力欄・上の帯・列見出しは最初の描画から置き、値だけ後から埋める。レイアウトが 4px 以上動く読み込みは作らない」
- 7.14 に「トーストは利用者が押した操作の結果だけ。裏の通信の失敗は左の欄の下の1行」

**R11. 7.16 フォーカスの決まりを1つに（指摘 16）**
「`:focus-visible` は `outline: 2px solid var(--focus-ring); outline-offset: 2px`。入力欄が枠の中にある部品（`.composer`・⌘K・題名の入力）は中の入力の outline を消し、外枠に `:focus-within` の輪（枠 `--accent`＋3px `--accent-subtle`）」と書く

**R12. 見本データの決まりを設計に足す（指摘 13）**
LINEUP_DEMO の見本は「状態と中身が矛盾しない」こと（要対応なら Terminal に確認の画面、完了なら Merge した差分、競合なら競合のファイルとその行）。13 章の確かめ方に「見本で全状態の画面を撮り、`mockups/task-*.png` と中身まで並べる」を足す

## 撮影した画像（`shots-review-r1/`）

- 4幅（`-1440`・`-1280`・`-1920`・`-1024`）: `home`・`task-attention`・`task-waiting`・`task-working`・`task-stopped`・`task-done`・`task-discarded`・`task-conflict`・`stats`・`agents`・`workspaces`・`workspace`
- 読み込み中: `home-load-400ms.png`・`home-load-1000ms.png`
- 操作: `home-jk-1440`・`home-hover-1440`・`home-tabfocus-1440`・`home-compose-typed-1440`・`home-compose-agentmenu-1440`・`home-compose-kindmenu-1440`・`home-compose-branchmenu-1440`・`home-compose-cmdenter-atlimit-1440`・`c-on-task-goes-home-1440`・`cmdk-1440`・`cmdk-search-1440`・`cmdk-start-1440`・`cmdk-approval-1440`・`question-key-noop-1440`・`task-tabfocus-1440`・`task-title-edit-1440`・`task-more-menu-1440`・`task-discard-confirm-1440`・`task-merge-click-1440`・`task-discarded-duplicate-1440`・`task-reply-typed-1440`
- 空・初回・承認: `empty-{home,stats,workspaces,settings-agents}-{1440,1280}`・`firstrun-{home,settings-agents}-{1440,1280,1024}`・`approval-{home,stats,dialog}-{1440,1280}`・`approval-dialog-tab-1440`・`settings-dialog-1440`
- 多数・長い文字: `stress-home-{1440,1280,1024}`・`stress-home-scrolled-1440`・`stress-task-longtitle-1440`・`stress-task-quotes-1440`・`stress-stats-1440`・`stress-cmdk-quote-1440`・`stress-workspaces-1440`
- Workspace: `workspace-file-{1440,1280,1024}`・`workspace-diff-{1440,1280,1024}`・`workspace-filepalette-1440`
- 拡大（2倍）: `zoom-agent-popover`・`zoom-composer-bar`・`zoom-discard-group`・`zoom-discard-head`・`zoom-footer`・`zoom-groups`・`zoom-workspace-buttons`

確かめて問題が無かったもの: 横スクロールは全画面・4幅で 0。題名・指示に `'` `"` `<b>` `<script>` を入れても一覧・⌘K・入力欄・タスク画面は壊れない（文字として出る）。J/K/↵ の行の移動、⌘K の開閉と検索、Discard・Merge の確認ダイアログの Esc、承認ダイアログの初期フォーカス（キャンセル）は動く。Tab の順で全ボタンにフォーカスの輪が出る。

確かめられなかったもの: 「Agent に直させる」「Workspace で直す」「Terminal で答える ⌘J」の実際の動き（見本に生きた Agent が無いため）、作業中の費用の「途中」の更新、開始の後の `.row.new` とトースト（同時実行の上限 4/4 の見本で開始できないため。実際の Agent を起動しないよう、あえて上限を外さなかった）。
