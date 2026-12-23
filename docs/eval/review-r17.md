# Lineup 外部評価 第17回（2026-12-23）

## 対象と動かし方

- `~/workspace/ai-workbench` main `c929ff3`（「Merge 第5版U（U1〜U8）」）。対応表 `docs/eval/review-r16-fixes.md` の上位 1〜10 と、`docs/design/review-r10-fixes.md` の N 番号まで
- サーバーを 2 つ起動した。どちらも HOME・ZDOTDIR は評価用の一時フォルダ（見本用と実データ用で別々）
  - 見本: `WORKBENCH_DEV_NO_TOKEN=1 LINEUP_DEMO=1 PORT=4351 node node_modules/tsx/dist/cli.mjs src/server/main.ts --dev`
  - 実データ: `WORKBENCH_TOKEN=… PORT=4352 node node_modules/tsx/dist/cli.mjs src/server/main.ts --dev --repo <一時の見本リポジトリ>`。**途中で 1 回、このサーバーだけを止めて同じ設定で起動し直した**（後の #3。Lineup を閉じて開き直すのと同じ）
  - 4353 は使わなかった。4330 には触れていない
- **PATH**（第16回と同じ手順）: `<擬似 Agent のフォルダ>:<node だけを置いたフォルダ>:/usr/bin:/bin:/usr/sbin:/sbin`
  - 擬似 Agent のフォルダには `fakeclaude`・`fakecodex`・`fakegemini` と、`claude`・`codex`・`gemini` という名前のリンク（中身は擬似 Agent）だけを置いた
  - 起動前の確認（2 つのサーバーとも、再起動の前にも）: この PATH で `command -v claude codex gemini` は 3 つとも `<擬似 Agent のフォルダ>/claude` などを指した。`aider`・`ollama`・`npm` は見つからなかった。評価用の HOME・ZDOTDIR でのログインシェル（`zsh -l`）の PATH でも同じだった
  - Workspace の Terminal で `command -v codex` を打っても擬似 Agent のフォルダを指した。「再検出」は押していない
- 見本リポジトリ: 第16回の最初の Commit と同じ中身（`src/*.js`・`check.sh`・Markdown の見本・PNG と SVG の相対画像・`workbench.config.json`）を新しい一時フォルダに置き、`git init` からやり直した。設定も第16回と同じ（6 モデルと単価、sonnet だけ `billing: "subscription"`・`plan: "Max"`、Codex は `cacheRead` 0.125、`verifyCommands: ["sh check.sh"]`、上限 6、`stats.minCount: 2`）。**画面で承認した**（00）
- **擬似 Agent**: 第16回の素材を `eval17/` にコピーして使った（`eval16/` は変えていない）
  - Claude は `--session-id <id>` を受け取り、`~/.claude/projects/<Workspace>/<id>.jsonl` に書く。渡されないとき（Workspace の「Agent を起動」や Terminal で手で起動）は新しい UUID の名前で書く。本物の Claude Code と同じ。`taskManager.ts` が今も Claude にだけ `--session-id` を渡し、`tokenUsage.ts` がその名前の jsonl だけを数えることを読んで確かめた
  - Codex は起動した時点で `~/.codex/sessions/<年>/<月>/<日>/rollout-<uuid>.jsonl` に `session_meta`（`id`・`cwd`・`timestamp`。`pid` は書かない）を書く。**今回の変更は 1 点だけ**: 日付のフォルダを固定の `2026/12/22` から**その日の日付**に変えた（本物の Codex はその日の日付のフォルダに書く。`tokenUsageAdapters.ts` は `sessions` の下をすべて辿るので、数え方には影響しない）
  - Gemini はチャットの記録に `sessionId`・`startTime`（起動時刻）を書く
  - 振る舞いの印（`ASK`・`FAIL`・`SLOW:n`・`EDIT:path:text`・`COMMIT`・`RESOLVE`）、1 指示ごとの使用量（Claude は入力 10k・出力 2k、Codex と Gemini は入力 12k・うちキャッシュ 2k・出力 2k）、記録のモデル名は変えていない
- 手計算の正解（1 指示）: opus $0.30・sonnet（定額・API 換算）$0.06・haiku $0.02・gpt-5 $0.03275・gemini-2.5-pro $0.03275・gemini-2.5-flash $0.00806（第16回と同じ）
- 作ったタスクは 48 件（上限で断られた 1 件は数えない）。通した状態: 初回承認前、作業中、入力待ち、別 Agent を同じ Workspace で起動、Terminal で Agent を手で起動、サーバーの再起動、停止（終了コード 3）、競合（Workspace で直す・Agent に直させる）、**自分の側を残して解消 → Merge を確定 → Merge**、解消後に main が進んでもう一度競合、Workspace から Merge して断られる、完了（合格・変更なし）、Discard、設定を壊れた JSON にする、5 件ずつ並べた 30 件の一括
- 画面は playwright-core（channel chrome、headless、1440×900 と 1024×700、ライトとダーク）で操作した。数字は API と Python の手計算で突き合わせた。文字のコントラストは前回と同じ方法（9 画面 × 2 テーマ）に加え、問題の 2 つの札を画面に出る class と実際の下地で直接測った
- ai-workbench のファイルは `docs/eval/review-r17.md` と `docs/eval/r17/`（画像 22 枚）のほかは変えておらず、git 操作もしていない（git を使ったのは一時の見本リポジトリとその worktree の中だけ）。push などの対外操作はしていない。`npm test` は流していない
- **本物の LLM CLI は 1 度も起動していない**（後の「評価者の作業についての注記」）

## 総合点

| 観点 | 点 | 前回 | 差 |
|---|---|---|---|
| 1. タスクの進捗が一目で分かり、追える | 19 / 20 | 19 | ±0 |
| 2. たまにソースを確認できる（読む・少し直す） | 19 / 20 | 19 | ±0 |
| 3. どの LLM・モデルがどのタスクに得意か知れる | 19 / 20 | 19 | ±0 |
| 4. タスクごとに使い分け、複数を同時に動かせる | 18 / 20 | 19 | −1 |
| 5. 費用対効果・品質の良い組み合わせで効率よく開発（数字が正しいか） | 19 / 20 | 18 | +1 |
| **合計** | **94 / 100** | 94 | **±0** |

第16回の上位 10 件は、書いた再現手順どおりに試すと 7 件が直り、2 件が一部、1 件（小さな残りの束）は 4 つのうち 3 つが直った。**使用量の結び付けは作業中・確定・一覧・詳細で同じ値になり、同じ Workspace で同じモデルの別 Agent を起動しても Claude $0.02・Codex $0.03275・Gemini $0.00806 のまま**（前回の最重要 1）。**自分の側を残した解消は「Merge を確定する」（Stage 0 件の Commit）→「main へ Merge」で完了まで進む**（前回の最重要 2）。ライトの札 2 つは色が変わり、9 画面 × 2 テーマで 4.5:1 を割るものは 0 になった（前回の最重要 3）。

一方で、新しく 2 つの重いものが見つかった。

- **タスクの Agent が「Workspace で最後に起動した Agent」にすり替わる**。タスクの Workspace で「Agent を起動」すると、タスク画面の Terminal、状態、追加の指示の送り先、停止の帯、同時実行の数が、すべて後から起動した Agent のものになる。haiku の Claude のタスクの「追加の指示」が Codex に届き、Codex が落ちるとタスクは「停止（終了コード 3）」になって指示を送れない。そのあいだタスクの Claude は生きているのに、同時実行の数から外れる
- **Codex・Gemini の使用量は、Lineup が起動を知らない Agent の分を数える**。Workspace の Terminal で `codex`・`gemini` を手で起動したとき、または Lineup を起動し直したあとは、同じ Workspace の別 Agent の分が作業中にも確定にも入る（gpt-5 $0.0655・flash $0.01612）。起動の一覧がメモリにしか無いため。Stats の平均と「種類ごとの推奨」の費用もずれる

## 確かめた結果（要点）

| # | 確かめたこと | 結果 | 画像 |
|---|---|---|---|
| 1 | 初めて設定を承認する | 1024×700 で窓に収まる。見出し「設定を承認しますか」、sonnet は「定額 · プラン Max」、Codex は「キャッシュ読み 0.125」。承認前のホームの左下は「同時実行 0 / 4」、入力欄は「Agent 0 / 4 実行中」 | 00 |
| 2 | **同じ Workspace の別 Agent の使用量**（r16 上位 1 の再現手順） | haiku・gpt-5・flash のタスクを 1 つずつ作り、1 指示のあと、それぞれの Workspace で別 Agent を API で起動して 1 指示ずつ（Claude の Workspace: haiku・sonnet・Codex gpt-5、Codex の Workspace: gpt-5・gpt-5-mini・Claude haiku、Gemini の Workspace: flash・pro）。**作業中の詳細・一覧とも $0.02 / $0.03275 / $0.00806 のまま。Merge 後の確定も同じ**（**直った**） | — |
| 3 | **Codex・Gemini で起動を知らない Agent**（新規） | (a) gpt-5 の Codex タスクの Workspace の Terminal で `codex -m gpt-5 …` を手で打つ → 作業中も確定も **$0.0655・20k / 4k・キャッシュ 4k**。flash の Gemini タスクで `gemini -m gemini-2.5-flash …` → **$0.01612**。同じことを Claude（`claude --model haiku …`）でしても $0.02 のまま。(b) gpt-5 の Codex タスクの Workspace で API から gpt-5 の Codex をもう 1 つ起動（この時点では $0.03275 で正しい）→ 実データのサーバーを止めて起動し直す → 作業中が **$0.0655（画面「$0.07 途中」）**、Merge 後も $0.0655 | 02 |
| 4 | **タスクの Agent のすり替わり**（新規） | #2 の続き。3 件とも、タスクの `agentId` は後から起動した Agent の ID になった。Claude の haiku のタスク画面の「Claude Code」の Terminal には **`[fakecodex/gpt-5] 受け取った指示: …` が出る**。API の `/api/tasks/:id/message`（画面の「Agent に追加の指示を送る」と同じ経路）で「追加の指示」を送ると、**届いたのは Claude のタスクでは Codex、Codex のタスクでは Claude haiku、flash の Gemini のタスクでは pro**。タスクの「追加の指示 1 回」は増えるが、費用は 1 指示分のまま（受け取った Agent の分は外すため） | 01 |
| 5 | **別 Agent が落ちたとき**（新規） | 作業中の haiku のタスクの Workspace で Codex を `FAIL` で起動 → Codex だけが終了コード 3 で終わる。タスクは **「停止」・帯「Agent が停止しています（終了コード 3）／ error: 落ちました」**（Codex の出力）。タスクの Claude は `idle` で生きているが、**`/api/concurrency` は `running: 2`（このタスクを数えない）**。追加の指示は **409「エージェントが止まっている」** | 12 |
| 6 | **停止したタスクの帯**（依頼の確認） | `FAIL` で落ちるタスク → 帯「Agent が停止しています（終了コード 3）」の下に **本物の最後の行「error: 落ちました」**。ただし同じ画面に「変更がありません · 変更なしで完了にできます · 完了にする」（緑の丸）も並ぶ | 11 |
| 7 | **自分の側を残して解消**（r16 上位 2） | 同じ src/str.js を書き換える 2 件のうち片方を Merge → もう片方が競合 →「Workspace で直す」（マーカーのある間は「main へ Merge」は押せない）→ ファイルを Q の版のまま保存 → Commit の欄は **「Merge を確定する」**、メッセージを書くと押せる →「Commit しました」→「main へ Merge」→ 確認 →「Merge しました」・タスク画面へ移り、タスクは完了（**直った**） | 03 a〜d |
| 8 | 直して保存し、まだ確定していないとき（r16 #5） | 「main へ Merge」は押せない（`disabled`）。title は「競合を直すと押せます」。前回の「マーカーが残っています」という事実と違う断りは無くなった（**直った**）。ただし競合は直っていて、要るのは「Merge を確定する」なので、title の言葉はまだ合っていない | 03 b |
| 9 | **解消後に main が進む**（r16 上位 5） | E を「Agent に直させる」で直し、別のタスクを Merge して main を進めた → E の「もう一度 Merge」→ 409 → 帯は「main に Merge できませんでした… / 競合: src/util.js / Agent に直させるか、Workspace で直してから、もう一度 Merge します。不要なら Discard。」の 1 文だけ。赤い 2 つ目の文は出ない（**直った**） | 04 |
| 10 | **Workspace から Merge して断られる**（新規の確かめ方） | 同じ src/csv.js を書き換える 2 件のうち片方を Merge → もう片方の Workspace で「main へ Merge」→ 409。知らせ「Base branch と競合しています（src/csv.js）。**Workspace で競合を解消して Stage・Commit してから**、もう一度 Merge してください」（右下のボタンには重ならない。前回の重なりは**直った**）。ところが Workspace には MERGE_HEAD もマーカーも無く（サーバーが merge を中止済み）、`/api/workspaces/:id/changes` も空。それでも変更の欄に「競合 1 · csv.js U 競合」と出る。行を押すと中身は `export_R2` だけ。Commit は「Stage したファイルがありません」、「main へ Merge」は「競合を直すと押せます」。**Workspace の中に「Base を取り込む」（タスク画面の「Workspace で直す」に当たる操作）が無いので、ここからは先へ進めない** | 15, 16 |
| 11 | **同時実行の言葉**（r16 上位 3） | 左下は「同時実行 3 / 4」になり、title に内訳「作業中 1・入力待ち 1・要対応 1」が出る（**直った**）。見本の 0 も 3 になった。ただし**入力欄は今も「Agent 3 / 4 実行中」**で title も無い。見本では左の欄の「要対応 2」（確認画面 1・競合 1）のうち競合を数えず、実データでは Agent が生きている競合を数える | 05 |
| 12 | **ライトのコントラスト**（r16 上位 4） | 「M 変更」の札は `.fstat.m` の文字色 #5f4d00、選んだ行の下地 #e4e8ee の上でも 4.5 を大きく超える。Settings › Agents の札は `.count-pill.attn` の #8a3706。9 画面 × 2 テーマで 4.5:1 を割るものは**ライト 0・ダーク 0**（**直った**） | 06, 07 |
| 13 | **定額のモデルの見え方**（r16 上位 6） | Settings › Agents はモデルごとに「opus API · sonnet 定額（Max） · haiku API」（**直った**）。New task の一覧の sonnet には札「定額（≈$0.06 API 換算）」が付いたが、**同じ行の平均費用の欄は今も「不明」** | 07, 08 |
| 14 | **「合格 1 件あたり」**（r16 上位 7） | 分子は変えず、補足を「費用合計（不合格・Discard の費用を含む）÷ 合格件数」にした（直し方の 2 つ目の案。**直った**とする）。補足は調査（変更なし）の費用を含むことには触れない。API は分母と同じタスクの合計 `passedCost` を返すが、画面では使わない | 09 |
| 15 | **Workspace の読み込み中**（r16 上位 8） | 変更・ツリーの応答を 2 秒遅らせて開く → 骨組み 7 個、見出しは「変更」だけで数は出ない。読み終わると「変更 1 · Base との差 1」（**直った**） | 10 |
| 16 | **Merge の後の行き先**（r16 上位 9） | タスク画面から Merge → タスク画面に残り「完了」（**直った**）。Workspace から Merge してもタスク画面（#7）。タスク画面の確認には Workspace の確認にある「早送り／マージコミット」の選択が無い | 13 |
| 17 | 小さな残り（r16 上位 10） | ホームの下の帯の ⌘J は無くなった（**直った**）。壊れた設定の「内容を見る」に「読めない位置: 19 行目 1 文字目」（**直った**）。Merge を断る知らせとボタンの重なりは無い（#10、**直った**）。Settings › Agents の Gemini は今も「不明 · 版を確かめられない」で版の列は 9.9.9（**残る**） | 14, 07 |
| 18 | **並べて Merge する** | 5 件ずつ並べて「検証 → complete」を 30 件（Discard 3 件を含む）。30 件とも 200、index.lock は 0 | — |
| 19 | **Stats の数字** | 下の「観点 3・5」。#3 の 2 件のほかは、どのタスクの確定値も「指示の回数 × 1 指示の正解」と一致した | 09 |
| 20 | 1024×700 | ホーム・タスク・Workspace・Stats・Settings・Workspaces で横のはみ出し 0 | 17 |

## 観点ごとの良い点と減点

### 1. 進捗が一目で分かり、追える（19/20）

良い点: 2 度目の競合の帯は 1 文になった。タスク画面から Merge しても Workspace から Merge しても、タスク画面の完了に残る。停止の帯は本物の最後の行（error: 落ちました）を出す。

減点
- −1 タスクの状態と Terminal が、Workspace で最後に起動した Agent のものになる（#4・#5）。タスクの Claude が入力待ちで生きているのに、別に起動した Codex が落ちると「停止」と出る。タスク画面の「Claude Code」の Terminal に Codex の出力が出る。落ちたタスクに「変更なしで完了にできます」と緑の帯も並ぶ（#6）

### 2. ソースを読む・少し直す（19/20）

良い点: 自分の側を残す解消が「Merge を確定する」で完了まで進む（前回の −1 の大半が解消）。読み込み中の見出しに偽の 0 が出ない。ライトの札のコントラストが直った。

減点
- −1 Workspace から Merge して競合で断られると、Workspace の中では先へ進めない（#10）。知らせは「Workspace で競合を解消して Stage・Commit」と言うが、ファイルにマーカーは無く Stage するものも無い。直すにはタスク画面へ戻って「Workspace で直す」を押す必要があり、そのことはどこにも書いていない。直して保存しただけのときの title「競合を直すと押せます」も、要る操作（Merge を確定する）と合わない（#8）

### 3. どの LLM・モデルが得意か知れる（19/20）

良い点: 前回の再現手順（API から起動した同じモデルの別 Agent）では、Codex・Gemini の確定値も正しくなった（前回の −1 の原因が解消）。Stats の件数・完了率・合格率・費用・API 換算は手計算と一致した（下の数字）。

減点
- −1 #3 の 2 つの経路（Terminal で手で起動・Lineup の再起動）で入った余分の使用量が、そのまま Stats の平均と推奨の表に入る。テスト追加の gpt-5 は平均 **$0.0459**（5 件の合計 $0.22925。正しくは $0.03275）、推奨の表は「$0.05」。リファクタの gemini-2.5-flash は平均 **$0.00967**（正しくは $0.00806）

Stats の手計算（「すべて」）: 閉じたタスク 42 件。費用の合計 API $1.348（手計算 $1.34797）。検証合格率 33/36（変更なしの 5 件は分母に入れない）。合格 1 件あたり $0.0539 = $1.348 ÷ 単価のある合格 25 件（`passedCost` は $1.2149、手計算 $1.21492）。左下「定額 ≈$0.48」= sonnet 8 件 × $0.06。不具合修正: 18 件、完了率 83%（15/18、Discard 3）、検証合格率 82%（14/17）、費用 $0.84（手計算 $0.84243）、合格 1 件あたり $0.084（$0.84243 ÷ 10）、API 換算 ≈$0.24（sonnet 4 件）。

### 4. 使い分け・同時実行（18/20）

良い点: 並べた Merge 30 件で index.lock は 0。左下の同時実行は title に内訳が出て、見本も 3 / 4 になった。Settings › Agents がモデルごとに定額か API かを出す。

減点
- −1 タスクの Workspace で別のモデル・別の Agent を起動すると、タスクへの「追加の指示」がその Agent に届く（#4）。haiku の Claude のタスクの指示を Codex が受け取り、Codex のタスクの指示を Claude が受け取る。タスクの「Agent · モデル」は変わらず表示されるので、使い分けた結果がタスクに付いた名前と食い違う。Workspace の「Agent を起動」はタスクの Workspace でも目立つ所にあり、普通に起きる
- −1 同時実行の数が、別 Agent が落ちるとタスクの生きている Agent を外す（#5。上限を超えて動かせる）。入力欄は今も「Agent n / 上限 実行中」で、左下の「同時実行」と言葉が違う。見本は競合を数えず、実データは数える（#11）

### 5. 費用対効果・品質（19/20）

良い点: 作業中の値と確定の値が同じ関数・同じ引数になり、Merge の前後で数字が変わらない（前回の −1 が解消）。Settings › Agents と New task の札で定額が分かる。「合格 1 件あたり」の補足が分子の範囲を書く。

減点
- −1 Codex・Gemini は、Lineup が起動を知らない Agent の分を数える（#3）。Lineup を閉じて開き直すだけで、それまで正しかった作業中の値が 2 倍になる。追加の指示を別 Agent に送ったときは「追加の指示 1 回」と記録しながら費用に入らない（#4）。New task の一覧の sonnet の平均費用は今も「不明」（#13）

## 前回の指摘の確認（`review-r16-fixes.md` の行）

| 番号 | 内容 | 対応表 | 今回の判定 |
|---|---|---|---|
| 上位 1 | 使用量の結び付けが作業中に効かず、Codex・Gemini は確定でも別 Agent の分 | dc6e941 | **直った**（書いた手順では作業中・確定・一覧・詳細とも正しい）。ただし起動を知らない Agent（Terminal で手で起動・再起動の後）は今も数える（今回の上位 2） |
| 上位 2 | 自分の側を残して解消すると Commit も Merge もできない | 7fe3904 | **直った**（「Merge を確定する」→ Merge で完了） |
| 上位 3 | 「Agent n / 上限 実行中」の言葉と見本の 0 | 056d246 | **一部**: 左下と見本の数は直った。入力欄は「Agent n / 上限 実行中」のまま。見本は競合を数えない |
| 上位 4 | ライトのコントラスト 2 件 | 1e38981 | **直った**（9 画面 × 2 テーマで 0） |
| 上位 5 | 2 度目の競合の帯が同じ指示を 2 度言う | 7fe3904 | **直った** |
| 上位 6 | 定額のモデルの見え方 | b289719 | **一部**: Settings › Agents と一覧の札は直った。一覧の平均費用の欄は「不明」のまま |
| 上位 7 | 「合格 1 件あたり」の分子と分母 | 8247db4 | **直った**（補足で範囲を書く。調査の費用には触れない） |
| 上位 8 | Workspace の読み込み中の「変更 0」 | d5ac522 | **直った** |
| 上位 9 | Merge の後の行き先 | b289719 | **直った** |
| 上位 10 | 小さな残り（⌘J・Gemini の版・壊れた設定の位置・知らせの重なり） | c4a64c2・d5ac522 | **一部**: ⌘J・位置・重なりは直った。Gemini の「版を確かめられない」と 9.9.9 は残る |

集計: 10 件のうち、直った 7・一部 3・残る 0。画面レビュー第10回の N 番号のうち、今回の手順で触れたのは N133（マーカーの間は「main へ Merge」が押せない）・N144（競合のファイルはファイルそのものが開く）・N76（読み込み中）・N112（知らせとボタンの重なり）・N152（見本の数）で、N152 の入力欄の言葉（#11）を除いて意図どおりに動いた。ほかの N 番号は見ていない。

## 直す順の上位 10 件（再現と直し方）

1. **タスクの Agent が Workspace で最後に起動した Agent にすり替わる**（新規・観点 4・1・5）
   - 再現: haiku の Claude のタスクを作り入力待ちにする → タスクの Workspace の「Agent を起動」で Codex（gpt-5）を起動 → タスク画面の「Claude Code」の Terminal に `[fakecodex/gpt-5]` の出力が出る（01）→ タスク画面から追加の指示を送ると Codex が受け取る。続けて、同じ Workspace でもう 1 つ Agent を `FAIL` で起動して落とす → タスクは「停止（終了コード 3）／ error: 落ちました」、`/api/concurrency` はこのタスクを数えず、追加の指示は 409「エージェントが止まっている」（12）。タスクの Claude はそのあいだ入力待ちで生きている
   - 原因: タスクは自分の Agent の ID を持たない。`routes/index.ts` の `view` は `svc.agents.list(t.workspaceId)` の最後の要素を `agentId`・`state`・`attentionReason` に使い、`taskManager.ts` の `latestSession` を `activeCount`（同時実行）と `send`（追加の指示の送り先）が使う。`recordAgentState` も Workspace の ID でタスクを探すので、別 Agent の終了がタスクの `stateHistory`・`exitCode`・`lastOutput` に入る
   - 直し方: `create` で `agents.start` の返す `id` をタスクに保存し（`agentPid` と並べて）、状態・送り先・同時実行・停止の帯・Terminal はその ID の Agent だけを見る。Workspace で起動した Agent はタスク画面では別の Terminal として出し、タスクの名前を付けない。e2e に「タスクの Workspace で別 Agent を起動 → 追加の指示がタスクの Agent に届く・別 Agent が落ちてもタスクは入力待ち」を足す
2. **Codex・Gemini の使用量が、起動を知らない Agent の分を数える**（新規・観点 5・3）
   - 再現: (a) gpt-5 の Codex タスクの Workspace の Terminal で `codex -m gpt-5 …` を打つ → 作業中も確定も $0.0655（正しくは $0.03275）。flash の Gemini のタスクで `gemini -m gemini-2.5-flash …` → $0.01612（正しくは $0.00806）。(b) gpt-5 の Codex タスクの Workspace で「Agent を起動」で gpt-5 をもう 1 つ → この時点では $0.03275 → Lineup を起動し直す → $0.0655（02）。Stats のテスト追加の gpt-5 は平均 $0.0459、推奨の表は $0.05（09）
   - 原因: `tokenUsageAdapters.ts` の `startedBefore` は、タスクの起動より後で「次に起動した Agent」より前に始まったセッションをすべてタスクのものとする。「次に起動した Agent」は `agents.list(workspaceId)` の `startedAt` から作るが、これはメモリだけにあり（`Agents.sessions`）、再起動で空になる。Terminal で手で起動した Agent はそもそも入らない。`next` が `Infinity` になると、起動より後の同じ Workspace・同じモデルのセッションがすべて数えられる。`tests/usage-attribution-live.test.ts` は Lineup が起動した Agent だけを入力にしている
   - 直し方: タスクのセッションを「起動の直後に始まった 1 つ」に決めて、そのファイル（Codex は `session_meta.payload.id`、Gemini は `sessionId`）をタスクに保存し、以後はそのセッションだけを数える。保存できなかったときだけ今の時間の割り当てに戻す。テストに「Terminal で手で起動した同じモデル」「サーバーの再起動のあと」を足す
3. **Workspace から Merge して競合で断られると、Workspace の中で先へ進めない**（新規・観点 2・1）
   - 再現: 同じファイルを書き換える 2 件の片方を Merge → もう片方の Workspace で「main へ Merge」→ 409 の知らせ「Workspace で競合を解消して Stage・Commit してから…」→ 変更の欄に「競合 1 · csv.js U 競合」と出るが、ファイルはタスクの版のままでマーカーも MERGE_HEAD も無い。Commit も Merge も押せない（15, 16）
   - 原因: `taskManager.ts` の `mergeTask` は競合したら main 側の merge を中止して `status: 'conflict'`・`conflictFiles` を保存する。Workspace の変更の欄はこの `conflictFiles` を競合の群として出すが、Workspace 側で Base を取り込む操作（`prepareConflictFix`）はタスク画面の「Workspace で直す」にしか無い。知らせの文はサーバーの 409 をそのまま出す
   - 直し方: Workspace で `status === 'conflict'` かつ merge の途中でないときは、変更の欄の競合の群に「Base を取り込んで直す」（`conflict/prepare`）と「Agent に直させる」を出す。知らせも「Base の最新を取り込むと競合のファイルに印が付きます」と、次の操作を言う文にする
4. **同時実行の言葉と数え方の残り**（r16 上位 3 の残り・観点 4）
   - 再現: ホームの入力欄は「Agent 3 / 4 実行中」、左下は「同時実行 3 / 4」（05）。見本では左の欄の「要対応 2」のうち競合を数えず（title は「要対応 1」）、実データでは競合を数える
   - 原因: `Composer.tsx` の `agents-count` の文言が残っている。見本の `demoState` の競合を `activeCount` が数えない
   - 直し方: 入力欄も「同時実行 n / 上限」にし、左下と同じ title を付ける。見本の競合も実データと同じく数える
5. **New task の一覧の sonnet の平均費用「不明」**（r16 上位 6 の残り・観点 5）
   - 再現: New task の「Agent · モデル」の一覧 →「Claude Code · sonnet 定額（≈$0.06 API 換算） 4 100% 不明」（08）
   - 原因: `Composer.tsx` の費用の欄は `avgCost` だけを見る。定額のモデルは `avgCost` が null で、`apiEqAvg` は札にしか使っていない
   - 直し方: 定額の行は費用の欄を「定額」か「≈$0.06」（薄い字）にし、「不明」を出さない
6. **直して保存しただけのときの「main へ Merge」の title**（r16 上位 2 の残り・観点 2）
   - 再現: #7 の手順でファイルを直して保存し、まだ「Merge を確定する」を押さない →「main へ Merge」の title は「競合を直すと押せます」（03 b）
   - 原因: `shared/mergeability.ts` の `conflictMergeReason` は merge の途中（`merging`）を区別せず、`CONFLICT_UNRESOLVED_REASON` を返す
   - 直し方: `merging` でマーカーが無いときは「Merge を確定する（Commit）と押せます」にする
7. **停止したタスクに「変更なしで完了にできます」**（新規・観点 1）
   - 再現: `FAIL` で落ちるタスク → 停止の帯の下に緑の「変更がありません · 変更なしで完了にできます · 完了にする」（11）
   - 原因: `TaskView.tsx` の `canCompleteEmpty` が、Agent が 0 以外の終了コードで止まったときも真になる
   - 直し方: 0 以外の終了コードで止まったときは、帯を「変更はありません。やり直すか Discard」にし、「完了にする」を主ボタンにしない
8. **追加の指示の回数と費用の食い違い**（新規・観点 5。上位 1 を直せば消える）
   - 再現: #4 の手順 → タスクの「追加の指示 1 回」・Stats の追加の指示に 1 が入るが、費用は 1 指示分（受け取ったのは別 Agent）
   - 直し方: 上位 1 で送り先をタスクの Agent に固定する。固定するまでは、送り先がタスクの Agent でなければ数えない
9. **「合格 1 件あたり」の補足と `passedCost`**（r16 上位 7 の残り・観点 3・5）
   - 再現: Stats の不具合修正 → 「$0.084 · 費用合計（不合格・Discard の費用を含む）÷ 合格件数」。「すべて」では分子に調査（変更なし）の費用も入るが、補足は触れない。API の `passedCost` から求めると不具合修正は $0.0774、すべては $0.0486
   - 直し方: 補足を「不合格・Discard・調査の費用を含む」にするか、`passedCost` ÷ 合格件数を並べて出す
10. **小さな残り**
    - Settings › Agents の Gemini「不明 · 版を確かめられない」と版の列 9.9.9 の食い違い（r16 から）
    - タスク画面の Merge の確認に、Workspace の確認にある「早送り／マージコミット」の選択が無い（13 と 03 の確認文）

## 最重要（3 件）

1. **タスクの Agent のすり替わり**（上位 1）。追加の指示が別のモデル・別の Agent に届き、状態・停止の帯・同時実行の数も別 Agent で決まる。「タスクごとにモデルを使い分ける」という製品の中心が、Workspace で Agent を 1 つ足すだけで崩れる
2. **起動を知らない Agent の使用量**（上位 2）。前回の再現手順は直ったが、割り当てがメモリの起動一覧に頼るため、Lineup の再起動や Terminal での手の起動で同じ誤りが戻る。テストは Lineup が起動した Agent だけを入力にしている
3. **Workspace から Merge して断られた後の行き止まり**（上位 3）。前回の「自分の側を残す解消」と同じ形で、画面の案内と Workspace の状態が合わない

## console・HTTP エラー

- 実データのサーバー（4352）で操作した画面（ホーム・タスク 6 状態・Workspace 4 つ・Stats・Settings 2 区分・承認ダイアログ・壊れた設定のダイアログ・New task の一覧）で、pageerror は 0。console error と HTTP エラーは、意図して起こした 409（競合・上限・止まった Agent）だけ
- 見本のサーバー（4351）は 0
- Vite の接続の雑音は前回と同じく除いている

## 未確認

- Electron のアプリ版
- 本物の Claude Code・Codex・Gemini CLI での実行。本物の Codex の `session_meta` に `pid` があるか（あれば上位 2 の Codex の (a) は外れる可能性がある。Gemini と (b) の再起動は pid に関係なく残る）
- 本物の Claude Code を Terminal から手で起動したときに、`--session-id` を渡さない記録の名前（擬似 Agent は新しい UUID にした。タスクの値は変わらなかった）
- 10 分以上の長時間の同時実行、Stats の 7・90 日の境目、`elapsedMs`

## 評価者の作業についての注記

- **本物の LLM CLI は起動していない**。サーバーの PATH から本物の claude・codex・gemini の入ったフォルダを外し、同名のリンクを擬似 Agent に向けたうえで、2 つのサーバーの起動前と、実データのサーバーの再起動の前に、`command -v claude codex gemini` が擬似 Agent のフォルダだけを指すことを確かめた（ログインシェルの PATH でも同じ）。Workspace の Terminal で手で打った `codex`・`gemini`・`claude` も、擬似 Agent のフォルダのリンクだった。止める直前のプロセスの一覧でも、動いていた Agent は擬似 Agent（`fakeclaude --model haiku --session-id …` など）とシェルだけだった。「再検出」（`POST /api/agents/rescan`）は押していない。Settings › Agents を開いたときの確認（`GET /api/agents/status`）はサーバーの PATH のまま `--version` を動かすので、動いたのは擬似 Agent だけ
- 擬似 Agent の変更は Codex の記録の日付のフォルダだけ（冒頭）。数え方には影響しない
- 擬似 Agent は複数行の指示を 1 行ずつ別の指示として扱う。「Agent に直させる」の指示を送ったタスク E は 6 指示分（$0.12）と数えられた。製品の誤りではないので減点には使っていない
- 上限 6 のときに作ろうとした 1 件は 409 で断られた（上限は正しく効いた）。数には入れていない
- 自分のサーバー（4351・4352、再起動後の 4352）は、起動した node（tsx）・その子の node と、そこから起動した擬似 Agent・シェルの PID だけを止めた。4330 には触れていない。pkill は使っていない
- ファイルを書いたのは scratchpad の `eval17/` の下（第16回の素材をコピーして使い、`eval16/` は変えていない）と、`docs/eval/review-r17.md`・`docs/eval/r17/` だけ。ai-workbench のソース・テスト・設定は変えておらず、git 操作もしていない。開発サーバーを動かしたため、Vite が `node_modules/.vite` に依存の最適化を書いた（前回までと同じ）
- 画像は 22 枚。ユーザー名・機械名・絶対パスは写っていない
