# Lineup 画面レビュー 第13回（デザイン部・2026-12-24）

**見本データへの影響（先に読む）**: 共有の見本サーバ（4330）は動いていなかったので使っていない。4351・4352・4317 には触れていない。

| 何をしたか | 変わったこと | 今の状態 |
|---|---|---|
| 自分のサーバ 4361（見本データ）で全画面を撮影し、競合の Workspace で app.ts・router.ts を開いた。`[` を3つの幅で押した | 何も保存していない | 撮影後にこのプロセスだけを止めた |
| 自分のサーバ 4362 で、router.ts を ⌘K「競合: タスク側を使う」、app.ts を ⌘K「競合: 両方を使う」で直して ⌘S、Stage、Commit 欄に「Merge main into demo-01」と書いて ⌘↵（1回目は app.ts が未解決のまま押せたので押し、断られた。2回目は両方 Stage 後で merge commit `baebf1a` ができた）。その後「Base を取り込んで直す」を押した | 4362 の一時の見本リポジトリだけが変わった | main への Merge・Discard は押していない。プロセスを止めた |
| 自分のサーバ 4363 で、Discard の確認を開いて Esc、demo-05 の workbench.config.json で ⌘S を2回 | 確認は Esc で閉じた。保存は中身が変わらなかった | プロセスを止めた |

- 対象: main の `f5ce9d5`（「Merge 第5版W3a（W2-2・W4・W5）」。T1〜T6）。ソース・テスト・設定は変えていない。git の操作もしていない
- 見た画面: `WORKBENCH_DEV_NO_TOKEN=1 LINEUP_DEMO=1 PORT=436x npm run dev` で起動した自分のサーバ 3 つ（4361・4362・4363。起動 12/24 20:06 は最後のコミットより後）。終わってから自分で起動したプロセスだけを止めた
- 幅と外観: 1024×700 と 1440×900（`[` の確認だけ 1280×800 も）、`colorScheme` で light / dark。細部は deviceScaleFactor 2 で切り抜き。playwright-core＋Chrome（channel chrome・headless。毎回 close）
- 見本の Workspace の ID（4361）: リポジトリ本体 `8a78c692ea53`、競合 demo-01 `e13b0d92fe5e`、要対応 demo-02 `e7d221cf96c6`、入力待ち demo-03 `12c5c72599e4`、作業中 demo-04 `c26cf368fa28`、停止 demo-05 `ab9ab79ac92c`（サーバごとに変わる）
- 正とするもの: 設計 v3（`docs/design/design-spec.md`）、前回 `review-r12.md`、今回の仕様 `.harness/plans/plan-20261224-141911-81e3/spec.md`・報告 `report.md`。対応表（r12-fixes）は無いので、r12 の各項目を前回の手順で試して判定した
- 比べた相手: Linear・Raycast・Cursor・Vercel ダッシュボード・GitHub（ライトとダーク。2026-12 時点）。奥の画面は VS Code（Source Control・Merge Editor・競合の CodeLens「Accept Current Change | Accept Incoming Change | Accept Both Changes」）と GitHub Desktop（Summary／Description の Commit 欄、「All conflicts resolved」）
- 物差し: 第12回と同じ7観点・同じ配点。点は第12回の画像と並べて付けた
- 画像: `r13/`（120 枚）。素の画面は `{画面}-{light|dark}-{幅}.png`（16 画面＋Workspace 6 種 × 4 通り）、操作は `i-*`、拡大は `z-*`、保存・Commit をした自分のサーバ（4362・4363）のものは `i-iso-*`・`z-iso-*`
- 本物の LLM CLI は起動していない

## 総評: 84 点 / 100（前回 84 点から ±0）

目標の 85 点に今回も 1 点届かない。上がったのは「1200px 以上で `[` を押しても画面が潰れない」（N166。1440・1280 で `main` 1200・1040px のまま、Editor 660・500px のまま）、「Editor の中から ⌘K でパレットが開き、↓↵ で塊が直る」（N170 の大半）、「右の欄と Editor の色の向きがそろった」（N168。タスク側は緑・main 側は青、ライト・ダークとも同じ値）、「`=======` を塗らない・印の行は灰色」、「1 ファイルを直しました」の言い方、「停止のタスクの primary が『起動し直す』」。止めたのは、**Editor の印の行に付けた札（「タスク側（このブランチ）」「main 側」）が `<<<<<<< HEAD`・`>>>>>>> main` の字の上に重なって、どちらも読めない**（N179。今回入った後退）と、**app.ts が未解決のままでもメッセージを書けば「Merge を確定する」が primary で押せる・Stage しても右の欄の上の行は「解決済み Stage」のまま**（N167 が残った）、**見本の競合では1つ直しても Merge の理由が「競合が 2 ファイルに残っています（router.ts・app.ts）」のまま、確定した後に Workspace が「Base を取り込んで直す」、タスク画面が「もう一度 Merge」押せない、に戻る**（N180）。キーボードと幅の後退は直ったが、競合の画面は「見た目の新しい崩れ」と「最後の2歩の状態の食い違い」で相殺された。

| 観点 | 配点 | 第1回 | 第2回 | 第3回 | 第4回 | 第5回 | 第6回 | 第7回 | 第8回 | 第9回 | 第10回 | 第11回 | 第12回 | 今回 | 差 | 理由（要点） |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 視覚の一貫性 | 15 | 7 | 9 | 9 | 10 | 11 | 12 | 11 | 11 | 12 | 12 | 12 | 12 | 12 | 0 | 競合の色が Editor と右の欄で同じ変数（`--conflict-task-bg`・`--conflict-main-bg`）になり、右の欄の塊に字の札「タスク側」「main 側」（N168 直った）。一方、Editor の札が印の字に重なる（N179）、塊のボタンどうしの間は今も 0px（N172）、Settings › Agents の「未導入」は点線の丸のまま（N138） |
| 情報の優先順位 | 15 | 9 | 10 | 10 | 11 | 11 | 11 | 10 | 10 | 11 | 11 | 12 | 13 | 13 | 0 | 直したファイルは「競合」の群から抜けて「未 Stage」「Stage 済み」の群に「M 変更」で移る。一方、同じファイルが上の案内（解決済み Stage）と下の群（M 変更／Base との差の「U 競合」）に2回並ぶのは残る（N169）。右の欄の塊は札が別の行になり1塊4行に伸びた（N185）。要対応の言い直し（N82）も残る |
| 操作の分かりやすさと手数 | 15 | 6 | 9 | 10 | 11 | 11 | 11 | 11 | 12 | 13 | 13 | 13 | 13 | 14 | +1 | `[` で画面が潰れない（N166 直った）。⌘P→塊にカーソル→⌘K→↓↵→⌘S→Tab で Stage→⌘↵ と、マウス無しで merge commit まで進めた。一方、⌘K で「タスク側」と打って ↵ を押すと New task の浮く入力欄が開く（N181）、確定が早く押せてしまう（N167） |
| 状態の見え方 | 15 | 6 | 8 | 10 | 10 | 11 | 11 | 9 | 9 | 10 | 11 | 12 | 12 | 11 | −1 | Stage すると下の群は「Stage 済み ✓」になる（N167 の一部）。一方、上の案内は Stage 後も「解決済み」＋「Stage」のボタン、未解決の app.ts があっても確定が押せる（N167）。見本の競合では未解決の判定が保存時の一覧のまま動かず、確定した後は Workspace もタスク画面も「競合」に戻る（N180。今回の手順で初めて見えた）。解消後のタスク画面は見出し「停止」・左の欄「入力待ち」で食い違う（N183） |
| フィードバック | 10 | 5 | 6 | 6 | 7 | 7 | 7 | 6 | 7 | 7 | 7 | 8 | 8 | 8 | 0 | 未解決のまま ⌘↵ を押すと「Commit できません」のダイアログで止まり、壊れた commit はできない。一方、そのダイアログは直した router.ts も「競合マーカーが残っています」と挙げる（N180）、変更の無い保存にも「保存しました」（N177） |
| キーボード・フォーカス・a11y | 15 | 7 | 8 | 8 | 9 | 10 | 10 | 10 | 11 | 12 | 13 | 13 | 13 | 14 | +1 | Editor の中の ⌘K がパレットを開く（`addCommand` で割り当て直し）。Tab で「src/router.ts を Stage」「src/app.ts を Stage」・Commit 欄・下書きに届く。1024 の重ねた左の欄は今も幕・Esc で閉じる。一方、印の行の赤い波線は今も 3 本（`.squiggly-error` 3。6 秒待っても消えない）、Tab が Terminal に入ると出られない（N186） |
| 文言・仕上げ・幅 | 15 | 10 | 10 | 9 | 10 | 11 | 11 | 10 | 10 | 10 | 11 | 12 | 13 | 12 | −1 | 「1 ファイルを直しました」「競合のファイルはありません」は自然になった。一方、Editor の印の行が字の重なりで読めない（N179）、同時実行の title の内訳の和 3 が表示の 4 と合わない（N182）、1024 の木は今も「workbench....」（N164）、Settings › Agents は「claude-ma…」（N162） |

テーマ別の印象（同じ物差しで）: **ダーク 83 点・ライト 84 点**（前回と同じ）。静止画の見た目: ライトの Tasks・⌘K・Settings・キー表・Stats は Linear・GitHub のライトに近い（84〜87 点、変化なし）。ダークの Diff は行番号の `+`・`−`・斜線・2段の地が残る（68 点前後。`task-done-failed-dark-1440`）。比べた相手との距離は、Linear・Raycast を 95、Vercel 92、GitHub 88、Cursor 85 として、Workspace の画面 77 点前後（前回 76。`[` が直った）、Commit 欄は GitHub Desktop を 90 として 76 点前後（前回 77。確定の条件が甘いまま、拒否の文が違うファイルを挙げる）、起動ダイアログは Cursor を 85 として 79 点前後（変化なし）、競合の画面は VS Code の Merge Editor・CodeLens を 90 として 72 点前後（前回 72。色の向きとキーボードで上げ、印の行の重なりと確定後の戻りで下げた）。

## CEO が直させた所（崩れていないか・ライトとダーク）

| 項目 | ダーク | ライト | 確かめたこと（画像） |
|---|---|---|---|
| Agent を起動のダイアログ（Kbd・未導入・見出し） | 保たれている | 保たれている | 部品のコードに変更なし（`LaunchDialog` は差分なし）。残り: 頭文字の四角、モデルの初期値、モデルの一覧の ✓ |
| 1 行の Commit 欄 → 複数行 | 保たれている | 保たれている | 開いた直後から案内文2行。1024 は欄の幅いっぱい（`ws-conflict-light-1024`） |
| Markdown のプレビュー | 保たれている | 保たれている | CSS に変更なし（N108 は残る） |
| Stats の図の名前の重なり | 保たれている | 保たれている | `stats-light-1440`・`stats-dark-1440` で重なりなし |
| ダイアログの部品 | 保たれている | 保たれている | Discard の確認 440px・初めはキャンセル・Esc で Discard へ戻る。「Commit できません」も同じ部品で「戻る Esc」（`i-iso-commit-unresolved-light-1440`） |
| 奥の入力欄・部品（CEO 12/19） | 一部 | 一部 | 右の欄の塊に字の札が付いた。一方、Editor の札は印の字に重なる（`z-ws-conflict-editor-*`）、塊のボタンの間 0px |

## 開発側の報告と画面が食い違う所

| 報告の記述（report.md・spec.md） | 画面で確かめたこと | 画像 |
|---|---|---|
| T2「1200px 以上での `[` の挙動を直す」 | 直った。1440・1280 の Tasks・タスク画面・Workspace で `[` の前後とも `main` 1200・1040px、`.side-open` 付かず。1024 は従来どおり幕・Esc で閉じる。ただし 1200px 以上では何も起きない（キー表には載る。N184） | `i-side-bracket-{home,task,ws}-light-{1024,1280,1440}` |
| T3「『解決済み』と『U 競合』の二重表示をなくす」 | 直したファイルが「競合」群から抜け「M 変更」になった。一方、上の案内の行は残り（「解決済み」＋「Stage」）、Stage の後もボタンが残る。Stage 済みで HEAD と同じ中身の router.ts は「Base との差」の群に「U 競合」で出る（二重は形を変えて残る） | `z-iso-conflict-saved1-light`・`z-iso-conflict-stage1-light`・`z-iso-conflict-ready-light` |
| T3「Stage・確定の状態表示を直す」（r12 D2 の「未解決が0になるまで確定を disabled」） | 入っていない。app.ts が `AA` のままメッセージを書くと「Merge を確定する ⌘↵」が primary で押せる。押すとダイアログで断られる（壊れた commit にはならない） | `z-iso-conflict-stage1-light`・`i-iso-commit-unresolved-light-1440` |
| T5「競合の色・札・間を r12 D3 に揃える」 | 色の向き・右の欄の札・`=======` を塗らない・view zone 32px は入った。Editor の札は `::after` を行の地の div に付けたため、行の字の上（x 542 から）に描かれて印の字と重なる（N179）。ボタンどうしは今も left 542–639・639–741 で間 0px | `z-ws-conflict-editor-light`・`z-ws-conflict-editor-dark` |
| T6「マウスを使わずに競合の解決まで操作できる」・N170「波線を消す」 | ⌘K は Editor の中から開き、↓↵ で塊が直る。⌘S・Tab で Stage・⌘↵ まで届いた。一方、`.squiggly-error` は 3 のまま（`silenceConflictMarkers` が効いていない）、文字で絞り込んで ↵ だと New task が開く（N181） | `i-iso-conflict-cmdk-light-1440`・`i-iso-conflict-cmdk-typed-light-1440`・`i-iso-conflict-cmdk-enter-light-1440` |
| T1「同時実行の title に競合を含め、合計を表示数と一致させる」 | title は「同時実行 4 / 6（作業中 1・入力待ち 1・要対応 1・競合 0）」で、和 3 が 4 と合わない（4361・4363 とも。左の欄に「競合」のタスクが1件ある） | `home-light-1440`（title は測った値） |
| T1「失敗したタスクを完了にしない」 | 停止（終了コード 1）の demo-05 は primary「起動し直す」、「完了にする」は secondary に（`task-stopped-light-1440`）。合っている | `task-stopped-{light,dark}-1440` |

## 第12回の上位10件と N 番号の判定

判定（下の表の 30 行）: **直った 6行**（うち前回直ったものが保たれている 2行）／**一部 5行**／**残った 17行**／確かめられず 2行。

| # | 指摘 | 判定 | 今の状態・残っていること |
|---|---|---|---|
| N166 | 1200px 以上の `[` で画面が潰れる | 直った | 上の表（T2）。1200px 以上で `[` が何もしないことは N184 |
| N167 | Stage を押しても変わらない・未解決が残っても確定が押せる | 一部 | Stage で下の群は「Stage 済み ✓」に移る。上の案内は「解決済み Stage」のまま、app.ts が `AA` でも確定が primary で押せる（断られる） |
| N169 | 競合のファイルが2回並び食い違う | 残った | 形が変わった。上の案内に「src/router.ts 解決済み Stage」、下に「router.ts M 変更」（未 Stage）か「router.ts U 競合」（Base との差） |
| N175 | 印が残っているのに「メッセージを書くと Merge を確定できます」・Merge の名前のボタンが2つ | 残った | 印が残る間も同じ文。「Merge を確定する」と「main へ Merge」が縦に並ぶ |
| N168 | 右の欄と Editor で色が逆 | 直った | ライト タスク側 `rgb(31 150 85 / .16)`・main 側 `rgb(30 100 210 / .14)`、ダーク `rgb(63 160 120 / .14)`・`rgb(80 140 230 / .18)`。2 か所とも同じ |
| N173 | Editor の塊に字の札が無い・`=======` が塗られる | 一部 | `=======` は塗らない、印の行は灰色の地。札は付いたが印の字と重なり読めない（N179） |
| N172 | 塊のボタンの間 0px・1行目に 2px かかる | 一部 | 下端 116＝1行目の上端 116 でかからなくなった。間は今も 0px |
| N170 | Editor の中から ⌘K が開かない・Tab で届かない・波線 | 一部 | ⌘K は開く。Tab は Stage のチェックまで届く（塊のボタンには届かない）。波線 3 のまま |
| N171・N96 | タスク画面が merge の途中を知らない | 残った | 帯「main に Merge できませんでした」・「もう一度 Merge」（disabled）・Diff はタスク側1行（`task-conflict-light-1440`） |
| N109 | 解消済みで帯が2段 | 残った | 今回初めて見られた。「解消済み · もう一度 Merge できます」と「Agent が停止しています」の2段、primary は「起動し直す」で「もう一度 Merge」は右上の secondary（`i-iso-task-after-refix-light-1440`） |
| N103 | 素の diff の欄 | 残った | 該当のコードに変更なし（今回は普通のファイルを Stage まで進められず、画面では見ていない） |
| N82 | 要対応の文の重なり | 残った | 見出しの下の1行と帯（`task-attention-light-1440`） |
| N129 | 削除の行があるのに「A 新規」 | 残った | settings.ts「A 新規 +23 −5」、config.ts「A 新規 +24 −6」 |
| L8・N85 | 区切りボタンが3つの形 | 残った | 変更なし |
| N138 | 「未導入」が2つの見た目 | 残った | Settings › Agents は点線の丸（`settings-agents-dark-1440`） |
| N101・N127・N141 | 起動のモデルの初期値・一覧の ✓ | 残った | コードに変更なし |
| N164 | 1024 の木 160px | 残った | 「workbench....」（`ws-conflict-light-1024`） |
| N162 | Settings › Agents のモデルの列が切れる | 残った | 「定額: claude-ma…」 |
| N174 | 下書きの本文 | 確かめられず | 普通のファイルを変えて Stage する手順が組めなかった。該当のコードに変更なし |
| N176 | 「Agent は動いていません」が欄の左下 | 残った | `task-stopped-light-1440`・`task-conflict-light-1440` |
| N177 | 変更の無い保存にも「保存しました」 | 残った | 中身を変えずに ⌘S で出た |
| N178 | トーストの要素が2つ | 直った（前回の数え方の誤り） | 2つ目は外側の `toast-stack` で、`role=status` は内側の1つだけ |
| N83・L3・L4・L10 | ダークの Diff の `+`・`−`・2段の地・斜線 | 残った | `task-done-failed-dark-1440` |
| N92 | Terminal の先頭の反転した記号 | 残った | 全 Workspace の Terminal 1 |
| N53・N163 | 停止の帯 | 直った（保たれている） | 帯1本＋最後の出力、primary「起動し直す」 |
| E4（参考） | 失敗したタスクを完了にしない | 直った | 上の表（T1） |
| E5（参考） | 同時実行の title に競合 | 一部 | 「競合 0」が入ったが、和が合わない（N182） |
| N120 | 塊の取り消しの文に行の範囲 | 確かめられず | 取り消しの確認は出していない |
| N64・N114・N111・N106・N108 | 前回残ったもの | 残った | 該当のコードに変更なし |
| N76・N133・N112・N119・N147・N80 ほか | 前回直ったもの | 直った（保たれている）扱い | 撮影 88 枚で崩れなし。個別の再計測はしていない |

## 新しい指摘

番号は前回から続けて N179〜。重さ: **S1** 使えない・誤解させる／**S2** プロの水準を明らかに下回る／**S3** 目に付く仕上げの粗さ／**S4** 細部。

### S2

**N179. Editor の印の行の札が、`<<<<<<< HEAD`・`>>>>>>> main` の字の上に重なって読めない（今回入った後退）**
- 再現: 競合の Workspace で app.ts（または router.ts）を開く。1行目は「<<<タスク側（このブランチ）」に「HEAD」の黄色い字が透けて重なり、5行目は「>>>main 側ain」と読める（`z-ws-conflict-editor-light`・`z-ws-conflict-editor-dark`・`i-ws-conflict-open-dark-1440`）
- 何が悪いか: 札は `.conflict-mark-task::after` で、Monaco の行の地の div（view overlay。left 542・幅 598）に付いている。地の div は文字の層の下にあり、札は行の左端から描かれるので、印の字とちょうど同じ所に重なる。競合の画面でいちばん大事な「どこからどこまでがどちらの側か」の行が読めなくなった。ライト・ダークとも
- 直し方: 地の div の `::after` をやめ、Monaco の装飾の `after: { content: 'タスク側（このブランチ）', inlineClassName: 'conflict-label task' }`（行の字の後ろに続けて出る）を使う。または札を塊の上の view zone（3つのボタンの右）に置く。e2e: 印の行の `.view-line` の字と札の矩形が重ならない
- 優先度: 最優先

**N180. 見本の競合では、1 ファイル直しても未解決の判定が動かず、確定した後は Workspace もタスク画面も「競合」に戻る**
- 再現: 4362 で router.ts を直して ⌘S。Merge の理由は「競合が 2 ファイルに残っています（router.ts・app.ts）」のまま（`z-iso-conflict-saved1-light`）。app.ts が残ったまま ⌘↵ を押すと「競合マーカー…が src/router.ts, src/app.ts に残っています」と、直した router.ts も挙げる（`i-iso-commit-unresolved-light-1440`）。両方直して確定すると merge commit はできる（`baebf1a`）が、Workspace は「Base を取り込むと、競合のファイルに印が付きます」「Base を取り込んで直す」、「main へ Merge」は「競合を直すと押せます」で押せない（`i-iso-conflict-committed-light-1440`）。タスク画面も「main に Merge できませんでした」「もう一度 Merge」disabled（`i-iso-task-conflict-resolved-light-1440`）。ここで「Base を取り込んで直す」を押すと（取り込む物は無い）やっと「解消済み · もう一度 Merge できます」になる（`i-iso-task-after-refix-light-1440`）
- 何が悪いか: サーバの未解決の判定（`unresolvedConflicts`）が `t.conflictFixing` の無いタスクでは測らずに保存時の一覧を返す。見本の demo-01 は最初から merge の途中なので `conflictFixing` が無く、いま試せる唯一の競合で、最後まで直した人が行き止まりになる。評価者や CEO が見本で見るのはここ
- 直し方: `MERGE_HEAD` があるとき、または merge commit が HEAD にあるときは `conflictFixing` に関係なく `git diff --diff-filter=U` と印の有無で判定する。見本の種（`lineupDemo.ts`）でも demo-01 に `conflictFixing: true` を入れる。e2e: 見本の demo-01 を2つとも直して確定すると、タスク画面が「解消済み」・「もう一度 Merge」が押せる
- 優先度: 最優先（N167 と一緒に）

### S3

**N181. ⌘K で「タスク側」と打って ↵ を押すと、競合のコマンドでなく New task の浮く入力欄が開く** — `i-iso-conflict-cmdk-typed-light-1440`・`i-iso-conflict-cmdk-enter-light-1440`。絞り込みの先頭が「「タスク側」で開始」で、一致した「競合: タスク側を使う」は2番目。Raycast・Linear は一致した操作を先に出し、作る行は最後に置く。名前に一致するコマンドが1件でもあれば「で開始」は最後へ
**N182. 同時実行の title の内訳の和が表示と合わない** — 「同時実行 4 / 6（作業中 1・入力待ち 1・要対応 1・競合 0）」。和 3。左の欄と Tasks には「競合」のタスクが1件ある。T1 の受け入れ条件（和が一致）と食い違う。`concurrencyBreakdown` は `t.status === 'conflict'` を見るが、行の状態の持ち方が数の側（`runningCount`）と違う
**N183. 解消後のタスク画面で、見出しは「停止」、左の欄は「入力待ち」、primary は「起動し直す」** — `i-iso-task-after-refix-light-1440`。次にすることは「もう一度 Merge」なのに、右上の secondary。帯は2段（N109）。解消済みのときは帯1本「競合を直しました。main へ Merge できます」と primary「もう一度 Merge」に、左の欄の群も見出しと同じ状態に
**N185. 右の欄の塊の札が1行ずつ取り、1塊が4行になった** — `z-ws-conflict-panel-light`。1024・700 では2つ目のファイルの塊が欄の途中で切れ、下の「競合」の群は見えない（`ws-conflict-light-1024`）。札は `pre` の左に字で入れて1塊2行に戻す（VS Code の Merge Editor の見出しと同じ高さ）
**N186. Tab で Terminal に入ると出られない** — 右の欄から Tab を押していくと「Terminal input」で止まり、13 回押しても出ない（xterm が Tab を取る）。VS Code は ⌃⇧M で「Tab でフォーカスを移す」に切り替えられ、Terminal に入るときに案内が出る。⌘J 以外の出口（Esc か ⌃⇧M）をキー表に

### S4

**N184. 1200px 以上で `[` は何も起きない** — 前回の後退は直ったが、キーの表と Settings › キーには変わらず載り、押しても合図が無い。VS Code の ⌘B のように 1200px 以上では欄を隠す・出すにするか、表に「1199px 以下」と書く

## 画面ごとの「道具として足りるか」（VS Code・GitHub Desktop と比べて）

| 画面 | 足りる所 | 足りない所 | 判定 |
|---|---|---|---|
| Workspace（ファイル・Editor・Terminal） | 木・タブ・⌘P・⌘⇧F・分割・Terminal の追加・保存していないタブの3つの確認・1024 の重ねた左の欄・1200px 以上の `[` で壊れない | 素の diff の欄（N103）、1024 の木 160px（N164）、Terminal から Tab で出られない（N186） | VS Code の7割ほど |
| Commit メッセージ欄 | 複数行・案内文・⌘↵・merge の途中は「Merge を確定する」・未解決なら断るダイアログ | 未解決でも押せる（N167）、断りの文が直したファイルも挙げる（N180） | GitHub Desktop に近いが、確定の条件が甘い |
| 競合の画面と Diff | 本物の merge の途中・塊の上に3つ・色の向きがそろった・Editor の中から ⌘K・マウス無しで merge commit まで | 印の行が読めない（N179）、確定後に競合へ戻る（N180）、2回の一覧（N169）、波線（N170）、タスク画面（N171） | VS Code の Merge Editor の8割。印の行の重なりを今すぐ直す |
| Merge・Discard・取り消し・停止・完了・タブの確認 | 問いの見出し・初めはキャンセル・Esc で元へ戻る | 取り消しの行の範囲（N120） | GitHub Desktop と同じ水準 |
| Agent を起動 | 起動先の1行・未導入は灰色の札・選んだ Agent に ✓ | 頭文字の四角、モデルの初期値（N127）、モデルの一覧に ✓ 無し（N141） | Cursor の Agent の起動に近い |
| `?` のキー表・Settings › キー | 同じ表の部品・Kbd 1つの形 | `[` が 1200px 以上で効かない（N184） | 足りる |
| ⌘K | 操作とタスクの2群・Editor の中からも開く・競合の3つ | 絞り込むと「で開始」が先頭（N181） | Linear の作法にほぼ届いた |
| Settings | 区分・導入手順・使える→未導入の順 | モデルの列が切れる（N162）、未導入の2つの見た目（N138） | 足りる |
| Stats | 費用の合計・API 換算・図の幅と縦軸 | — | 足りる |

## 直す順番（上位10件）

1. **N179 Editor の印の行の札が字に重なる**（地の div の `::after` をやめ、装飾の `after`（`inlineClassName`）で行の字の後ろに出すか、view zone のボタンの右へ。e2e: 印の行の字と札の矩形が重ならない）— `r13/z-ws-conflict-editor-light.png`・`r13/z-ws-conflict-editor-dark.png`
2. **N180・N167 未解決の判定と確定の条件**（`MERGE_HEAD` があれば `conflictFixing` に関係なく `git diff --diff-filter=U` と印で判定、見本の demo-01 に `conflictFixing`。「Merge を確定する」は未解決・未 Stage が0まで `disabled`、理由に残りのファイル名。確定した後は「解消済み」と「main へ Merge」へ。e2e: 見本の demo-01 を2つ直して確定 → タスク画面「解消済み」・Merge が押せる、1 ファイル残りで確定が押せない）— `r13/z-iso-conflict-stage1-light.png`・`r13/i-iso-conflict-committed-light-1440.png`・`r13/i-iso-commit-unresolved-light-1440.png`
3. **N169・N175・N185 右の欄の1つの一覧**（案内がある間は下の群に競合のファイルを出さず、案内の行の札を「未解決 n 塊／解決済み／Stage 済み ✓」に、Stage 済みならボタンを消す。札は `pre` の左に入れて1塊2行。印があるうちは Commit の下を「競合を直すと確定できます」、「main へ Merge」の箱は畳む）— `r13/z-iso-conflict-ready-light.png`・`r13/ws-conflict-light-1024.png`
4. **N170・N172・N181・N186 キーボードの残り**（印の行の波線を消す：`setModelMarkers` を TypeScript の worker の診断の後でも効かせるか、競合のファイルは `diagnosticsOptions` で切る。ボタンの間 4px が効くよう `.btn` の margin を確かめる。⌘K は一致したコマンドを「で開始」より先に。Terminal から出るキーを案内）— `r13/i-iso-conflict-cmdk-enter-light-1440.png`・`r13/z-ws-conflict-editor-light.png`
5. **N171・N96・N109・N183 タスク画面の merge の途中と解消後**（`merging` なら帯「Workspace で競合を直しています（残り n ファイル）」・primary「Workspace を開く」。解消後は帯1本・primary「もう一度 Merge」、左の欄の群を見出しと同じ状態に）— `r13/task-conflict-light-1440.png`・`r13/i-iso-task-after-refix-light-1440.png`
6. **N182 同時実行の内訳の和**（数と内訳を同じ関数・同じ状態の持ち方から作る。e2e: 見本で和＝表示数）— `r13/home-light-1440.png`
7. **N103 素の diff の欄**（差分タブの塊の上に Stage・取り消すを競合と同じ横一列で）— `r12/i-iso-commit-draft-light-1440.png`
8. **N82・N129 タスク画面の言い直しと札**（要対応は帯だけに。削除の行があるファイルは「M 変更」）— `r13/task-attention-light-1440.png`
9. **L8・N85・N138・N101・N141・N164・N162・N176・N177・N184 部品と幅と言葉の残り**（区切りボタンを1つの形に、未導入の札を1つに、起動のモデルの初期値と ✓、1024 の木 184px か title、モデル表記は2行、空の文は欄の上に、変更の無い保存はトーストなし、1200px 以上の `[` の扱い）— `r13/settings-agents-dark-1440.png`・`r13/ws-conflict-light-1024.png`・`r13/task-stopped-light-1440.png`
10. **N83・L3・L4・L10・N92 ダークの Diff と Terminal**（`+`・`−` を本文の左の細い列へ、地を1段に、斜線をやめる、Terminal の先頭の反転した記号を消す）— `r13/task-done-failed-dark-1440.png`・`r13/ws-task-light-1440.png`

## 数えたもの・測った値

- 横スクロール: 1024・1440 × ライト・ダークの 16 画面と Workspace 6 種（88 枚）で 0
- `data-theme` が OS の設定どおり: 88 枚すべて一致
- console error・pageerror: 88 枚の撮影で 0。操作の中でも 0
- `[`（4361）: 1440 は前後とも `main` 1200・Editor 660、1280 は 1040・500、`.side-open` なし・幕 `display: none`。1024 は `[` で左の欄 240・幕 `block`、Esc で 72 に戻る
- 競合の Workspace（4361・app.ts）: ボタン 3（top 92・bottom 116・left 542／639／741・間 0px）、1行目 top 116、`.codelens-decoration` 0、`.squiggly-error` 3（6 秒待っても 3）。札の `::after` は地の div（left 542・幅 598）の中で `display: inline`・`position: static`
- 色（Editor と右の欄で同じ）: ライト タスク側 `rgba(31,150,85,.16)`・main 側 `rgba(30,100,210,.14)`・印の行 `rgba(90,95,105,.2)`・`=======` 透明。ダーク `rgba(63,160,120,.14)`・`rgba(80,140,230,.18)`・`rgba(128,128,128,.22)`
- ⌘K（Editor にカーソル）: パレットが開き、先頭3つが「競合: main 側を使う／タスク側を使う／両方を使う」。↓↵ で塊が直り、フォーカスは Editor に戻る。「タスク側」と打つと先頭は「「タスク側」で開始」
- 競合を直す流れ（4362）: router.ts を直して保存 → git `AA` のまま、上の案内「解決済み Stage」、下の群「未 Stage router.ts M 変更」、Merge の理由「競合が 2 ファイルに残っています（router.ts・app.ts）」。Stage → git から router.ts の行が消える（HEAD と同じ中身）、画面は上「解決済み Stage」、下「Base との差 router.ts U 競合」。メッセージを書くと確定が押せる → ⌘↵ で「Commit できません」（router.ts・app.ts を挙げる）。app.ts を直して保存・Space で Stage → git `M  src/app.ts`、⌘↵ で merge commit `baebf1a`・MERGE_HEAD なし。その後の `/api/tasks/demo-01` は status conflict・conflictFiles 2 件・conflictResolved なし。「Base を取り込んで直す」を押すと conflictFiles []・conflictResolved true
- Tab（右の欄から）: 「src/app.ts」→「src/router.ts を Stage」→…→「Commit メッセージ」→「下書き」→「Terminal 1」→「Terminal を閉じる」→「Terminal を追加」→「Agent を起動」→「Terminal input」で 13 回止まる
- 同時実行の title（4361・4363）: 「同時実行 4 / 6（作業中 1・入力待ち 1・要対応 1・競合 0）」
- 確認ダイアログ: Discard 440px、初めのフォーカス「キャンセル Esc」、Esc の後は Discard へ戻る
- トースト: 変更の無い ⌘S でも「保存しました」。`[class*=toast]` 2 件は外側の `toast-stack` と内側の `toast success`（`role=status` は内側の1つ）

## 撮った画像（`r13/`）

- 素の画面（`-light-`・`-dark-` × `1024`・`1440`）: `home`・`task-attention`（demo-02）・`task-waiting`（demo-03）・`task-working`（demo-04）・`task-stopped`（demo-05）・`task-conflict`（demo-01）・`task-done`（demo-06）・`task-done-failed`（demo-08）・`task-discarded`（demo-10）・`stats`・`workspaces`・`settings-{general,agents,tasks,config,keys}`・`ws-{task,main,conflict,stopped,attention,working}`
- 競合（4361）: `i-ws-conflict-open-{light,dark}-1440`、拡大 `z-ws-conflict-editor-{light,dark}`・`z-ws-conflict-panel-{light,dark}`
- 競合を直す・Stage・確定（4362）: `i-iso-conflict-cmdk-light-1440`・`i-iso-conflict-cmdk-typed-light-1440`・`i-iso-conflict-cmdk-enter-light-1440`・`i-iso-conflict-saved1-light-1440`・`z-iso-conflict-saved1-light`・`i-iso-conflict-stage1-light-1440`・`z-iso-conflict-stage1-light`・`i-iso-commit-unresolved-light-1440`・`i-iso-conflict-saved2-light-1440`・`z-iso-conflict-saved2-light`・`i-iso-conflict-ready-light-1440`・`z-iso-conflict-ready-light`・`i-iso-conflict-committed-light-1440`・`i-iso-task-conflict-resolved-light-1440`・`i-iso-after-refix-light-1440`・`i-iso-task-after-refix-light-1440`
- 保存（4363）: `i-iso-save-toast-light-1440`
- `[`: `i-side-bracket-{home,task,ws}-light-{1024,1280,1440}`

確かめられなかったもの: 確認5種×4通りの全部（今回は Discard の1通り。部品のコードに変更なし）、下書きの本文（N174）と素の diff の欄（N103）の画面、塊の取り消しの確認（N120）、main への Merge の後、`conflictFixing` が立つ本物の手順（「Base を取り込んで直す」から始める競合）での N180、Workspace の停止の確認、実データの未導入・承認待ち、初回（使える Agent が0）の画面、WebKit、Electron の実機、ハイコントラスト（`prefers-contrast: more`）。
