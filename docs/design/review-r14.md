# Lineup 画面レビュー 第14回（デザイン部・2026-12-25）

**見本データへの影響（先に読む）**: 共有の見本サーバ（4330）は使っていない。4351・4352・4317 には触れていない。

| 何をしたか | 変わったこと | 今の状態 |
|---|---|---|
| 自分のサーバ 4361（見本データ）で全画面を撮影し、競合の Workspace で app.ts を開いた。`[` を3つの幅で押した。Tab を右の欄から30回押した | 何も保存していない | 撮影後にこのプロセスだけを止めた |
| 自分のサーバ 4362 で、router.ts を ⌘K「タスク側」→↵ で直して ⌘S、Stage、メッセージを書いて ⌘↵（app.ts が未解決なので確定は押せず、何も起きなかった）。app.ts を ⌘K「両方を使う」で直して ⌘S、Space で Stage、⌘↵ で merge commit `669c63d` | 4362 の一時の見本リポジトリだけが変わった | main への Merge・Discard は押していない。プロセスを止めた |
| 自分のサーバ 4363 で、停止の demo-05 の「完了にする」の確認と、demo-03 の Discard の確認を開いて Esc。demo-05 の workbench.config.json で中身を変えずに ⌘S | 確認は Esc で閉じた。保存は中身が変わらなかった | プロセスを止めた |

- 対象: main の `dd788d8`（「Merge 第5版W3b（r19・r13 の指摘）」。T1〜T6）。ソース・テスト・設定は変えていない。git の操作もしていない
- 見た画面: `WORKBENCH_DEV_NO_TOKEN=1 LINEUP_DEMO=1 PORT=436x npm run dev` で起動した自分のサーバ 3 つ（4361・4362・4363。起動 12/25 13:00 は最後のコミット 12:59 より後）。終わってから自分で起動したプロセスだけを止めた
- 幅と外観: 1024×700 と 1440×900（`[` の確認だけ 1280×800 も）、`colorScheme` で light / dark。細部は deviceScaleFactor 2 で切り抜き。playwright-core＋Chrome（channel chrome・headless。毎回 close）
- 見本の Workspace の ID（4361）: リポジトリ本体 `f1c58922e6ac`、競合 demo-01 `6279b8621880`、要対応 demo-02 `9ede94f6f14d`、入力待ち demo-03 `f483c80cd932`、作業中 demo-04 `9d9582354f0d`、停止 demo-05 `8bdab67a1836`（サーバごとに変わる）
- 正とするもの: 設計 v3（`docs/design/design-spec.md`）、前回 `review-r13.md`・`review-r12.md`、今回の仕様 `.harness/plans/plan-20261225-090951-9a40/spec.md`・報告 `report.md`。対応表は無いので、r13 の各項目を前回の手順で試して判定した
- 比べた相手: Linear・Raycast・Cursor・Vercel ダッシュボード・GitHub（ライトとダーク。2026-12 時点）。奥の画面は VS Code（Source Control・Merge Editor・競合の CodeLens「Accept Current Change | Accept Incoming Change | Accept Both Changes」）と GitHub Desktop（Summary／Description の Commit 欄、「All conflicts resolved」）
- 物差し: 第13回と同じ7観点・同じ配点。点は第13回の画像と並べて付けた
- 画像: `r14/`（119 枚）。素の画面は `{画面}-{light|dark}-{幅}.png`（16 画面＋Workspace 6 種 × 4 通り）、操作は `i-*`、拡大は `z-*`、保存・Commit をした自分のサーバ（4362・4363）のものは `i-iso-*`・`z-iso-*`
- 本物の LLM CLI は起動していない

## 総評: 86 点 / 100（前回 84 点から +2）

目標の 85 点に初めて届いた。上がったのは、前回止めた2つの S2 がどちらも画面の上で直ったこと。**印の行の札は `<<<<<<< HEAD` の字の後ろに続いて出て、字と重ならない**（N179。札 x 641–776、字は x 542–629）。**見本の demo-01 で、1 ファイル残りのうちは「Merge を確定する」が押せず、理由に残りのファイル名が出る。2 つとも直して確定すると、Workspace の「main へ Merge」が押せ、タスク画面は帯 1 本「解消済み · 競合を直しました。main へ Merge できます」と primary「もう一度 Merge」になる**（N180・N167・N109）。ほかに、merge の途中のタスク画面の帯「Workspace で競合を直しています（残り 2 ファイル）」と primary「Workspace を開く」（N171・N96）、印の行の赤い波線 0（N170）、塊のボタンの間 4px（N172）、⌘K の絞り込みで一致した競合のコマンドが先頭（N181）、同時実行の内訳の和 4＝表示 4（N182）、失敗したタスクの完了の確認が「失敗のまま残ります」と書く、が入った。

85 点を大きく超えなかったのは、**「main 側」の札が `>>>>>>> main` の行でなく、その下の空の 6 行目に出る**（N187。e2e は「重ならない」だけを測っていて、行の位置を見ていない）、**右の欄は今も上の案内と下の「競合」群に同じファイルが2回並び、Stage した router.ts は案内から消えて「Base との差 A 新規」に移り、もう一つを直すと「解決済み Stage」で戻ってくる**（N169 の残り・N188）、**解消した後もタスク画面の見出しは「停止」、左の欄は「入力待ち」の群**（N183 の残り）。

| 観点 | 配点 | 第1回 | 第2回 | 第3回 | 第4回 | 第5回 | 第6回 | 第7回 | 第8回 | 第9回 | 第10回 | 第11回 | 第12回 | 第13回 | 今回 | 差 | 理由（要点） |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 視覚の一貫性 | 15 | 7 | 9 | 9 | 10 | 11 | 12 | 11 | 11 | 12 | 12 | 12 | 12 | 12 | 12 | 0 | 札が印の字と重ならない（N179 直った）、塊のボタンの間 4px（N172 直った）、色の向きは Editor と右の欄で同じ値のまま。一方、「main 側」の札が下の空の行に出て、コードの行のように見える（N187・今回入った）。Settings › Agents の「未導入」は点線の丸のまま（N138） |
| 情報の優先順位 | 15 | 9 | 10 | 10 | 11 | 11 | 11 | 10 | 10 | 11 | 11 | 12 | 13 | 13 | 13 | 0 | Commit 欄の下の理由が「未解決・未 Stage が残っています: src/app.ts」と残りを名指しする（N175 の大半）。タスク画面の帯が途中・解消後とも1本。一方、案内と下の「競合」群の二重は残り（N169）、塊は札が別の行で1塊4行のまま（N185）、「main へ Merge」の箱は途中も畳まれない |
| 操作の分かりやすさと手数 | 15 | 6 | 9 | 10 | 11 | 11 | 11 | 11 | 12 | 13 | 13 | 13 | 13 | 14 | 14 | 0 | ⌘K で「タスク側」と打って ↵ で塊が直る（N181 直った）。見本で、直す→Stage→確定→main へ Merge まで行き止まり無く進む（N180 直った）。一方、Stage した router.ts が案内から消えて戻る（N188）、塊のボタンに Tab で届かない、Terminal から Tab で出られない（N186）。満点に届く所まで来ていない |
| 状態の見え方 | 15 | 6 | 8 | 10 | 10 | 11 | 11 | 9 | 9 | 10 | 11 | 12 | 12 | 11 | 13 | +2 | 未解決の判定が保存ごとに動き、確定の可否が git の状態と合う（N167・N180 直った）。確定後は Workspace・タスク画面とも「解消済み」と Merge へ（N109 直った）。一方、解消後の見出しは「停止」・左の欄は「入力待ち」（N183）、Workspace の見出しも「停止」、Stage 済みの router.ts に「解決済み」＋「Stage」のボタンが戻る（N188） |
| フィードバック | 10 | 5 | 6 | 6 | 7 | 7 | 7 | 6 | 7 | 7 | 7 | 8 | 8 | 8 | 8 | 0 | 確定できない理由に残りのファイル名、完了の確認が「失敗のまま残ります」。一方、merge を確定しても知らせは「Commit しました」（N189）、押せない確定で ⌘↵ を押しても何も出ない、変更の無い保存にも「保存しました」（N177） |
| キーボード・フォーカス・a11y | 15 | 7 | 8 | 8 | 9 | 10 | 10 | 10 | 11 | 12 | 13 | 13 | 13 | 14 | 14 | 0 | 印の行の波線 `.squiggly-error` 0（N170 の波線は直った）、⌘K の並び（N181）、`[` は 1200px 以上で潰れず 1024 は幕・Esc（保たれている）。一方、Tab が Terminal に入ると 19 回押しても「Terminal input」から出ない（N186）、塊の3つのボタンは Tab の順に入らない |
| 文言・仕上げ・幅 | 15 | 10 | 10 | 9 | 10 | 11 | 11 | 10 | 10 | 10 | 11 | 12 | 13 | 12 | 12 | 0 | 同時実行の title「4 / 6（作業中 1・入力待ち 1・要対応 1・競合 1）」で和が合う（N182 直った）、印の行が読める（N179）。一方、「main 側」の札の位置（N187）、「main へ Merge」の理由が直した router.ts も「競合が 2 ファイルに残っています」と数える（N190）、1024 の木は「workbench....」（N164）、Settings › Agents は「claude-ma…」（N162） |

テーマ別の印象（同じ物差しで）: **ダーク 85 点・ライト 86 点**（前回 83・84）。静止画の見た目: ライトの Tasks・⌘K・Settings・キー表・Stats は Linear・GitHub のライトに近い（84〜87 点、変化なし）。ダークの Diff は行番号の `+`・`−`・斜線・2段の地が残る（68 点前後。`task-done-failed-dark-1440`）。比べた相手との距離は、Linear・Raycast を 95、Vercel 92、GitHub 88、Cursor 85 として、Workspace の画面 78 点前後（前回 77）、Commit 欄は GitHub Desktop を 90 として 80 点前後（前回 76。確定の条件が git と合い、理由が名指しになった）、起動ダイアログは Cursor を 85 として 79 点前後（変化なし）、競合の画面は VS Code の Merge Editor・CodeLens を 90 として 77 点前後（前回 72。札の重なり・波線・確定後の戻りが直り、札の行と二重の一覧で下げた）。

## CEO が直させた所（崩れていないか・ライトとダーク）

| 項目 | ダーク | ライト | 確かめたこと（画像） |
|---|---|---|---|
| Agent を起動のダイアログ（Kbd・未導入・見出し） | 保たれている | 保たれている | 部品のコードに変更なし。残り: 頭文字の四角、モデルの初期値、モデルの一覧の ✓ |
| 1 行の Commit 欄 → 複数行 | 保たれている | 保たれている | 開いた直後から案内文2行。1024 は欄の幅いっぱい（`ws-conflict-light-1024`） |
| Markdown のプレビュー | 保たれている | 保たれている | CSS に変更なし（N108 は残る） |
| Stats の図の名前の重なり | 保たれている | 保たれている | `stats-light-1440`・`stats-dark-1440` で重なりなし |
| ダイアログの部品 | 保たれている | 保たれている | Discard・完了の確認とも 440px、初めのフォーカス「キャンセル Esc」、Esc で元のボタンへ戻る（`i-iso-complete-failed-confirm-light-1440`） |
| 奥の入力欄・部品（CEO 12/19） | 一部 | 一部 | 札が字に重ならず、ボタンの間 4px。一方、「main 側」の札が下の行（`z-ws-conflict-editor-*`）、塊のボタンに Tab で届かない |

## 開発側の報告と画面が食い違う所

| 報告の記述（report.md・spec.md） | 画面で確かめたこと | 画像 |
|---|---|---|
| T3「札が `<<<<<<< HEAD`・`>>>>>>> main` の字に重ならない」（e2e で矩形を測る） | 重ならないのは合っている。ただし「main 側」の札は `>>>>>>> main`（5 行目 top 190）でなく空の 6 行目（top 206）に出る。テストは矩形の重なりだけを見ていて、札が印と同じ行にあるかを見ていない（N187） | `z-ws-conflict-editor-light`・`z-ws-conflict-editor-dark` |
| T3「印の行の赤い波線を出さない」「ボタンの間隔 4px」「⌘K で一致した競合を先に」 | 3つとも合っている。`.squiggly-error` 0（6 秒後）、ボタン left 542–639・643–745・749–791（間 4px）、「タスク側」で先頭が「競合: タスク側を使う」 | `i-iso-conflict-cmdk-typed-light-1440` |
| T4「右の欄は 1 つの一覧」 | 入っていない。開いた直後は上の案内に src/app.ts・src/router.ts、下の「競合 2」に app.ts・router.ts（U 競合）が並ぶ（N169）。router.ts を Stage すると案内から消え「Base との差 router.ts A 新規」へ、app.ts を Stage すると案内に「src/router.ts 解決済み Stage」で戻る（N188） | `i-ws-conflict-open-light-1440`・`z-iso-conflict-stage1-light`・`z-iso-conflict-ready-light` |
| T4「未解決・未 Stage が 0 まで disabled、理由に残りのファイル名」「確定後は解消済みと main へ Merge」 | 合っている。router.ts だけ Stage・メッセージありで確定は disabled、理由「未解決・未 Stage が残っています: src/app.ts」。確定後 MERGE_HEAD なし、「main へ Merge」が押せる | `z-iso-conflict-stage1-light`・`i-iso-conflict-committed-light-1440` |
| T5「同時実行の数と内訳を同じ関数・同じ状態から」 | 合っている。「同時実行 4 / 6（作業中 1・入力待ち 1・要対応 1・競合 1）」 | `home-light-1440`（title は測った値） |
| T5「完了にするときの確認で落ちたことに触れる」 | 合っている。「失敗したタスクを変更なしで完了にしますか」「完了にしても実績は失敗のまま残ります」 | `i-iso-complete-failed-confirm-light-1440` |
| T6「merge の途中と解消後の帯と primary を D5 のとおり」 | 帯と primary は合っている。D5 の「左の欄の群を見出しと同じ状態に」は入っていない。解消後の見出しは「停止」、左の欄は「入力待ち」の群（N183） | `task-conflict-light-1440`・`i-iso-task-conflict-resolved-light-1440` |

## 第13回の上位10件と N 番号の判定

判定（下の表の 30 行）: **直った 10行**（うち前回直ったものが保たれている 3行）／**一部 4行**／**残った 14行**／確かめられず 2行。

| # | 指摘 | 判定 | 今の状態・残っていること |
|---|---|---|---|
| N179 | Editor の印の行の札が字に重なる | 直った | 札は字の後ろ（x 641 から）。ただし「main 側」の札は下の空の行に出る（N187） |
| N180 | 見本の競合で未解決の判定が動かず、確定後に競合へ戻る | 直った | 保存ごとに残りが減り、確定後は Workspace「main へ Merge」が押せ、タスク画面は「解消済み」 |
| N167 | 未解決が残っても確定が押せる・Stage しても上の行が変わらない | 一部 | 確定は disabled になった。Stage した app.ts は「Stage 済み」の札。router.ts は Stage 後に案内から消え、のちに「解決済み Stage」で戻る（N188） |
| N169 | 競合のファイルが2回並ぶ | 残った | 案内と下の「競合」群の二重（開いた直後・1 つ直した後とも） |
| N175 | 印が残っているのに「メッセージを書くと確定できます」・Merge の名前のボタンが2つ | 一部 | 理由は「未解決・未 Stage が残っています: …」になった。「Merge を確定する」と「main へ Merge」は今も縦に2つ |
| N185 | 右の欄の塊が1塊4行 | 残った | 札が1行ずつ取る。1024・700 では router.ts の塊が途中で切れる（`ws-conflict-light-1024`） |
| N170 | Editor の中から ⌘K・Tab・波線 | 一部 | 波線 0・⌘K は直った。塊の3つのボタンは Tab の順に入らない |
| N172 | 塊のボタンの間 0px | 直った | 間 4px |
| N181 | ⌘K で打って ↵ が New task を開く | 直った | 一致した競合のコマンドが先頭・選ばれた状態。↵ で塊が直る |
| N186 | Tab で Terminal に入ると出られない | 残った | 右の欄から 12 回目で「Terminal input」に入り、残り 19 回出ない |
| N171・N96 | タスク画面が merge の途中を知らない | 直った | 帯「Workspace で競合を直しています（残り 2 ファイル）」・primary「Workspace を開く」・「もう一度 Merge」は disabled |
| N109 | 解消済みで帯が2段 | 直った | 帯1本「解消済み · 競合を直しました。main へ Merge できます」・primary「もう一度 Merge」 |
| N183 | 解消後の見出し「停止」・左の欄「入力待ち」・primary「起動し直す」 | 一部 | primary は直った。見出し「停止」と左の欄「入力待ち」は残る |
| N182 | 同時実行の内訳の和 | 直った | 和 4＝表示 4 |
| N103 | 素の diff の欄 | 残った | 今回の範囲外（D7）。該当のコードに変更なし |
| N82 | 要対応の文の重なり | 残った | 見出しの下の1行と帯（`task-attention-dark-1440`） |
| N129 | 削除の行があるのに「A 新規」 | 残った | settings.ts「A 新規 +23 −5」。解消後の app.ts も「A 新規」 |
| L8・N85 | 区切りボタンが3つの形 | 残った | 変更なし |
| N138 | 「未導入」が2つの見た目 | 残った | Settings › Agents は点線の丸（`settings-agents-dark-1440`） |
| N101・N127・N141 | 起動のモデルの初期値・一覧の ✓ | 残った | コードに変更なし |
| N164 | 1024 の木 160px | 残った | 「workbench....」（`ws-conflict-light-1024`） |
| N162 | Settings › Agents のモデルの列が切れる | 残った | 「定額: claude-ma…」 |
| N174 | 下書きの本文 | 確かめられず | 普通のファイルを Stage する手順は今回も組んでいない |
| N176・N177 | 空の文が欄の左下・変更の無い保存に「保存しました」 | 残った | `task-conflict-light-1440`・中身を変えない ⌘S で「保存しました」 |
| N184 | 1200px 以上で `[` は何も起きない | 残った | 1440・1280 で `[` の前後とも `main` 1200・1040px |
| N83・L3・L4・L10・N92 | ダークの Diff・Terminal の先頭の記号 | 残った | `task-done-failed-dark-1440`・全 Workspace の Terminal 1 |
| N166 | 1200px 以上の `[` で画面が潰れる | 直った（保たれている） | 3 幅で前回と同じ値 |
| N168 | 右の欄と Editor で色が逆 | 直った（保たれている） | 同じ値（下の「数えたもの」） |
| N53・N163・E4 | 停止の帯・失敗を完了にしない | 直った（保たれている） | 帯1本＋最後の出力、primary「起動し直す」、完了の確認が失敗に触れる |
| N120 | 塊の取り消しの文に行の範囲 | 確かめられず | 取り消しの確認は出していない |

## 新しい指摘

番号は前回から続けて N187〜。重さ: **S1** 使えない・誤解させる／**S2** プロの水準を明らかに下回る／**S3** 目に付く仕上げの粗さ／**S4** 細部。

### S2

**N187. 「main 側」の札が `>>>>>>> main` の行でなく、下の空の行に出る（今回入った）**
- 再現: 競合の Workspace で app.ts を開く。5 行目 `>>>>>>> main`（top 190–204）の後ろでなく、6 行目（ファイル末尾の空の行。top 206–224・x 554）に「main 側」の札が出る。ライト・ダークとも（`z-ws-conflict-editor-light`・`z-ws-conflict-editor-dark`）。上の「タスク側（このブランチ）」は 1 行目の字の後ろに正しく出る
- 何が悪いか: 札がコードの行のように見え、「6 行目に何か書いてある」と読める。塊の終わりの位置が1行ずれて見え、競合の画面の要の「どこまでが main 側か」がまた曖昧になった。T3 の e2e は札と字の矩形が重ならないことだけを測っており、この形でも通る
- 直し方: 終わりの印の装飾の range を `endColumn: maxColumn`（`model.getLineMaxColumn(b.end)`）にし、`isWholeLine` の装飾と札の装飾を分ける（札は `isWholeLine` なしの1文字幅の range に `after`）。e2e: 札の矩形の top が、同じ印の行の `.view-line` の top と等しい
- 優先度: 最優先

### S3

**N188. Stage した解決済みのファイルが案内から消え、別の群に移り、また戻る** — 4362 で router.ts を直して Stage すると、上の案内から router.ts が消え、下に「Base との差 router.ts A 新規」が出る（`z-iso-conflict-stage1-light`）。続けて app.ts を直して Stage すると、案内に「src/router.ts 解決済み Stage」がボタン付きで戻り、git では Stage 済み（HEAD と同じ中身）なのに Stage を促す（`z-iso-conflict-ready-light`）。案内の文も「2 ファイルとも直しました。Stage して Commit すると…」で、1つは Stage 済み。GitHub Desktop は merge の途中、競合だったファイルを最後まで同じ1つの一覧に「Resolved」で残す。案内の行は git の index に MERGE_HEAD と違う中身があるか（`git diff --cached --name-only` に無くても `git ls-files -u` から消えたら Stage 済み）で「Stage 済み ✓」にし、ボタンを消す。下の群には出さない
**N189. 解消した後も見出しは「停止」、左の欄は「入力待ち」、知らせは「Commit しました」** — `i-iso-task-conflict-resolved-light-1440`・`i-iso-conflict-committed-light-1440`。帯と primary は「解消済み」「もう一度 Merge」なのに、見出しの状態・左の欄の群・Workspace の見出しが別のことを言う。merge commit の知らせは「Merge を確定しました。main へ Merge できます」に、見出しと左の欄は「解消済み」（または Merge を待つ群）にそろえる
**N190. 「main へ Merge」の理由が、直したが未 Stage のファイルも「競合が残っています」と数える** — router.ts を直して保存した直後、Commit 欄の下は「未解決・未 Stage が残っています: src/app.ts・src/router.ts」、Merge の箱は「競合が 2 ファイルに残っています（app.ts・router.ts）」（`z-iso-conflict-saved1-light`）。未解決と未 Stage を分けて「未解決 1（app.ts）・未 Stage 1（router.ts）」と書く。merge の途中は Merge の箱を畳み、理由は Commit 欄の1か所だけに（N175 の残り）

### S4

**N191. 押せない「Merge を確定する」で ⌘↵ を押しても何も出ない** — `i-iso-commit-unresolved-light-1440`。前回は断りのダイアログが出た。今回は無反応。理由の行を一瞬強調するか、トーストで「src/app.ts が未解決です」と返す
**N192. 未解決のファイルにも下の「競合」群に Stage のチェックがある** — 開いた直後、Tab で「src/app.ts を Stage」に届く（印が残る app.ts）。押すと印の入ったファイルを Stage できてしまうおそれ（押してはいない）。N169 で下の群を消せば一緒に消える

## 画面ごとの「道具として足りるか」（VS Code・GitHub Desktop と比べて）

| 画面 | 足りる所 | 足りない所 | 判定 |
|---|---|---|---|
| Workspace（ファイル・Editor・Terminal） | 木・タブ・⌘P・⌘⇧F・分割・Terminal の追加・保存していないタブの3つの確認・1024 の重ねた左の欄・1200px 以上の `[` で壊れない | 素の diff の欄（N103）、1024 の木 160px（N164）、Terminal から Tab で出られない（N186） | VS Code の7割ほど |
| Commit メッセージ欄 | 複数行・案内文・⌘↵・merge の途中は「Merge を確定する」・未解決が残る間は disabled で残りを名指し | 未解決と未 Stage を分けない（N190）、⌘↵ が無反応（N191） | GitHub Desktop に近い |
| 競合の画面と Diff | 本物の merge の途中・塊の上に3つ（間 4px）・札が字に重ならない・波線なし・Editor の中から ⌘K・マウス無しで merge commit から main へ Merge まで | 「main 側」の札の行（N187）、二重の一覧と消えて戻る行（N169・N188）、塊のボタンに Tab で届かない | VS Code の Merge Editor の8割台半ば |
| タスク画面 | 途中の帯・解消後の帯が1本、primary が次にすること | 見出しと左の欄の状態（N189）、要対応の言い直し（N82） | Linear の課題画面に近い |
| Merge・Discard・取り消し・停止・完了・タブの確認 | 問いの見出し・初めはキャンセル・Esc で元へ戻る・失敗を完了にするときの一文 | 取り消しの行の範囲（N120） | GitHub Desktop と同じ水準 |
| Agent を起動 | 起動先の1行・未導入は灰色の札・選んだ Agent に ✓ | 頭文字の四角、モデルの初期値（N127）、モデルの一覧に ✓ 無し（N141） | Cursor の Agent の起動に近い |
| `?` のキー表・Settings › キー | 同じ表の部品・Kbd 1つの形 | `[` が 1200px 以上で効かない（N184） | 足りる |
| ⌘K | 操作とタスクの2群・Editor の中からも開く・一致したコマンドが先頭 | — | Linear の作法に届いた |
| Settings | 区分・導入手順・使える→未導入の順 | モデルの列が切れる（N162）、未導入の2つの見た目（N138） | 足りる |
| Stats | 費用の合計・API 換算・図の幅と縦軸 | — | 足りる |

## 直す順番（上位10件）

1. **N187 「main 側」の札の行**（終わりの印の札を `isWholeLine` の装飾から分け、印の行の末尾に出す。e2e: 札の top＝同じ印の行の `.view-line` の top。開始の札も同じ検査を足す）— `r14/z-ws-conflict-editor-light.png`・`r14/z-ws-conflict-editor-dark.png`
2. **N169・N188・N192 右の欄の1つの一覧**（merge の途中は下の「競合」群を出さず、案内の行を最後まで残して札を「未解決 n 塊／解決済み／Stage 済み ✓」に。Stage 済みはボタンを消す。e2e: 見本の demo-01 で router.ts を Stage → 案内に「Stage 済み」で残り、「Base との差」に出ない）— `r14/z-iso-conflict-stage1-light.png`・`r14/z-iso-conflict-ready-light.png`
3. **N189・N183 解消後の見出し・左の欄・知らせ**（見出しと左の欄を帯と同じ「解消済み」に、merge commit の知らせを「Merge を確定しました」に）— `r14/i-iso-task-conflict-resolved-light-1440.png`・`r14/i-iso-conflict-committed-light-1440.png`
4. **N190・N175・N191 確定の理由を1か所に**（未解決と未 Stage を分けて書く、途中は「main へ Merge」の箱を畳む、押せない ⌘↵ に返事）— `r14/z-iso-conflict-saved1-light.png`
5. **N185 塊の札を `pre` の左へ**（1塊2行。1024・700 で2つ目の塊まで見える）— `r14/ws-conflict-light-1024.png`
6. **N170 の残り・N186 キーボード**（塊の3つのボタンを Tab の順に入れるか、Editor の中で ⌥↓ などで塊を移る。Terminal から出るキー〔Esc か ⌃⇧M〕と案内）— `r14/i-ws-conflict-open-light-1440.png`
7. **N103 素の diff の欄**（差分タブの塊の上に Stage・取り消すを競合と同じ横一列で）— `r12/i-iso-commit-draft-light-1440.png`
8. **N82・N129 タスク画面の言い直しと札**（要対応は帯だけに。削除の行があるファイル・main にあるファイルは「M 変更」）— `r14/task-attention-dark-1440.png`・`r14/i-iso-task-conflict-resolved-light-1440.png`
9. **L8・N85・N138・N101・N141・N164・N162・N176・N177・N184 部品と幅と言葉の残り**（区切りボタンを1つの形に、未導入の札を1つに、起動のモデルの初期値と ✓、1024 の木 184px か title、モデル表記は2行、空の文は欄の上に、変更の無い保存はトーストなし、1200px 以上の `[` の扱い）— `r14/settings-agents-dark-1440.png`・`r14/ws-conflict-light-1024.png`
10. **N83・L3・L4・L10・N92 ダークの Diff と Terminal**（`+`・`−` を本文の左の細い列へ、地を1段に、斜線をやめる、Terminal の先頭の反転した記号を消す）— `r14/task-done-failed-dark-1440.png`・`r14/ws-conflict-dark-1440.png`

## 数えたもの・測った値

- 横スクロール: 1024・1440 × ライト・ダークの 16 画面と Workspace 6 種（88 枚）で 0
- `data-theme` が OS の設定どおり: 88 枚すべて一致
- console error・pageerror: 88 枚の撮影で 0。操作の中でも 0
- `[`（4361）: 1440 は前後とも `main` 1200・Editor 660、1280 は 1040・500、`.side-open` なし。1024 は `[` で左の欄 240・幕 `block`、Esc で 72 に戻る
- 競合の Workspace（4361・app.ts、6 秒待った後）: ボタン 3（top 92・bottom 116・left 542–639／643–745／749–791・間 4px）、`.squiggly-error` 0。札「タスク側（このブランチ）」x 641–776・top 118（1 行目の字 x 542–629・top 118）。札「main 側」x 554–629・top 206–224（5 行目 `>>>>>>> main` は top 190–204、6 行目は空で top 206）
- 色（Editor と右の欄で同じ）: ライト タスク側 `rgba(31,150,85,.16)`・main 側 `rgba(30,100,210,.14)`・印の行 `rgba(90,95,105,.2)`。ダーク `rgba(63,160,120,.14)`・`rgba(80,140,230,.18)`・`rgba(128,128,128,.22)`
- ⌘K（Editor にカーソル）: 先頭3つ「競合: main 側を使う／タスク側を使う／両方を使う」。「タスク側」と打つと先頭「競合: タスク側を使う」（選ばれた状態）、2番目「「タスク側」で開始」。↵ で塊が直り、ダイアログは開かない
- 競合を直す流れ（4362）: router.ts を直して保存 → git `AA` 2件、案内「src/app.ts 未解決 1 塊」「src/router.ts 解決済み Stage」、下「競合 1 app.ts」、確定 disabled・理由「未解決・未 Stage が残っています: src/app.ts・src/router.ts」、Merge の箱「競合が 2 ファイルに残っています（app.ts・router.ts）」。router.ts を Stage → git `AA src/app.ts` だけ、案内から router.ts が消え「Base との差 1 router.ts A 新規」。メッセージを書いても確定 disabled・理由「…: src/app.ts」、⌘↵ で何も起きない。app.ts を直して保存 → 案内「src/app.ts 解決済み Stage」、Merge の箱「Merge を確定する（Commit）と押せます」。Space で Stage → git `M  src/app.ts`、案内「src/router.ts 解決済み Stage」「src/app.ts Stage 済み」。メッセージで確定が押せ、⌘↵ で merge commit `669c63d`・MERGE_HEAD なし、知らせ「Commit しました」、「main へ Merge」押せる。タスク画面: 見出し「停止」、帯「解消済み · 競合を直しました。main へ Merge できます」、primary「もう一度 Merge」、左の欄「入力待ち 2」に本タスク
- Tab（右の欄から）: 「src/router.ts」→「src/app.ts を Stage」→「app.ts」→「src/router.ts を Stage」→「router.ts」→「Commit メッセージ」→「下書き」→「Terminal 1」→「Terminal を閉じる」→「Terminal を追加」→「Agent を起動」→「Terminal input」で残り 19 回止まる。塊のボタンは順に入らない
- 同時実行の title（4361）: 「同時実行 4 / 6（作業中 1・入力待ち 1・要対応 1・競合 1）」。API の status は active 5・conflict 1・completed 52・discarded 2
- 確認ダイアログ（4363）: 完了 440px「失敗したタスクを変更なしで完了にしますか」、Discard 440px、ともに初めのフォーカス「キャンセル Esc」、Esc の後は元のボタンへ
- トースト: 変更の無い ⌘S でも「保存しました」

## 撮った画像（`r14/`）

- 素の画面（`-light-`・`-dark-` × `1024`・`1440`）: `home`・`task-attention`（demo-02）・`task-waiting`（demo-03）・`task-working`（demo-04）・`task-stopped`（demo-05）・`task-conflict`（demo-01）・`task-done`（demo-06）・`task-done-failed`（demo-08）・`task-discarded`（demo-10）・`stats`・`workspaces`・`settings-{general,agents,tasks,config,keys}`・`ws-{task,main,conflict,stopped,attention,working}`
- 競合（4361）: `i-ws-conflict-open-{light,dark}-1440`、拡大 `z-ws-conflict-editor-{light,dark}`・`z-ws-conflict-panel-{light,dark}`
- 競合を直す・Stage・確定（4362）: `i-iso-conflict-cmdk-light-1440`・`i-iso-conflict-cmdk-typed-light-1440`・`i-iso-conflict-cmdk-enter-light-1440`・`i-iso-conflict-saved1-light-1440`・`z-iso-conflict-saved1-light`・`i-iso-conflict-stage1-light-1440`・`z-iso-conflict-stage1-light`・`i-iso-commit-unresolved-light-1440`（押せない ⌘↵ の後）・`i-iso-conflict-saved2-light-1440`・`z-iso-conflict-saved2-light`・`i-iso-conflict-ready-light-1440`・`z-iso-conflict-ready-light`・`i-iso-conflict-committed-light-1440`・`i-iso-task-conflict-resolved-light-1440`
- 確認・保存（4363）: `i-iso-complete-failed-confirm-light-1440`・`i-iso-save-toast-light-1440`
- `[`: `i-side-bracket-{home,task,ws}-light-{1024,1280,1440}`

確かめられなかったもの: main への Merge の後（押していない）、確認5種×4通りの全部（今回は Discard と完了の2通り）、下書きの本文（N174）と素の diff の欄（N103）の画面、塊の取り消しの確認（N120）、下の「競合」群のチェックで未解決のファイルを Stage したときの挙動（N192。押していない）、`conflictFixing` が立つ本物の手順（「Base を取り込んで直す」から始める競合）、Workspace の Merge が断られたときの知らせ（T2）、Settings › Agents の「不明」の title（見本に該当なし）、実データの未導入・承認待ち、初回（使える Agent が0）の画面、WebKit、Electron の実機、ハイコントラスト（`prefers-contrast: more`）。
