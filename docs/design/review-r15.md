# Lineup 画面レビュー 第15回（デザイン部・2026-12-26）

**見本データ・実データへの影響（先に読む）**: 共有の見本サーバ（4330）は使っていない。元の `~/workspace/joinclass-hp-renewal` には触れていない（一時フォルダへ clone したものだけを使い、終わってから消した。元のフォルダの `git status` は空のまま）。

| 何をしたか | 変わったこと | 今の状態 |
|---|---|---|
| 4361（見本 `WORKBENCH_DEV_NO_TOKEN=1 LINEUP_DEMO=1`）で全画面を撮り、demo-01 の競合を直して Stage・merge commit まで進めた | 見本の一時リポジトリの demo-01 だけが変わった（merge commit `438ef22`） | main への Merge・Discard は押していない。止めて、見本の一時フォルダを消した |
| 4362（**設定なし**）: `git init` しただけの一時リポジトリ（workbench.config.json 無し）。HOME・WORKBENCH_CONFIG_DIR も一時フォルダ。PATH の先頭に擬似の `claude`・`codex`・`gemini`（`exec cat`） | New task から Claude を1件、API で Codex・Gemini・Claude を1件ずつ。使用量の記録（`~/.claude/projects`・`~/.codex/sessions`・`~/.gemini/tmp`）は tests/e2e/default-cost と同じ形で一時の HOME に置いた | 止めて、一時フォルダごと消した |
| 4363（**実リポジトリ**）: `joinclass-hp-renewal` を一時フォルダへ `git clone`（今の枝 `feat/partners-page`、設定ファイル無し）。擬似 Agent は同じ | タスク1件。Workspace のファイルを手で変えて Agent の作業を模した。Base 側にも2つ commit を足して、早送りの拒否と本物の競合を起こした | clone ごと消した |

- 対象: main の `bb4c1f8`（「README の画像を第5版W4の画面で撮り直す」。その前が `9285f3c` Merge 第5版W4）。ソース・テスト・README・`.harness/` は変えていない。commit・push もしていない
- 幅と外観: 1024×700 と 1440×900、`colorScheme` で light / dark。細部は deviceScaleFactor 2。playwright-core＋Chrome（channel chrome・headless。毎回 close）
- 正とするもの: 設計書 `docs/design/design-spec.md`（W4 で書き直した 1 章・9.3・9.9）、前回 `review-r14.md`、W4 の仕様（入力欄を1つに・見る画面と直す画面・設定なしの費用・競合と Merge の残り）、報告 `.harness/plans/plan-20261225-142847-7485/report.md`
- 比べた相手: Linear・Raycast・Cursor・Vercel・GitHub（ライト・ダーク）、奥の画面は VS Code（Source Control・Merge Editor・CodeLens）と GitHub Desktop
- 物差し: 第14回と同じ7観点・同じ配点
- 画像: `r15/`（191 枚）。見本の素の画面は `{画面}-{light|dark}-{幅}.png`（r14 と同じ 22 画面 × 4 通り）、見本の操作は `i-*`・`z-*`、設定なしは `empty-*`、実リポジトリは `real-*`
- 本物の LLM CLI は起動していない

## 総評: 84 点 / 100（前回 86 点から −2）

**W4 の変更は、見本の上ではほぼ意図どおりに入った**。タスク画面の入力欄は消え（全状態で `form.composer` 0）、Terminal に打って Enter した回数だけ「追加の指示」が増える（設定なしの 4362 で、2行打って空の Enter を1回 → 2 回。空の Enter は数えない）。タスク画面に塊の Stage・取り消し・競合の3ボタンは 0 個で、Workspace にだけある。Merge の確認はタスク画面と Workspace で同じ部品（「Merge しますか · 早送り｜マージコミット」）。**設定ファイルが無くても費用が数字で出る**（opus $3.05・sonnet $1.83・gpt-5 $0.57・gemini-2.5-flash $0.11、title「既定の単価（Settings で変えられます）」、Home の列・下の帯「今日 $5.57」も同じ値）。「main 側」の札は `>>>>>>> main` の行に出る（N187 直った）。merge を確定した知らせは「Merge を確定しました」、見出しは「Merge 待ち」（N189 の大半）。早送りの拒否は日本語の知らせになった。

それでも点が下がったのは、**今回から足した2つの手順（設定なし・実リポジトリ）で、見本では見えない誤りがまとめて出た**ため。見本だけで付ければ 87 点前後になる。

- **実リポジトリで Base が main でないと、競合の画面が「main 側」と言い続ける**（`>>>>>>> feat/partners-page` の行に「main 側」の札、ボタン「main 側を使う」、右の欄も「main 側」。N193）
- **実リポジトリでタスク画面の「Workspace で直す」から入ると、「* Unmerged path src/data/faqs.js」が Editor の下の素の diff の欄に出る**（W4 T5 で消したはずのもの。N194）
- **設定なしの Settings が、無いファイルを「承認済み」と言い、既定の単価で費用が出ているのに Agents の3行に「単価未設定」と書く**（N195）
- **検証コマンドが無いのに「検証を実行」が押せ、押すとサーバの文「このタスクには検証コマンドが無い」が地も余白も無い素の文で本文の上に差し込まれ、画面が 49px 下にずれる**（N196）
- **入力欄を外した代わりの案内が無い**。入力待ちの帯（「Agent が次の指示を待っています · Terminal で答える ⌘J」）が見本でも設定なしでも出ず、Terminal に打てることは画面のどこにも書かれていない（N197）

| 観点 | 配点 | 第12回 | 第13回 | 第14回 | 今回 | 差 | 理由（要点） |
|---|---|---|---|---|---|---|---|
| 視覚の一貫性 | 15 | 12 | 12 | 12 | 12 | 0 | 「main 側」の札が印の行に出る（N187 直った）、費用の注記が小さい札に（「途中」11px）。一方、検証の断りが素の文で差し込まれる（N196）、実リポジトリの Workspace に素の diff の欄が出て右端で文が切れる（N103） |
| 情報の優先順位 | 15 | 13 | 13 | 13 | 13 | 0 | タスク画面＝読む・Workspace＝直すが画面で分かれた（塊のボタン 0／Workspace だけ）。一方、案内と下の「競合」群の二重（N169）、Merge で取り込んだ Base 側のファイルが自分の変更と同じ「Stage 済み」に並ぶ（N200） |
| 操作の分かりやすさと手数 | 15 | 13 | 14 | 14 | 13 | −1 | 入力欄が1つになった。一方、Terminal に打てる案内が無い（N197）、clone した直後は Base branch に今の枝しか選べず main を選べない（N198）、早送りの知らせが画面に無いボタン「Base を取り込んで直す」を名指しする（N199） |
| 状態の見え方 | 15 | 12 | 11 | 13 | 13 | 0 | 確定後の見出し「Merge 待ち」・知らせ（N189 の大半）。一方、停止したタスクの費用に「途中」の札（N201）、「Merge 待ち」が入力待ちと同じ一時停止の印・左の欄は要対応の群に競合の印のまま（N202）、入力待ちなのに「うち待ち なし」 |
| フィードバック | 10 | 8 | 8 | 8 | 8 | 0 | 「Merge を確定しました」、早送りの拒否が日本語（git の英文が出ない）。一方、検証の断りが素の文（N196）、早送りを断られても未 Stage の変更は黙って Commit されている（N199） |
| キーボード・フォーカス・a11y | 15 | 13 | 14 | 14 | 14 | 0 | ⌘J で Terminal に入る。Terminal から Tab でも Esc でも出られない（N186。6 回とも「Terminal input」） |
| 文言・仕上げ・幅 | 15 | 13 | 12 | 12 | 11 | −1 | 既定単価の title、早送りの知らせは良い。一方、Base の名前を無視した「main 側」（N193）、無いファイルの「承認済み」・「単価未設定」（N195）、「停止しました（あなたが止めた）」、1024 の木「workbench....」（N164） |

テーマ別の印象（同じ物差しで）: **ダーク 84 点・ライト 84 点**（前回 85・86。下げたのは両テーマ共通の文言と状態）。比べた相手との距離: Workspace の画面 77 点前後（前回 78。実リポジトリで素の diff の欄と Unmerged path が見えた）、競合の画面は VS Code の Merge Editor を 90 として 76 点前後（前回 77。札の行は直ったが、実リポジトリで Base の名前が出ない。VS Code は「Current Change / Incoming Change」と枝の名前を出す）、タスク画面は Linear の課題画面を 95 として 85 点前後（入力欄1つで静かになった）、設定なしの初回は Raycast・Cursor の初回を 92 として 78 点前後（費用は出るが Settings が食い違う）。

## W4 の画面の変更が意図どおりか

| W4 の項目 | 判定 | 画面で確かめたこと | 画像 |
|---|---|---|---|
| T1 入力欄を1つに | 意図どおり（案内は不足） | 見本 8 タスク・設定なし 4 タスク・実リポジトリ 1 タスクで `form.composer` 0。Workspace にも無い。設定なしで Terminal に「テストも足してください」↵・空の↵・`it's "ok"`↵ → extraPrompts 2、数字の区画「追加の指示 2 回」。`'`・`"` を入れても壊れない。ただし Terminal に打てる案内が無い（N197） | `empty-task-typed-light-1440`・`task-waiting-light-1440` |
| T2 タスク画面＝見る・Workspace＝直す | 意図どおり | タスク画面の「Stage」「取り消す」「main 側を使う」等のボタン 0（全タスク）。競合の帯は「Workspace で直す」と「Agent に直させる」（primary）だけ。Workspace に塊の Stage・取り消し・競合の3ボタン・Commit | `real-task-conflict-light-1440`・`real-ws-conflict-light-1440` |
| T2 Merge の方式選択と知らせを1つの部品で | 意図どおり | タスク画面と Workspace で同じ確認「Merge しますか · 変更を Commit して Merge します。 · 早送り｜マージコミット」。ただし文が行き先の枝もファイル数も言わない（N203） | `real-task-merge-click-light-1440`・`real-ws-merge-click-light-1440` |
| T3 設定なしでも費用 | 数字は意図どおり・Settings は食い違う | workbench.config.json 無しで opus $3.05（420k/38k）・sonnet $1.83・gpt-5 $0.57・gemini-2.5-flash $0.11。タスク画面・Home の列・下の帯で同じ値、title「既定の単価（Settings で変えられます）」。一方、Settings › Agents は3行とも「単価未設定」、単価の欄も定額プランの選択も無い（N195） | `empty-home2-light-1440`・`empty-task-codex-gpt-5-dark-1440`・`empty-settings-agents-claude-open-light-1440` |
| T3 単価不明の小さい注記・定額の参考額 | 一部確かめられず | 見本の下の帯「定額 ≈$0.55」、Stats「API 換算の合計（参考）≈$0.35」「費用が取れないため図に出せない: Claude Code · claude-max（1 件）」。単価不明の「—」＋小さい注記＋Settings への入口は、設定なしでは一覧に無いモデルを指定できず（「一覧に無いモデルは指定できない」）、記録のモデル名が違うと使用量ごと数えないため、画面で出せなかった | `stats-light-1440` |
| T5 「main 側」の札の行（N187） | 直った | 見本 app.ts: 5 行目 `>>>>>>> main` は top 188–206、札「main 側」は top 190–204・x 641–705（同じ行の字の後ろ）。ライト・ダークとも。実リポジトリでも 13 行目の印の後ろ | `z-ws-conflict-editor-dark`・`z-real-ws-conflict-editor-light` |
| T5 「Workspace で直す」から入っても Unmerged path を出さない | 見本は直った・実リポジトリで残る | 見本は `Unmerged path` 0。実リポジトリでタスク画面「Workspace で直す」→ Editor の下の「Stage 済みの変更」に `* Unmerged path src/data/faqs.js`（N194） | `real-ws-conflict-light-1440` |
| T5 Stage したファイルを1つの一覧に（N188） | 残った | 見本 demo-01: router.ts を Stage → 案内から消え「Base との差 router.ts A 新規」へ。app.ts を Stage → 案内に「src/router.ts 解決済み [Stage]」で戻る（git では Stage 済み）。r14 と同じ動き | `z-flow-stage1-light`・`z-flow-ready-light` |
| T5 確定後の状態と知らせ（N189） | 大半は直った | 知らせ「Merge を確定しました」。タスク画面の見出し「Merge 待ち」・帯「解消済み · 競合を直しました。main へ Merge できます」・primary「もう一度 Merge」。Workspace の見出しも 2〜3 秒後に「Merge 待ち」（直後の撮影は「競合」）。左の欄は要対応の群に競合の三角の印＋「Merge 待ち」（N202） | `i-flow-committed-light-1440`・`i-flow-task-resolved-light-1440` |
| T6 早送りの拒否 | 意図どおり（行き先が無い） | Base を進めて Workspace で早送り → 409、知らせ「早送りできません（Base が進んでいます）。「Base を取り込んで直す」で…、方式を「マージコミット」にしてください」。git の英文なし。ただしそのボタンは画面に無い（N199） | `real-ws-ff-refused-light-1440` |
| T6 状態「不明」の理由 | 意図どおり | 設定なしの Settings › Agents で「不明」に title「ログインできているかを確かめる手がかり…」、下に「版を確かめられない」と title | `empty-settings-agents-light-1440` |
| T6 再起動で止まった変更なしのタスクの主ボタン | 一部 | demo-05（終了コード 1）は primary「起動し直す」。dev-seed の停止・変更なし（終了コードなし）は帯に「起動し直す」「完了にする」があるが primary が0（N204） | `task-stopped-dark-1440` |

## 第14回の指摘と N 番号の判定

判定（下の表の 31 行）: **直った 5行**（うち保たれている 3行）／**一部 4行**／**残った 19行**／確かめられず 3行。

| # | 指摘 | 判定 | 今の状態・残っていること |
|---|---|---|---|
| N187 | 「main 側」の札が下の空の行 | 直った | 札 top 190 は 5 行目（188–206）の中。ただし Base の名前を使わない（N193） |
| N188 | Stage したファイルが案内から消えて戻る | 残った | r14 と同じ（上の表） |
| N189 | 解消後の見出し「停止」・知らせ「Commit しました」 | 一部 | 見出し「Merge 待ち」・知らせ「Merge を確定しました」。左の欄の群と印が残る（N202） |
| N183 | 解消後の左の欄「入力待ち」 | 一部 | 群は「要対応」、印は競合の三角、右に「Merge 待ち」 |
| N190 | 直したが未 Stage のファイルも「競合が残っています」 | 残った | router.ts を直して保存した直後も Merge の箱「競合が 2 ファイルに残っています（app.ts・router.ts）」 |
| N169 | 競合のファイルが2回並ぶ | 残った | 案内と下の「競合 2」群（`ws-conflict-light-1440`）。実リポジトリでも同じ |
| N192 | 未解決のファイルに下の群の Stage のチェック | 残った | 「競合 1 □ faqs.js」 |
| N175 | 「Merge を確定する」と「main へ Merge」が縦に2つ | 残った | 途中も「main へ Merge」の箱が畳まれない |
| N191 | 押せない確定で ⌘↵ に返事が無い | 確かめられず | 今回は押せる状態でだけ ⌘↵ を押した |
| N185 | 右の欄の塊が1塊4行 | 残った | 1024 で router.ts の塊が「main 側」で切れる（`ws-conflict-dark-1024`） |
| N170 | 塊の3つのボタンが Tab の順に入らない | 残った | コードに変更なし |
| N186 | Terminal から Tab で出られない | 残った | 設定なしの本物の Terminal で Tab 6 回・Esc とも「Terminal input」 |
| N82 | 要対応の文の重なり | 残った | 見出しの下の1行と帯（`task-attention-dark-1440`） |
| N129 | 削除の行があるのに「A 新規」 | 直った（実リポジトリ） | 2 行消した trust.js は「M 変更」。見本の解消後 app.ts・router.ts は「A 新規」のまま（見本の作りで Base に無いファイル） |
| N103 | 素の diff の欄 | 残った | 実リポジトリの Workspace で Editor の下に「未 Stage の変更」「Stage 済みの変更」の素の diff。右端で文が切れ、`-` だけの行が出る（`real-ws-dark-1440`） |
| L8・N85 | 区切りボタンが3つの形 | 残った | 変更なし |
| N138 | 「未導入」が2つの見た目 | 残った | 変更なし |
| N101・N127・N141 | 起動のモデルの初期値・✓ | 残った | 変更なし |
| N164 | 1024 の木 160px | 残った | 「workbench....」 |
| N162 | Settings › Agents のモデルの列が切れる | 残った | 見本「定額: claude-ma…」 |
| N174 | 下書きの本文 | 確かめられず | — |
| N176・N177 | 空の文が欄の左下・変更の無い保存に「保存しました」 | 残った | 「Agent は動いていません」が Terminal の欄の左下（`task-conflict-light-1440`） |
| N184 | 1200px 以上で `[` が何も起きない | 残った | コードに変更なし（今回は測っていない） |
| N83・L3・L4・L10・N92 | ダークの Diff・Terminal の先頭の記号 | 残った | 全 Workspace の Terminal の先頭に反転した `%`（`real-ws-dark-1440`） |
| N180 | 見本の未解決の判定と確定後 | 直った（保たれている） | 保存ごとに残りが減り、確定後 MERGE_HEAD なし・「main へ Merge」押せる |
| N179 | 札が字に重なる | 直った（保たれている） | 札 x 641 から（字は x 542–629） |
| N172・N181・N182 | ボタンの間・⌘K の並び・同時実行の内訳 | 直った（保たれている） | 間 4px。同時実行の title「4 / 4（作業中 2・入力待ち 2・要対応 0・競合 0）」で和が合う（設定なし） |
| N171・N96・N109 | 途中・解消後の帯 | 直った（保たれている） | 見本・実リポジトリとも帯1本 |
| N166・N168 | `[` で潰れる・色が逆 | 確かめられず（コードに変更なし） | — |
| N53・N163・E4 | 停止の帯・失敗を完了にしない | 一部 | 終了コードありは保たれている。終了コードなし・変更なしで primary 0（N204） |
| N120 | 取り消しの行の範囲 | 確かめられず | — |

## 新しい指摘

番号は前回から続けて N193〜。重さ: **S1** 使えない・誤解させる／**S2** プロの水準を明らかに下回る／**S3** 目に付く仕上げの粗さ／**S4** 細部。

### S1

**N193. Base が main でないリポジトリで、競合の画面が取り込む側を「main 側」と呼ぶ（実リポジトリで見つかった）**
- 再現: clone した `joinclass-hp-renewal`（今の枝 `feat/partners-page`）でタスクを作り、Base 側と同じ行を変えて Merge → 競合 → 「Workspace で直す」。Editor の 13 行目 `>>>>>>> feat/partners-page` の後ろに札「main 側」、塊の上に「main 側を使う」、右の欄の塊にも「main 側」。一方、タスク画面の帯と Merge のボタンは「feat/partners-page に Merge できませんでした」「feat/partners-page へ Merge」と正しい名前を使う（`z-real-ws-conflict-editor-light`・`real-ws-conflict-light-1440`）
- 何が悪いか: どちらの中身を残すかを決める画面で、取り込む側の名前が違う。main という枝があるリポジトリでは「main の中身を使う」と読めて、選び間違いにつながる。同じ画面の帯・ボタンと言うことが食い違う。見本はいつも Base が main なので、見本だけのテストでは出ない
- 直し方: 札・ボタン・右の欄・⌘K の「main 側」を Base branch の名前から作る（`{base} 側`、長い名前は 3.2 の省略と title）。タスク側も「タスク側（task/1c3b70ca）」のように枝の名前を添える。e2e は Base を `develop` にした一時リポジトリで競合を起こし、札・ボタン・右の欄に「main」が 0 であることを数える
- 優先度: 最優先

### S2

**N194. 「Workspace で直す」から入ると、Editor の下の素の diff に「* Unmerged path src/data/faqs.js」が出る（実リポジトリ）** — W4 T5 で消したはずの git の英文。見本では出ないが、実リポジトリで Base 側の README の変更が merge で Stage 済みになり、その「Stage 済みの変更」の diff の末尾に出る（`real-ws-conflict-light-1440`）。diff を作るときに git の `* Unmerged path` の行を落とす。あわせて merge の途中は素の diff の欄そのものを出さない（N103）
**N195. 設定なしの Settings が、無いファイルを「承認済み」と言い、出ている費用を「単価未設定」と言う** — 4362・4363 の Settings › 設定ファイルは「workbench.config.json 承認済みです。変更があれば、ここと上の帯でお知らせします。」（ファイルは無い）。Settings › Agents は Claude・Gemini・Codex の3行に「単価未設定」。Claude の行を開いても単価の欄も定額プラン（Max・Pro）の選択も無い（`empty-settings-config-light-1440`・`empty-settings-agents-claude-open-light-1440`）。一方、タスク画面の費用は既定の単価で出ていて、title は「Settings で変えられます」と言う。設定ファイルが無いときは「workbench.config.json はまだありません。無くても既定の値で動きます」＋「作る」。Agents の行は「既定の単価」と書き、開くと既定の単価（入力 $/1M・出力 $/1M）と定額プランの選択を出す。title が指す先を実際に作る
**N196. 検証コマンドが無いのに「検証を実行」が押せ、押すと素の文が本文の上に差し込まれる** — 設定なしのタスク画面で上の帯「検証を実行」→ 400、トースト「このタスクには検証コマンドが無い」と、同じ文が地・余白・印なしで本文の上（x 240）に1行差し込まれ、情報欄と Diff が 49px 下にずれる（`empty-task-verify-nocmd-light-1440`）。設計書 9.3 は検証の区画に「検証コマンドがありません＋設定ファイル →」と書く。検証コマンドが無ければボタンを押せない見た目にして title に理由、検証の区画に案内を出す。サーバの文は画面に素で出さない
**N197. 入力欄を外した代わりに、Terminal に打てるという案内が無い** — 見本 demo-03（入力待ち）にも、設定なしの入力待ちのタスクにも、設計書 9.3.2 の帯「Agent が次の指示を待っています · Terminal で答える ⌘J」が出ない（`task-waiting-light-1440`・`empty-task-typed-light-1440`）。設定なしの入力待ち・変更なしでは帯が「変更がありません · 完了にする（primary）」になり、始めたばかりのタスクで「完了にする」がいちばん強いボタンになる。入力待ちの帯を戻し、Terminal の欄が空・入力待ちのときは欄の下端に薄い1行「ここに直接書いて ↵ で Agent に送ります」を出す。見本のタスク画面の Terminal は `.xterm` でない静止した文で、打てる見た目そのものが無い（README の画像もこれ）

### S3

**N198. clone した直後は Base branch に今の枝しか出ず、main を選べない（実リポジトリ）** — clone した `joinclass-hp-renewal` で Base branch の一覧は `feat/partners-page` の1つだけ（`real-base-branch-light-1440`）。`origin/main` などのリモートの枝は出ない。clone して開く、という最初の手順で「main に向けて作業する」ができない。リモートの枝を下の群に出し、選ぶとローカルの枝を作る（GitHub Desktop の枝の一覧と同じ）。初期値はリモートの既定の枝（`origin/HEAD`）
**N199. 早送りを断る知らせが、画面に無いボタンを名指しし、断られる前に未 Stage の変更を黙って Commit している** — Workspace で早送りを選ぶと、知らせは「「Base を取り込んで直す」で…」と言うが、そのボタンは競合の途中でないと出ない（`GitPanel.tsx` の競合の区画の中）。また押す前に未 Stage だった trust.js・faq-heading-note.md が、タスクの題名を件名にした commit `56eee52` に入っていた（変更の欄が「変更 0」になる。`real-ws-ff-refused-light-1440`）。知らせにボタン「Base を取り込む」を付けるか、確認の段階で Base が進んでいることを出して早送りを選べなくする。Commit してから断るなら「変更を Commit しました（56eee52）。早送りはできませんでした」と両方言う
**N200. merge で取り込んだ Base 側のファイルが、自分の変更と同じ「Stage 済み」に並び「Stage を外す」が押せる（実リポジトリ）** — 競合の途中、Base 側の README.md の変更が「Stage 済み 1 README.md M 変更」に入り、Editor の下にも「Stage を外す」付きの diff（`real-ws-conflict-light-1440`）。外すと Base の変更を merge から落とす。merge の途中は取り込んだ側のファイルを「Base から取り込む」群にまとめ、外す操作は確認つきにする（VS Code の「Merge Changes」と「Staged Changes」の分け方）
**N201. 停止したタスクの費用に「途中」の札** — demo-05（停止・終了コード 1）の費用「$0.07 途中」（`task-stopped-dark-1440`）。設定なしの入力待ちにも「途中」。「途中」は作業中だけにする（設計書 9.3 の数字の区画）
**N202. 「Merge 待ち」の印が入力待ちと同じ一時停止の丸、左の欄は要対応の群に競合の三角のまま** — `i-flow-task-resolved-light-1440`。見出しは一時停止の丸（入力待ちと同じ形と色）、左の欄は「要対応」群に三角＋「Merge 待ち」。7.6 の対応表に「Merge 待ち」の印を足し（git-merge の形など）、左の欄も同じ印・同じ群（要対応のままなら群の名前と合う札）にする
**N203. Merge の確認が、行き先の枝も、何を Commit するかも言わない** — 「Merge しますか · 変更を Commit して Merge します。」だけ。実リポジトリでは行き先が `feat/partners-page`、未 Stage の 2 ファイルが Commit される（`real-task-merge-click-light-1440`）。「feat/partners-page に Merge しますか」「まだ Commit していない 2 ファイルを「{題名}」で Commit してから Merge します」。早送り｜マージコミットは選んでいる側が下線だけで分かりにくいので、ほかの区切りボタン（L8）と同じ形に
**N204. 変更なしで止まったタスク（終了コードなし）に primary が無い** — 見本の dev-seed-task（停止・0 ファイル・終了コードなし）は帯に「起動し直す」「完了にする」があるが、どちらも通常のボタン（primary 0）。W4 T6 の「どちらかを primary に」が終了コードありの場合だけ効いている

### S4

**N205. 「停止しました（あなたが止めた）」** — 括弧の中が話し言葉。「停止しました · 自分で止めました」か「停止しました（手動）」に。止めた後の primary は「起動し直す」だが、変更が 3 ファイルあり検証コマンドも無いので、Merge を primary にする条件（9.3.2「検証コマンドが無い → primary」）と食い違う
**N206. 入力待ちなのに「うち待ち なし」、経過が止まって見える** — 設定なしの入力待ちのタスクで「経過 47秒 · 作業 47秒 · うち待ち なし」が 12 秒後も同じ（`empty-task-typed-light-1440`）。のちに「うち待ち 2分」に変わったので、待ちの数え始めが遅れている
**N207. 実績が無いのに「期間を「すべて」にする」** — 設定なしの Stats「過去 30 日の実績はありません · 期間を「すべて」にする」（`empty-stats-light-1440`）。全期間でも 0 件なら「まだ完了したタスクがありません」だけにする
**N208. 変更の一覧に素のチェックボックス** — 「未 Stage 2 □ trust.js」「競合 1 □ faqs.js」「Stage 済み ☑ README.md」（`real-ws-dark-1440`）。設計書 9.9 は「素のチェックボックスは使わない」（乗ったときの plus／minus のアイコンボタン）

（参考・製品の問題ではない: 実リポジトリの Terminal の先頭に `~/.zshrc:.:7: no such file or directory: …/home/.local/bin/env` が出たのは、評価のために HOME を一時フォルダにしたため。）

## 画面ごとの「道具として足りるか」（VS Code・GitHub Desktop と比べて）

| 画面 | 足りる所 | 足りない所 | 判定 |
|---|---|---|---|
| タスク画面 | 入力欄1つ（Terminal）、読むだけ、競合は「Workspace で直す」の入口、Merge の確認が Workspace と同じ、設定なしでも費用 | 入力待ちの帯と Terminal の案内（N197）、検証の断り（N196）、「途中」（N201）、Merge の確認の文（N203） | Linear の課題画面に近い |
| Workspace（ファイル・Editor・Terminal） | 木・タブ・⌘P・⌘⇧F・分割・複数 Terminal・⌘J | 素の diff の欄と Unmerged path（N103・N194）、Terminal から出られない（N186）、1024 の木（N164） | VS Code の7割ほど |
| 競合の画面 | 札が印の行、塊の3ボタン、確定の条件が git と合う、確定後の知らせ | Base の名前（N193）、二重の一覧と消えて戻る行（N169・N188）、取り込んだ側が Stage 済みに混ざる（N200） | VS Code の Merge Editor の8割前後 |
| Merge・早送り | 方式の部品が1つ、拒否が日本語 | 知らせの行き先（N199）、確認の文（N203） | GitHub Desktop の手前 |
| 初回（設定なし） | 費用が出る、同時実行の上限の知らせ、Agent の「不明」の理由 | 無いファイルの「承認済み」・「単価未設定」・単価と定額の欄が無い（N195）、Base に main を選べない（N198） | 足りない |
| Settings | 区分・再検出・見つけ方の説明 | N195、モデルの列（N162） | 足りる（初回は N195 を除き） |
| Stats | 費用・API 換算・図 | 0 件の文（N207） | 足りる |

## 直す順番（上位10件）

1. **N193 Base の名前を競合の画面に**（札・ボタン・右の欄・⌘K を `{base} 側` に。e2e: Base `develop` の一時リポジトリで「main」0 件）— `r15/z-real-ws-conflict-editor-light.png`
2. **N197 入力待ちの帯と Terminal の案内**（帯「Agent が次の指示を待っています · Terminal で答える ⌘J」を戻す、入力待ちで変更0でも「完了にする」を primary にしない、Terminal の欄の下端に1行の案内、見本のタスク画面の Terminal も打てる見た目に）— `r15/task-waiting-light-1440.png`・`r15/empty-task-typed-light-1440.png`
3. **N195 設定なしの Settings**（無いファイルは「まだありません」、Agents は「既定の単価」と既定の値・定額プランの選択の欄）— `r15/empty-settings-config-light-1440.png`・`r15/empty-settings-agents-claude-open-light-1440.png`
4. **N196 検証コマンドが無いとき**（ボタンを押せない見た目＋title、区画に「検証コマンドがありません · 設定ファイル →」、素の文を差し込まない）— `r15/empty-task-verify-nocmd-light-1440.png`
5. **N194・N103・N200 merge の途中の Workspace**（`* Unmerged path` を落とす、途中は素の diff の欄を出さない、取り込んだ側を別の群に）— `r15/real-ws-conflict-light-1440.png`
6. **N169・N188・N192・N190 右の欄の1つの一覧**（r14 の2位のまま。e2e: router.ts を Stage → 案内に「Stage 済み」で残り「Base との差」に出ない）— `r15/z-flow-stage1-light.png`・`r15/z-flow-ready-light.png`
7. **N198 clone 直後の Base branch**（リモートの枝を出し、初期値は `origin/HEAD`）— `r15/real-base-branch-light-1440.png`
8. **N199・N203 Merge の確認と拒否**（行き先の枝と Commit するファイルを確認に書く、Base が進んでいれば早送りを選べなくするか知らせにボタン）— `r15/real-ws-ff-refused-light-1440.png`・`r15/real-task-merge-click-light-1440.png`
9. **N201・N202・N204・N205・N206 状態の残り**（「途中」は作業中だけ、Merge 待ちの印、終了コードなしの primary、文言、待ちの数え方）— `r15/task-stopped-dark-1440.png`・`r15/i-flow-task-resolved-light-1440.png`
10. **N186・N170・N185・N164・N83・N92・N208 と部品の残り**（Terminal から出るキー、塊のボタンの Tab、1塊2行、1024 の木、ダークの Diff と Terminal の先頭の記号、素のチェックボックス）— `r15/ws-conflict-dark-1024.png`・`r15/real-ws-dark-1440.png`

評価の手順について: 今回の S1・S2 の5件のうち4件（N193・N194・N195・N196）は見本では出ない。次回からも、見本・設定なし・実リポジトリ（Base が main でないもの）の3つで見る。開発側の e2e も同じ3つを入力にすると、同じ見落としを防げる。

## 数えたもの・測った値

- 横スクロール: 見本 88 枚、設定なし 28 枚、実リポジトリ 28＋8 枚で 0
- `data-theme` が OS の設定どおり: 見本 88 枚すべて一致
- console error・pageerror: 見本の撮影で 0。設定なしの「検証を実行」で 400 が1件、早送りと競合の Merge で 409 が各1件（どれも画面に知らせが出る想定の応答）
- 入力欄: 見本 8・設定なし 4・実リポジトリ 1 のタスク画面で `form.composer`・`.composer.reply` 0。塊・競合のボタン（Stage・取り消す・外す・main 側を使う・タスク側を使う・両方）もタスク画面で 0
- 追加の指示（4362）: 起動直後 0 → 「テストも足してください」↵・空の↵・`it's "ok"`↵ の後 2
- 費用（4362・設定なし・すべて costSource `default`）: opus 入力 420k・出力 38k → $3.05、sonnet 同 → $1.83、gpt-5 300k・20k → $0.575（表示 $0.57）、gemini-2.5-flash 250k・15k → $0.1125（表示 $0.11）。Home の列と下の帯「今日 $5.57」、title「既定の単価（Settings で変えられます）」は Home・タスク画面とも
- 競合の Editor（見本 app.ts、6 秒後）: 1 行目 top 116–134・札「タスク側（このブランチ）」top 118–132・x 641–776、5 行目 `>>>>>>> main` top 188–206・札「main 側」top 190–204・x 641–705、`.squiggly-error` 0、`Unmerged path` なし。ライト・ダーク同じ
- 競合を直す流れ（見本 4361）: router.ts を「タスク側を使う」→⌘S → git `AA` 2件、案内「src/router.ts 解決済み [Stage]」。Stage → git `AA src/app.ts` だけ、案内から消え「Base との差 router.ts A 新規」。app.ts を「両方」→⌘S → 案内「src/app.ts 解決済み」。Stage → git `M src/app.ts`、案内「src/router.ts 解決済み [Stage]」「☑ src/app.ts Stage 済み」。⌘↵ → merge commit `438ef22`・MERGE_HEAD なし・知らせ「Merge を確定しました」・「main へ Merge」押せる。タスク画面: 見出し「Merge 待ち」、帯「解消済み · …」、primary「もう一度 Merge」、左の欄は要対応の群に三角＋「Merge 待ち」
- 実リポジトリ（4363）: Base branch の一覧 `feat/partners-page` の 1 つ（リモートの枝 30 以上は出ない）。Agent を停止 → 帯「停止しました（あなたが止めた）」・primary「起動し直す」。早送り → 409・知らせは上のとおり・未 Stage 2 ファイルが commit `56eee52` に入っていた。マージコミット → 競合、帯「feat/partners-page に Merge できませんでした。1 件が feat/partners-page の変更と競合しています」・primary「Agent に直させる」。「Workspace で直す」→ `?file=src/data/faqs.js`、札「タスク側（このブランチ）」「main 側」、`Unmerged path` あり
- Terminal（4362）: 開いた直後のフォーカスは BODY、⌘J で「Terminal input」、Tab 6 回・Esc の後も「Terminal input」
- 同時実行（4362）: 4 件目で「同時に動かせる上限（4 件）に達しています。どれかが終わるか止めると始められます」、title「同時実行 4 / 4（作業中 2・入力待ち 2・要対応 0・競合 0）」

## 撮った画像（`r15/`）

- 見本の素の画面（`-light-`・`-dark-` × `1024`・`1440`）: `home`・`task-attention`・`task-waiting`・`task-working`・`task-stopped`・`task-conflict`・`task-done`・`task-done-failed`・`task-discarded`・`stats`・`workspaces`・`settings-{general,agents,tasks,config,keys}`・`ws-{task,main,conflict,stopped,attention,working}`
- 見本の競合: `i-ws-conflict-open-{light,dark}-1440`、`z-ws-conflict-editor-{light,dark}`・`z-ws-conflict-panel-{light,dark}`、流れ `i-flow-{saved1,stage1,committed,committed2,task-resolved}-light-1440`・`z-flow-{saved1,stage1,saved2,ready}-light`・`z-flow-committed2-{head,side}`
- 設定なし: `empty-{home,stats,workspaces,settings-general,settings-agents,settings-config,settings-tasks}-{light,dark}-{1024,1440}`、`empty-compose-light-1440`・`empty-task-new-light-1440`・`empty-task-open-light-1440`・`empty-task-typed-light-1440`・`empty-home2-{light,dark}-1440`・`empty-task-{claude-opus,claude-sonnet,codex-gpt-5,gemini-gemini-2.5-flash}-light-1440`・`empty-task-codex-gpt-5-dark-1440`・`empty-settings-agents-claude-open-light-1440`・`empty-task-verify-nocmd-light-1440`
- 実リポジトリ: `real-{home,stats,workspaces,settings-*}-{light,dark}-{1024,1440}`、`real-base-branch-light-1440`、`real-task-{light,dark}-{1024,1440}`・`real-ws-{light,dark}-{1024,1440}`、`real-task-stopped-light-1440`・`real-task-merge-click-light-1440`・`real-ws-merge-click-light-1440`・`real-ws-ff-chosen-light-1440`・`real-ws-ff-refused-light-1440`・`real-task-conflict-light-1440`・`real-ws-conflict-light-1440`・`z-real-ws-conflict-editor-light`

確かめられなかったもの: 単価が分からないモデルの「—」＋小さい注記＋Settings への入口（設定なしでは作れない）、Claude の定額プランを選んだときの参考額（設定なしで選ぶ欄が無い）、main への Merge の後（見本・実リポジトリとも押していない）、実リポジトリで競合を直しきった後、Discard で止めた Agent の終了コードの扱い（Stats の件数）、押せない確定での ⌘↵（N191）、`[` の幅ごとの挙動、WebKit、Electron の実機、ハイコントラスト。
