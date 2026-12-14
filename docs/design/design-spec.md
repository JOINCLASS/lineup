# Lineup 画面設計書 v2

- 2026-12-13 デザイン部。v1（同日）を CEO の指摘3点と第6回の外部評価（`dev/ai-workbench-review/review-r6-2026-12-13.md`）で改訂した。対象は `~/workspace/ai-workbench/src/web/`（Electron＋React。製品名は Lineup）。今の実装との差は `audit.md` の末尾「第6回の画面と設計 v1 の差」
- 見本: `mockups/` の HTML と PNG（各画面 1440×900 と 1280×800。`*-1440.png` `*-1280.png`）。部品の一覧は `states.png`

| 見本 | 中身 |
|---|---|
| `home` | Tasks（ホーム）。上に入力欄1つ（指示を書いた途中の状態） |
| `new-task` | どの画面からでも C で浮く入力。後ろはタスク画面。「Agent · モデル」の一覧を開いた状態 |
| `task-working` / `task-attention` / `task-conflict` / `task-discarded` | タスク画面の4つの状態（作業中・要対応・競合・Discard 済み） |
| `stats` | Stats（種類「不具合修正」を選んだ状態） |
| `agents` | Settings › Agents（使える・ログインが必要・不明・未導入） |
| `first-run` | 初回。使える Agent が1つも無いとき |
| `approve` | 設定ファイルの承認（全画面の帯・左の欄から開くダイアログ）。後ろの画面は `home-approval.html`（ホーム＋承認待ちの帯） |
| `states` | 部品と状態の一覧（ボタン・7状態・トースト・確認・⌘K・キー） |

- **CSS は `mockups/src/workbench.css` の1つだけ**。v2 で画面ごとの class もここに集めた（見本の HTML は `<style>` を持たない）。この CSS を `styles.css` の土台にし、class 名と入れ子をそのまま React の部品に移す（14 章の「構造の約束」）
- 見本の作り直し: `python3 mockups/src/make_task_pages.py`（タスク画面4状態を `_task.html` から作る）→ `python3 mockups/src/build.py`（アイコンと左の欄を差し込む）→ `node mockups/src/render.mjs`（2つの大きさで描き、横スクロール・文字の切れ・省略を数える）
- アイコンは lucide-react（ISC）から取り出した `mockups/src/icons.svg`。v2 で key-round・folder-open・arrow-up・tag・shield-check・pencil・square-terminal・circle-slash・octagon-alert ほかを足した
- 見本のデータ（sample-app・タスク・数字・版・パス）は架空。ホームの右下の「画面のデータは架空です」は見本だけの注記で、実装しない

## 0. 変更履歴

### v2（2026-12-13）

| # | 何を変えたか | なぜ | 章 |
|---|---|---|---|
| 1 | **New task のページをやめ、入力欄1つにした**。指示を書いて ⌘↵ で始める。題名は指示から自動で作り、タスク画面で直す。種類は指示から推定して札で出し、押せば変える。Agent · モデル・Base branch は入力欄の下の小さな選択。検証コマンドは承認済みのものを自動で使う | CEO 12/13「題名・指示文を分けるのは最近のツールから見て後退」。Cursor の Agent 入力・Codex・Claude Code のデスクトップ・GitHub Copilot のエージェント入力は、どれも入力欄1つ＋下の選択で始める | 8 |
| 2 | ホームの上に入力欄を常に置く。ほかの画面では C（左の欄の New task・⌘K も同じ）で同じ入力が浮く。始めても画面は移らない | 同上「画面を移らず始められるように」 | 8・9.1・9.2 |
| 3 | `/tasks/new` を無くす（開かれたらホームへ移して入力欄にフォーカス） | 1 の結果 | 2.1 |
| 4 | **Settings › Agents を新設**。各 Agent の状態（使える・ログインが必要・不明・未導入）、場所と版、導入・ログインのコマンド（コピー・Terminal で実行）、再検出 | CEO 12/13「Agent をどう使えるようにするか画面から分からない」 | 9.5 |
| 5 | **初回（使える Agent が0）の案内**をホームに出す | 同上 | 9.6 |
| 6 | 入力欄で使えない Agent を選ぼうとしたら、一覧の中で理由と「設定 →」を出して Agents へ移す（下書きは残す） | 同上 | 8.4 |
| 7 | 状態を5つから7つに（**競合**・**Discard 済み**を追加）。印と色は全画面で1つの対応表 | 第6回 −2（Discard が止まったと同じ）・−1（印が画面ごとに違う）・競合の後の次の手が無い | 7.6 |
| 8 | タスク画面の情報欄に**数字の4区画**（経過〔うち待ち〕・費用〔作業中は途中〕・変更・追加の指示）を足した | 第6回 −2（指示文・経過・トークン・費用・変更量が無い） | 9.3 |
| 9 | タスク画面から、そのタスクの Workspace の画面（そのファイルを開いた状態）へ直接行ける | 第6回 −3 | 9.3 |
| 10 | 競合の帯（Agent に直させる・Workspace で直す・もう一度 Merge・Discard） | 第6回 −1・直すべき点 13 | 9.3 |
| 11 | 設定の承認を、全画面の帯・左の欄・⌘K から同じダイアログで | 第6回 −2（承認が Workspace 画面の中だけ） | 9.7 |
| 12 | Stats の図を**選んだ種類だけ**にし、点に「Agent · モデル n件」、軸の目盛りと単位、推奨の点、凡例を付けた。上の数字に全体の合計を添えた | 第6回 −3（図が読めない）・−2（合計・合格1件あたりが無い） | 9.4 |
| 13 | 時刻は相対表示（3分前）＋ title に現地時刻 | 第6回（UTC の生の文字列） | 7.17 |
| 14 | Agent · モデルは表示名（`Claude Code · opus`）で、一覧の列を 200px にして切らない | 第6回（ID のまま切れる） | 7.8 |
| 15 | Base branch の初期値を「今のブランチ」に変えた（v1 は既定のブランチ）。ただし今のブランチが Lineup の作ったタスクのブランチなら既定のブランチにする | CEO 12/13 の指定。v1 の懸念（タスクのブランチの上に枝分かれを重ねる）は例外で防ぐ | 8.3 |
| 16 | 画面ごとに「構造の約束」（必ずある class と入れ子）を表にした | 第6回で、設計を実装したとしながら見本と大きく違う画面になったため | 14 |
| 17 | 左の欄の「要対応」に競合も入れる。Settings を左の欄の下から Settings のページへ | 7・4 の結果 | 2.2 |

### v1（2026-12-13）

最初の版。骨格（左の欄・上の帯）、色・文字・余白、部品、ホーム・New task（ページ）・タスク画面・Stats。

## 1. 何のための画面か（設計の軸）

使う人は、コードをほとんど書かないエンジニア。複数の Agent を同時に動かし、たまに Diff を読んで少し直す。画面でいちばん多い行動は次の順。

1. 一覧で「自分の手が要るタスク」（要対応・競合・入力待ち）を見つけて開く
2. Agent に答える・追加の指示を送る
3. Diff と検証結果を見て、Merge するか Discard するか決める
4. **指示を書いて新しいタスクを始める**。種類に合う Agent · モデルは実績から自動で選ばれ、必要なときだけ変える
5. ときどき Stats で、どの組み合わせが安くて品質が良いかを確かめる

ここから決めたこと:

- **新しいタスクは「C → 書く → ⌘↵」の3手**で始まる。最新の AI ツールより手数の多い作り方にしない（8.6 の手数の表）。入力に要るのは指示だけで、ほかは推定・推奨・今のブランチ・承認済みの設定で埋める
- **左の欄はタスクのためにある**。主ボタンは New task。下に要対応（要対応・競合・入力待ち）と作業中のタスクを常に出す
- **Workspace は表に出さない**。タスクと一緒に自動で作られる。タスク画面から、そのタスクの Workspace の画面へ1クリックで行ける
- **数字は比べられる形で出す**。費用・合格率・時間は等幅の数字で右に揃え、推奨は理由（決め方）と一緒に出す
- **状態は形＋色＋文字**の3つで表し、全画面で同じ印を使う

## 2. 情報設計

### 2.1 画面とアドレス

| 画面 | アドレス | 左の欄の現在地 | 備考 |
|---|---|---|---|
| Tasks（ホーム） | `/` | Tasks | 上に入力欄、下に状態ごとのグループで全タスク |
| New task | なし（`/tasks/new` は `/?compose=1` へ移し、入力欄にフォーカス） | — | ホームの上の入力欄、またはどの画面でも C で浮く入力（9.2） |
| タスク画面 | `/tasks/:id` | 左の欄のそのタスクの行 | |
| Stats | `/stats?kind=…&range=30d` | Stats | 種類と期間をアドレスに持つ |
| Workspaces | `/workspaces` | Workspaces | |
| Workspace の画面 | `/workspaces/:id?file=<パス>` | Workspaces | `file` があればそのファイルを開いた状態で始める（タスク画面から来るとき） |
| Settings | `/settings/:section`（`general` / `agents` / `tasks` / `config` / `keys`）。`/settings` は `general` | Settings（左の欄の下） | ページ。ダイアログにしない |

### 2.2 左の欄（幅 240px、全画面で同じ）

| 部分 | 高さ・寸法 | 中身 |
|---|---|---|
| タイトルの帯 | 48px。左 80px は macOS の信号ボタン。帯全体を窓のドラッグ範囲に（ボタンは `no-drag`） | リポジトリの切り替え（頭文字 18px＋名前 13px/600＋chevron-down）、右端に検索（⌘K） |
| New task | 32px、幅いっぱい、primary、下に 12px | plus＋「New task」＋右端にキー `C`。押すと 9.2 の浮かせた入力（ホームでは上の入力欄にフォーカス） |
| ナビ | 1行 30px、角丸 6px | Tasks（全件数）・Stats・Workspaces（件数） |
| 要対応 | 見出し 28px（右に件数の丸＝橙）、行 30px | 状態が要対応・競合・入力待ちのタスク。この順。印＋題名（省略、title に全文） |
| 作業中 | 同上（件数の丸は灰） | 状態が作業中のタスク |
| 下の欄 | 上に線、内側 12px | ①設定の承認待ちがあるときだけ `.side-alert`（shield-check＋「設定の承認待ち」＋件数。押すと 9.7）②「Agent n / 上限 実行中」と「今日 $x」③上限の数だけ区切った棒（4px）④Settings（`/settings/general`）と右端にキー `?` |

- 停止・完了・Discard 済みは左の欄に出さない。0 件の見出しは出さない
- n は Agent のプロセスが動いているタスク（要対応・競合・入力待ち・作業中）の数。上限は `maxConcurrentTasks`
- 「今日 $x」は今日作ったタスクの費用の合計（費用が取れないタスクは足さない。1件も無ければ出さない）

### 2.3 本文の上の帯

高さ 48px、左右 24px、下に線。左に画面名（14px/600）かパンくず、右に操作（28px）。一つの帯に primary は1つだけ。

帯のすぐ下に**状態の帯**（7.20）を最大1本出せる。全画面で共通に出るのは「設定の承認待ち」だけで、タスク画面ではタスクの状態の帯が優先（承認待ちは左の欄の `.side-alert` で足りる）。

### 2.4 ⌘K（コマンド）

v1 のまま（上から 96px、幅 560px、入力 48px、候補 36px）。v2 で足すもの:

- 入力した文字がどの操作・タスクにも当たらないときも、**先頭に「「入力した文」で開始」**を出す（`⌘↵`）。選ぶと、その文を指示として入力欄と同じ初期値（8.2〜8.5）で始める。⌘K から3手（⌘K・書く・⌘↵）
- 操作に「設定を承認」（承認待ちがあるときだけ）、「Agents を開く」、「再検出」を足す

## 3. 寸法

| 項目 | 値 |
|---|---|
| 想定する窓 | 1280〜1920px（最小 1200×720）。見本は 1440×900 と 1280×800 で描いて、横スクロール0・文字の切れ0を数えた |
| 枠の高さ | `grid-template-rows: minmax(0, 1fr); height: 100vh`、左の欄・本文は `min-height: 0` |
| 左の欄 | 240px |
| 本文の上の帯 | 48px |
| 状態の帯 | 最小 44px（2行のときは中身の高さ。上下 8px） |
| 入力欄（ホーム） | 外側の上下 16px・左右 24px。入力 14px/22px・最小 2行（44px）・最大 220px で止めて中を流す。下の選択の列 34px |
| 浮かせた入力 | 幅 680px（窓 1366px 未満は 640px）、上から 96px、角丸 12px。入力は最小 88px |
| 一覧の行 | 36px（グループ見出し 36px、列見出し 32px） |
| 表の行 | 40px（見出し 32px）。選択の箱の中の行は 36px |
| ボタン | 28px（標準）／32px（md）／24px（sm: 帯・区画の中の小さな操作） |
| 入力欄の下の選択（`.opt`） | 26px、左右 8px、12px/500 |
| 入力・選択 | 32px |
| 角丸 | 4px（札・キー）／6px（ボタン・入力・行）／8px（枠・入力欄・選択の箱）／12px（ダイアログ・⌘K・浮かせた入力） |
| 影 | 重なる部品（トースト・ダイアログ・⌘K・選択の箱・浮かせた入力）だけ `0 8px 24px rgb(0 0 0 / .45)`。ほかは線で区切る |
| アイコン | 16px（ボタン・ナビ）、14px（行・札・状態・選択）、12px（選択の chevron） |

## 4. 色（:root の変数）

v1 のまま（`mockups/src/workbench.css` の `:root`）。v2 で足したもの:

```css
--status-conflict: #b58cf5;   /* 競合。本文の上で 7.0:1、--bg-active の上で 5.9:1 */
--status-discarded: #8d919a;  /* Discard 済み。中立の灰（--status-neutral と同じ値。形で区別） */
```

状態の帯の地と線（7.20）は各状態の色の 10% と 35%。承認待ちは `--accent` の 10% と 35%。

色の決まり（v1 に足す）:

- 費用が取れない値は「—」を `--text-tertiary` で出し、title に理由（「gemini-2.5-flash の単価が未設定」）。0 と書かない
- 推奨は `--accent-text`（札・図の点と名前）。状態の色を推奨に使わない

## 5. 文字

v1 のまま（書体は system-ui＋SF Mono、外部配信から読まない。`--text-xs` 11 〜 `--text-2xl` 24、太さ 400/500/600、700 は使わない）。

| 変数 | px / 行の高さ | 使う所（v2 で足したもの） |
|---|---|---|
| `--text-md` | 14 / 22 | 入力欄の指示、Settings の説明文、初回の本文 |
| `--text-lg` | 16 / 24 | タスク画面の数字の4区画の値、ダイアログ・初回の見出し |
| `--text-sm` | 12 / 16 | 入力欄の下の選択、選択の箱の行、図の文字（目盛り・点の名前・軸名） |

## 6. 余白

v1 のまま（4/8/12/16/20/24/32/48。アイコンと文字の間の 6px だけ例外）。

## 7. 部品

React の部品名と、見本の class。v1 から変えないもの（7.1 ボタン・7.2 Kbd・7.3 入力・7.4 チップ・7.7 札・7.9 グループ見出し・7.10 表・7.12 読み込み中・7.14 トースト・7.15 確認ダイアログ）は v1 の決まりをそのまま使う。下は v2 で変えた・足したもの。

### 7.1 ボタン `Button`（`.btn`）— 追記

- `sm`（`.btn.sm`）: 高さ 24px、左右 8px、12px。区画の見出しの「再実行」、Diff の帯の「Workspace で開く」、コマンドの「コピー」「Terminal で実行」
- 中身は必ず `display: inline-flex; align-items: center; gap: 6px`。アイコンを文字の上にずらさない（第6回の「✓検証を実行」）
- 帯の中の並び: 通常 → danger → primary（primary は右端）

### 7.5 Agent · モデルの一覧 `AgentModelList`（`.popover` の中の `.combo`）

v1 の「ラジオの表」（New task のページの右列）を、入力欄の下の選択から開く**選択の箱**に移した。見本 `new-task.png`。

| 部分 | 寸法 | 中身 |
|---|---|---|
| 箱 | 幅 480px、角丸 8px、地 `--bg-elevated`、影。開いた選択のすぐ下（4px）、左端をそろえる | |
| 探す | 36px | search＋「Agent · モデルを探す」。文字を打つと絞る |
| 群の見出し | 28px、12px `--text-tertiary` | 「{種類}の実績」＋右に「過去 30 日」 |
| 列見出し | 28px | ✓（16px）｜Agent · モデル｜件数（36px）｜合格率（52px）｜平均費用（60px）。数字は右揃え |
| 行 | 36px、12px、等幅の数字 | 選んでいる行は地 `--bg-active`＋✓（`--accent-text`）。名前は `<b>Agent</b> · モデル`（Agent 13px/500）。推奨の行に札「推奨」。実績が `minCount` 未満は数字の代わりに黄の札「実績不足」、0 件は「実績なし」、費用が取れないものは平均費用を「不明」 |
| 使えない群 | 見出し「使うには設定が要る」、行は名前を透明度 .55 | 右に理由（「ログインが必要」「未導入」「不明」）＋リンク「設定 →」（`/settings/agents#<id>`）。選べない（`aria-disabled`） |
| 下の段 | 12px `--text-tertiary` | 決め方「推奨は、{minCount} 件以上・完了率 {x}% 以上・検証合格率 {y}% 以上のうち平均費用がいちばん低い組み合わせ。」＋「Stats で見る」。推奨が無いときは理由（`RecommendResult.reason`） |

- 並び: 推奨 → 件数の多い順 → 実績なし → （群を分けて）使えないもの
- `role="listbox"`、↑↓ で移動、↵ で決める、Esc で閉じる（入力欄へフォーカスを戻す）
- 一覧に無いモデルを使う設定（`allowCustomModel`）のときは、使える群の最後に「モデル名を入力」の行

### 7.6 状態の印 `TaskStatus`（全画面で1つの対応表）

| 状態（値） | 文字 | 印（14px） | 色 | どんなとき |
|---|---|---|---|---|
| `attention` | 要対応 | lucide `CircleAlert` | `--status-attention` | Agent が人の判断（許可・信頼・ログイン）を待っている |
| `conflict` | 競合 | lucide `TriangleAlert` | `--status-conflict` | 最後の Merge が競合で失敗し、その後 Workspace が変わっていない |
| `waiting` | 入力待ち | lucide `CirclePause` | `--status-waiting` | Agent が次の指示を待っている |
| `working` | 作業中 | 自作（円の線＋右半分の塗り。`build.py` の `s-working`） | `--status-working` | Agent が動いている |
| `stopped` | 停止 | lucide `CircleStop` | `--status-stopped` | Agent のプロセスが終わった（終了コード ≠ 0 か、人が止めた） |
| `done` | 完了 | lucide `CircleCheck` | `--status-done` | Merge した |
| `discarded` | Discard 済み | lucide `CircleSlash` | `--status-discarded` | Discard した（`outcome: 'abandoned'`） |

- 印は**1つの部品 `TaskStatusIcon` からだけ**出す（ホームの行・グループ見出し・左の欄・タスク画面の帯とパンくず・Terminal のタブ・⌘K）。画面ごとに別のアイコンを書かない
- `shared/task.ts` の `TASK_STATES` に `conflict` と `discarded` を足し、`deriveTaskState` で: 完了かつ `outcome: 'abandoned'` → `discarded`、Merge の競合が記録されていて以後 Workspace に変更が無い → `conflict`
- 並び（ホームのグループ・左の欄）: 要対応 → 競合 → 入力待ち → 作業中 → 停止 → 完了 → Discard 済み
- 点滅・回転・脈打つ動きは付けない
- 検証の結果: 合格 `CircleCheck`（緑）、失敗 `CircleX`（赤）、未実行 `CircleDashed`＋「未実行」（灰）、実行中 `CircleDashed`＋「実行中」（青）
- Agent の使える状態（9.5）は別の対応表で、タスクの状態の印を流用しない

### 7.8 一覧の行 `TaskRow`（ホーム）— 変更

- 列: `20px minmax(0,1fr) 96px 200px 128px 72px 64px 64px`、間 16px（状態｜題名｜種類｜Agent · モデル｜Diff｜検証｜経過｜費用）。窓 1366px 未満は種類を隠して `20px minmax(0,1fr) 200px 120px 64px 56px 64px`
- **Agent · モデルは表示名**: `<b>{Agent の label}</b><span>· {モデルの label（無ければ ID）}</span>`。200px は「Gemini CLI · gemini-2.5-flash」が切れない幅（1280・1440 で確かめた）。ID（`claude / opus`）を出さない
- 理由（題名の右、12px、状態の色）は 12 文字までの短い文にする（「コマンドの許可待ち」「README.md で競合」「終了コード 1」）。長い説明はタスク画面の帯へ
- 費用: 取れれば「$0.62」、作業中は途中の値（タスク画面と同じ）、取れなければ「—」（title に理由）
- 始めたばかりの行（このウィンドウで今始めたもの）は地 `rgb(47 107 232 / .07)`（`.row.new`）。開くか、次に一覧を読み直すまで。動かさない

### 7.11 空の状態 `EmptyState` — 変更

| 画面 | 見出し | 本文 | ボタン |
|---|---|---|---|
| Tasks（Agent はあるがタスク0） | まだタスクがありません | 上の欄に指示を書いて ⌘↵ を押すと、Agent が専用の Workspace で作業を始めます。題名と種類は指示から自動で付き、あとで直せます。 | なし（入力欄にフォーカスを置く） |
| Tasks（使える Agent が0） | 9.6 の初回の案内 | | |
| タスク画面（Discard 済み） | Diff と Terminal はありません | Discard で Workspace {名前} を削除しました。左の数字と検証の結果は Stats の実績に残ります。／同じ指示を別の Agent · モデルで試すときは「指示を複製して書き直す」を押します。 | なし（帯にある） |

ほかは v1 のまま（Stats・Diff・Workspaces・絞り込みで0件）。

### 7.13 エラー `ErrorBanner` — 変更

印を `OctagonAlert`（`--status-stopped`）に変える（`TriangleAlert` は状態「競合」に使うため）。

### 7.16 フォーカスとキーボード — 変更

| キー | 動き | 画面 |
|---|---|---|
| `C` | 指示を書く（ホームは上の入力欄へ、ほかは浮かせた入力） | 全画面 |
| `⌘↵` | 開始（入力欄）／追加の指示を送る（タスク画面） | 入力欄・タスク画面 |
| `⌘⇧↵` | 開始して、そのタスク画面を開く | 入力欄 |
| `Tab` / `⇧Tab` | 入力欄 → 種類 → Agent · モデル → Base branch → 開始 の順に移る。選択の上で `↵` か `Space` で開く | 入力欄 |
| `⌘K` | コマンド（文を打って ⌘↵ でも開始） | 全画面 |
| `J` / `K`、`↵` | 一覧の行を移動、開く | Tasks |
| `/` | 題名で絞り込む | Tasks |
| `G` `T` / `G` `S` / `G` `W` | Tasks / Stats / Workspaces へ | 全画面 |
| `⌘J` | Terminal（Agent）にフォーカス | タスク画面 |
| `Esc` | 閉じる。入力欄ではフォーカスを外す（下書きは残す） | 全画面 |
| `?` | キーの一覧 | 全画面 |

1文字のキー（C・J・K・G・/・?）は、入力欄・textarea・Terminal・Monaco にフォーカスがあるときは効かせない。

### 7.17 時刻 `RelativeTime`（新設）

- 表示は相対（「40秒前」「3分前」「2時間前」「昨日 14:20」「12月10日」）。7日を超えたら日付
- `title` に現地時刻の絶対表記（「2026年12月13日 14:17」）。下に 1px の点線（`.rel-time`）でホバーできることを示す
- UTC の生の文字列（`2026-12-13T11:48:52.165Z`）を画面に出さない
- 1分ごとに描き直す

### 7.18 入力欄 `Composer`（新設）

ホームの上・浮かせた入力・タスク画面の追加の指示で**同じ部品**を使う（`.composer`）。

| 部分 | class | 寸法 | 中身 |
|---|---|---|---|
| 枠 | `.composer` | 地 `--bg-elevated`、枠 `--border`、角丸 8px。フォーカス中は枠 `--accent`＋3px の薄い輪 | |
| 入力 | `.composer-input`（textarea） | 14px/22px、内側 12px 16px 4px。最小 2行、最大 220px（超えたら中を流す）。枠なし・リサイズの印なし | placeholder「Agent への指示を書く。⌘↵ で開始」 |
| 下の列 | `.composer-bar` | 内側 4px 8px 8px、項目の間 4px | 左から: 種類 `.opt.kind`、Agent · モデル `.opt`、Base branch `.opt`、検証 `.opt.static`、`.spacer`、`.composer-meta`（「Agent 5 / 6 実行中」「⌘↵ 開始」）、開始ボタン（primary・アイコンだけ 28px・arrow-up） |
| 小さな選択 | `.opt` | 26px、左右 8px、角丸 6px、12px/500、地なし。乗ると地 `--bg-active` | アイコン 14px＋値＋chevron 12px。種類は枠あり（推定中は点線 `.inferred`、決めたら実線） |

- 追加の指示（タスク画面）は `.composer.reply`: 1行（最小 38px）で、右に「⌘↵ 送信」と送信ボタン。下の選択は出さない
- 文字が空のとき開始・送信のボタンは無効（`disabled`）

### 7.19 選択の箱 `Popover`（新設）

種類・Agent · モデル・Base branch の選択に使う。`.popover`（地 `--bg-elevated`・枠・角丸 8px・影）。中は `.pop-search`（36px）・`.pop-group`（28px）・`.pop-item`（32px）・`.pop-foot`。選ぶと閉じて入力欄にフォーカスを戻す。

- 種類: 設定の `taskKinds` を並べ、推定した種類に「推定」と理由（「『直して』から」）を右に出す
- Base branch: 探す＋ブランチの一覧。今のブランチに「今のブランチ」、既定のブランチに「既定」の札

### 7.20 状態の帯 `StatusBand`（新設。v1 の「理由の帯」を一般化）

`.band.{attention|waiting|conflict|discarded|approval}`。最小 44px、左右 24px、下に線。左に印 14px、中に1〜2行（`.main-line` 13px・省略、`.sub-line` 12px `--text-secondary`）、右に操作（`.acts`、primary は1つまで）。

### 7.21 コピーできるコマンド `CommandLine`（新設）

`.cmd`: 高さ 36px、地 `--bg-inset`、枠、角丸 6px、等幅 12px。左に `$`（`--text-tertiary`）、コマンド（省略しない幅を取る）、右に「コピー」（ghost sm）と「Terminal で実行」（通常 sm）。コピーしたらボタンの文字を 2 秒だけ「コピーしました」に変える（動きは付けない）。

## 8. New task（入力欄1つ）

### 8.1 始め方

| 入口 | 何が起きるか | 手数 |
|---|---|---|
| ホームの上の入力欄 | 押すか `C` でフォーカス → 書く → `⌘↵` | 3 |
| どの画面でも `C`（左の欄の New task も同じ） | 9.2 の浮かせた入力が開く → 書く → `⌘↵`。後ろの画面はそのまま | 3 |
| ⌘K | 文を打つ → 先頭の「「…」で開始」で `⌘↵` | 3（⌘K・書く・⌘↵） |
| タスク画面の「…」→「指示を複製して書き直す」／Discard 済みの帯 | 浮かせた入力に同じ指示と同じ種類が入る | 2（押す・⌘↵） |

始めても画面は移らない（`⌘⇧↵` のときだけ、そのタスク画面へ）。始めたら入力欄を空にし、トースト「開始しました」＋「開く ↵」を 4 秒出す。一覧には新しい行が `.row.new` で出る。

### 8.2 題名（自動・あとで直せる）

- 指示の最初の文（最初の「。」「.」「改行」まで）を題名にする。40 文字を超えたら 40 文字で切って「…」。前後の空白を取る
- 入力欄に題名の欄は出さない
- タスク画面のパンくずの題名を押すと、その場で入力に変わる（pencil 14px を常に `--text-tertiary` で添える）。`↵` で保存、`Esc` で戻す。title に「題名を直す（指示から自動で作りました）」

### 8.3 下の選択の初期値

| 選択 | 初期値 | 変え方 |
|---|---|---|
| 種類 `.opt.kind` | 指示の言葉から推定（下の表）。当たらなければ前回の種類。推定のあいだは点線の枠 | 押して選ぶ（`.popover`）。選んだら実線になり、以後は指示を書き換えても推定し直さない |
| Agent · モデル | その種類の推奨（Stats と同じ `recommend`）。推奨が無ければその種類で前回使った組み合わせ、それも無ければ前回の組み合わせ、それも無ければ使える Agent の既定のモデル。推奨のときだけ札「推奨」 | 押して 7.5 の一覧から選ぶ。人が選んだら、種類を変えても動かさない |
| Base branch | 今のブランチ。ただし今のブランチが Lineup の作ったタスクのブランチ（`task/…`）なら既定のブランチ（`origin/HEAD`、無ければ main） | 押して選ぶ |
| 検証 `.opt.static` | 承認済みの `verifyCommands` の先頭。1つなら押せない表示だけ、2つ以上なら押して選べる、0 なら出さない | 設定が承認待ちなら「検証: 承認待ち」と出し、押すと 9.7 |

種類の推定（既定。`taskKinds` に `keywords` を書けば上書きできる）:

| 種類 | 指示にある言葉（どれか） |
|---|---|
| 不具合修正 | 直して・直す・修正・バグ・落ちる・エラー・失敗する・fix |
| テスト追加 | テスト・test・再現する（「テストも足す」だけのときは不具合修正を優先） |
| リファクタ | まとめる・整理・リファクタ・分ける・重複・refactor |
| 調査 | 調べて・原因・なぜ・確かめて・調査 |
| ドキュメント | README・ドキュメント・手順・説明を書く・docs |
| 機能追加 | 追加・足して・作って・できるように・対応する（ほかに当たらないとき） |

### 8.4 使えないとき

| 場合 | 出し方 |
|---|---|
| 指示が空 | 開始ボタンを無効 |
| 選んでいる Agent が使えない（前回使ったが、いまログインが必要など） | `.opt` の値を `--status-waiting` の色にし、`⌘↵` で開始せず 7.5 の一覧を開いて理由を見せる |
| 一覧で使えない Agent を選ぼうとした | 選べない。行の「設定 →」で `/settings/agents#<id>` へ。下書き（指示・選択）は保存し、戻ると入力欄が元の中身で開く。その Agent が使えるようになっていれば選んだ状態にする |
| 使える Agent が0 | 入力欄を出さず、9.6 の初回の案内 |
| 同時実行の上限 | 開始ボタンを無効にし、`.composer-meta` を「上限 6 / 6」（`--status-waiting`）、title「タスクを終えるか Discard すると始められます」 |
| 設定の承認待ち | 入力は使える（組み込みの Agent と承認済みの値で）。検証の選択に「承認待ち」 |
| 開始に失敗 | 入力欄は消さない。入力欄の上に 7.13 の1行 |

### 8.5 下書き

入力欄の中身と選択は、リポジトリごとに保存する（`localStorage`）。`Esc` で閉じても、画面を移っても残る。開始したら消す。

### 8.6 手数の比べ（新しいタスクを始めるまで）

| 版 | 始め方 | 手数 | 文字の欄 | 画面の移動 |
|---|---|---|---|---|
| 第6回の実装 | New task → 題名 → 指示 → 種類（開く・選ぶ）→ Agent → モデル → 作成 | 8 | 2 | 2（作成画面へ・タスク画面へ） |
| 設計 v1 | C → 題名 → Tab → 指示 → 種類のチップ → ⌘↵ | 6 | 2 | 2 |
| **設計 v2** | **C → 指示 → ⌘↵**（種類・Agent · モデル・Base branch・検証は自動。変えるときだけ各 +2） | **3** | **1** | **0** |

比べた相手（2026-12 時点、作法だけ借りる）: Cursor の Agent 入力、ChatGPT の Codex 画面、Claude Code のデスクトップ、GitHub Copilot のエージェント入力。どれも「入力欄1つ＋下の小さな選択（モデル・ブランチ・環境）＋送信」で、題名の欄は無い。

## 9. 画面ごとの配置

### 9.1 Tasks（ホーム）— 見本 `home-*.png`

| 区画 | 寸法・配置 | 部品 |
|---|---|---|
| 上の帯 | 48px | 「Tasks」＋チップ（すべて／進行中／完了・件数）＋右に ghost「Agent」「種類」（filter）・search のアイコンボタン（`/`） |
| 入力欄 | `.home-compose`: 上下 16px・左右 24px、下に線。幅は本文いっぱい | `.composer`（7.18） |
| 列見出し | 32px | 7.8 |
| 一覧 | グループ見出し 36px（sticky）＋行 36px。並びは 7.6 の順。完了が 10 を超えたら完了を畳む。Discard 済みは初めから畳む | `.group-head`・`.row` |
| 下の帯 | 36px、12px `--text-tertiary` | `J K 移動 · ↵ 開く · C 指示を書く · / 絞り込み · ⌘K コマンド` |

- 承認待ちのときは上の帯と入力欄の間に `.band.approval`（9.7）
- 状態: 初回（9.6）／タスク0（7.11）／読み込み中（行の形の帯3行。入力欄はすぐ使える）／エラー（列見出しの上に 7.13、一覧は前回の内容を残す）

### 9.2 浮かせた入力 — 見本 `new-task-*.png`

| 区画 | 寸法・配置 | 部品 |
|---|---|---|
| 幕 | 窓全体、`--overlay` | `.overlay-layer` |
| 箱 | 幅 680px（1366px 未満 640px）、上から 96px、中央、角丸 12px、影 | `.quick-compose` |
| 見出しの帯 | 40px、下に線 | 「New task」（12px/500）＋リポジトリ名＋右に `Esc` |
| 入力 | 最小 88px（4行）、内側 16px 20px | `.composer`（枠なし） |
| 下の帯 | 36px、上に線、12px `--text-tertiary` | 左「開始するとすぐに Agent が動きます（いま 5 / 6 実行中）」、右「⌘⇧↵ 開始して開く」 |

- 開いたら入力にフォーカス。下書きがあれば入れて、文の最後にカーソル
- 開始したら閉じてトースト。`Esc` か幕を押すと閉じる（下書きは残す）
- `role="dialog"`・`aria-modal`・Tab を閉じ込める・閉じたら元の場所へフォーカスを戻す

### 9.3 タスク画面 — 見本 `task-*-*.png`

```
┌ 上の帯 48px: Tasks › 題名 ✎ [状態]                 [検証を実行] [Discard] [Merge] […] ┐
├ 状態の帯（要対応・入力待ち・競合・Discard 済みのとき）                                ┤
├ 情報欄 320px ─────────┬ Diff（残りの高さ）──────────────────────────────────────────┤
│ 指示（4行で省略）       │ 帯 40px: ファイル名 +18 −6   [Diff|File] [Workspace で開く] [⧉] │
│ 数字の4区画             │ Monaco の Diff                                           │
│ 詳細（定義の表）        ├ Terminal（既定 360px、境目で高さを変えられる）──────────────┤
│ 検証                    │ 帯 40px: [Agent ●] [Shell] [+]               [Agent を停止] │
│ Diff のファイル一覧     │ 出力                                                     │
│                        │ 追加の指示（1行、⌘↵）                                      │
└────────────────────────┴─────────────────────────────────────────────────────────┘
```

情報欄（幅 320px、区画は上下 16px 左右 20px、区画の間は線）:

| 区画 | 中身 |
|---|---|
| 指示 | 13px/20px で 4 行まで、「すべて表示」で開く |
| 数字の4区画 `.figures` | 1つの枠（角丸 6px）を十字に4つに区切る（カードを並べない）。各区画: 項目名 12px `--text-tertiary`、値 16px/600 等幅、下に補足 12px。**経過**（値: 経過時間、補足: 「うち待ち 6分」＝人の返事を待った時間）、**費用**（値: $0.62、補足: 「入力 182k · 出力 21k」。作業中は項目名の右に札「途中」（`.live-tag`）を付け 10 秒ごとに更新。単価が無ければ値「—」・補足「単価が未設定」）、**変更**（値: 3 files、補足: +42 −11。Base branch との merge-base 比較で、Merge の後も同じ値）、**追加の指示**（値: 1 回、補足: 最後に送った相対時刻） |
| 詳細 `.dl` | 種類（札。押すと選び直せる）、Agent（`Claude Code · opus`）、Base branch、**Workspace（folder-open＋名前のリンク → `/workspaces/:id`）**、Setup、作成（7.17） |
| 検証 | 見出しの横に合否＋相対時刻、右に「再実行」（ghost sm）。コマンド（等幅）と出力の末尾 3 行（`--bg-inset`）。未実行なら「未実行」＋右に「検証を実行」、下に「Merge するには検証の合格が要ります」 |
| Diff | 見出しの横に「3 files · +42 −11」（競合があれば「· 競合 1」）。ファイルの行 30px: 状態の文字（M 黄・A 緑・D 赤・**C 紫＝競合**）＋パス（頭の方を省略）＋増減＋右に arrow-up-right（乗ったとき・選んでいるときだけ見える。押すと `/workspaces/:id?file=<パス>`）。行そのものを押すと右の Diff にそのファイル |

右の作業面:

- Diff: 変更があれば**最初のファイルを開いた状態で始める**。帯にファイル名・増減・Diff / File の切り替え（チップ）・**「Workspace で開く」**（ghost sm、folder-open。そのファイルを Workspace の画面で開く）・パスのコピー
- Terminal: v1 のまま。追加の指示は `.composer.reply`（7.18）

状態ごとの違い（見本の4状態）:

| 状態 | 状態の帯 | 上の帯の操作（左から） | Merge | 右の作業面 |
|---|---|---|---|---|
| 作業中 `task-working` | なし | 検証を実行・Discard・Merge・… | 無効（title「Agent が作業中です。終わると押せます」） | Diff＋Terminal（出力の最後に処理中の行） |
| 要対応 `task-attention` | `.band.attention`: 印＋理由（`attentionReason`、コマンドは `<code>`）＋「Terminal で答える ⌘J」 | 同上 | 押せる（検証が合格のときだけ。不合格なら無効＋title） | Diff＋Terminal（確認の画面） |
| 入力待ち | `.band.waiting`: 「Agent が次の指示を待っています」＋「Terminal で答える ⌘J」 | 同上 | 同上 | 同上 |
| 競合 `task-conflict` | `.band.conflict`（2行）: 1行目「main に Merge できませんでした。{ファイル} が main の変更と競合しています」、2行目「Agent に直させるか、Workspace で直してから、もう一度 Merge します。やめるときは Discard。」。右に「Workspace で直す」（通常）・「**Agent に直させる**」（primary） | 検証を実行・Discard・**もう一度 Merge（通常。primary は帯の方）**・… | もう一度 Merge | Diff の帯の下に `.code-note`「10〜12 行目は main でも変わっています（{コミット} 「{件名}」）」。Diff のファイル一覧で競合のファイルが先頭 |
| 停止 | なし（Terminal の中に「Agent は停止しています」＋終了コード） | 検証を実行・Discard・Merge・… | 検証が合格なら押せる | Diff＋Terminal（「指示を変えて書き直す」の通常ボタン） |
| 完了 | なし | …だけ | — | Diff（Merge した変更）＋Terminal（読み取りだけ） |
| Discard 済み `task-discarded` | `.band.discarded`: 「このタスクは {相対時刻} に Discard しました。Workspace とブランチは削除済みです」＋「指示を複製して書き直す」（通常） | …だけ | — | 7.11 の空の状態。情報欄の Workspace は灰色の名前＋「削除済み」（リンクにしない）、Diff の一覧は灰色で開けない |

- 「Agent に直させる」: Agent に決まった指示を送る（「Base branch {main} を取り込み、{ファイル} の競合を解いて、検証（{コマンド}）が通るまで直してください」）。状態は作業中に戻る
- 「Workspace で直す」: Workspace で Base branch を取り込み（競合の印が入る）、最初の競合のファイルを開いた Workspace の画面へ
- 「指示を複製して書き直す」: 9.2 の浮かせた入力に同じ指示と同じ種類を入れて開く（Agent · モデルは推奨から選び直す）
- 状態: 読み込み中（情報欄に帯、Diff・Terminal は空の枠）／タスクが無い（7.11 の形で「このタスクは見つかりません」＋「Tasks へ」）

### 9.4 Stats — 見本 `stats-*.png`

| 区画 | 寸法・配置 | 中身 |
|---|---|---|
| 上の帯 | 48px | 「Stats」＋種類のチップ（すべて＋`taskKinds`、件数つき）、右に期間（`.select.sm`、過去 7 / 30 / 90 日・すべて） |
| 本文 | 外周 24px、最大幅 1240px、区画の間 24px | |
| 上の数字 `.summary` | 1つの枠を5つに区切る | タスク（件、補足「全体 66 件」）・完了率（補足「完了 25 · Discard 2」）・検証合格率（補足「合格 23 / 検証 27」）・**費用の合計**（補足「全体 $21.14」）・**合格1件あたりの費用**（補足「費用が取れない 3 件を除く」）。値 24px/600 |
| 2列 `.split` | `minmax(0,1fr) 400px`、間 24px | 左「費用と合格率」、右「種類ごとの推奨」 |
| 費用と合格率 | 枠の中に SVG（高さ 276、幅は枠いっぱい）＋凡例＋注記 | **選んでいる種類だけ**（「すべて」のときは件数のいちばん多い種類。見出しの補足に種類名）。横軸＝1件あたりの平均費用（USD）、$0.00 から最大値を切り上げた値まで 4〜5 目盛り（「$0.20」）、軸名「1件あたりの平均費用（USD）」。縦軸＝検証合格率、最小値を 10% で切り下げた値〜100%、10% 刻み、軸名「合格率」。基準（`minPassRate`）に点線。点は半径 5、`minCount` 以上は塗り・未満は線だけ、**推奨の点は `--accent-text`**、ほかは `--text-secondary`。**点の名前は「Agent · モデル n件」**（推奨は「· 推奨」も）。名前は右・左・上・下から重ならない位置を選ぶ。文字は 12px（本文より大きくしない）。凡例（推奨・3 件以上・3 件未満・基準）。費用か検証が無い組み合わせは描かず、注記に名前と件数 |
| 種類ごとの推奨 | 表（種類 12px｜推奨の Agent · モデル｜平均費用） | 選んでいる種類の行は地 `rgb(47 107 232 / .07)`。推奨なしは理由を1文 |
| 組み合わせ | 見出し「{種類}の組み合わせ」＋補足「完了または Discard したタスクを数えます。時間は Agent が動いていた時間」。表: Agent · モデル（札: 推奨・実績不足・費用不明）｜件数｜完了率｜検証合格率（棒つき）｜平均時間｜追加の指示｜平均費用｜合格1件あたり | 推奨の行を先頭、ほかは件数の多い順。「すべて」のときは v1 と同じく種類の列を先頭に足す |

- 平均時間は Agent が動いていた時間（人の返事を待った時間を除く）で数える。分けて記録できるまでは見出しの title に「人の返事を待った時間を含む」と書く
- 費用が取れない組み合わせ（単価が未設定など）は推奨の候補から外し、表に札「費用不明」、平均費用・合格1件あたりを「—」

### 9.5 Settings › Agents — 見本 `agents-*.png`

| 区画 | 寸法・配置 | 中身 |
|---|---|---|
| 上の帯 | 48px | パンくず `Settings › Agents`、右に「確かめた時刻 2分前」（7.17）と「再検出」（通常・refresh-cw） |
| 左の区分 `.subnav` | 幅 200px、右に線、内側 16px 8px | 一般・Agents（設定が要る Agent の数を橙の丸で）・タスク・設定ファイル・キー。行は `.nav-item` |
| 本文 `.settings-body` | 内側 24px 32px、最大幅 960px、間 20px | 説明 14px/22px（最大 600px）: 「Lineup は、この Mac に入っている Agent の CLI を起動して作業させます。使える Agent だけが New task の「Agent · モデル」に出ます。入れたりログインしたりしたら「再検出」を押してください。」 |
| 一覧 `.agent-list` | 1つの枠、角丸 8px。列見出し 32px、行 52px | 列 `16px 180px 148px 88px minmax(0,1fr) 80px`（1366px 未満 `16px 164px 140px 80px minmax(0,1fr) 72px`）: 開閉の chevron｜Agent（名前 13px/600＋コマンド 12px 等幅）｜状態（印＋文字。不明のときは下に 11px で理由）｜版（等幅）｜見つかった場所（等幅、頭の方を省略、title に全文）。見つからなければ「PATH に {コマンド} が見つかりません」｜実績（件数、右揃え） |
| 開いた行 `.agent-detail` | 左は名前の列にそろえる、下 16px | 状態ごとの手順（下の表）。番号つきの手順 `.steps`（丸の番号 20px）、コマンドは 7.21 |
| 下 | | 見つけ方の注記（info）、「自作の Agent を workbench.config.json に足す」（ghost。設定ファイルの区分へ） |

Agent の使える状態（タスクの状態とは別の表）:

| 状態 | 文字 | 印 | 色 | 決め方 | 開いたときの中身 |
|---|---|---|---|---|---|
| ready | 使える | `CircleCheck` | `--status-done` | PATH にあり、`--version` が 5 秒以内に返り、ログインの確かめ方があれば合格 | モデルの一覧（設定の models）と既定のモデル |
| login | ログインが必要 | `KeyRound` | `--status-waiting` | ログインの確かめ方が「していない」を返した。または、その Agent のタスクの出力で認証を求められた（`attentionPatterns` の認証の理由。次の再検出まで覚える） | 理由1文＋手順（ログインのコマンド＋「Terminal で実行」→ ブラウザでサインイン → 再検出） |
| unknown | 不明 | `CircleHelp` | `--status-neutral` | 見つかったが `--version` が失敗・時間切れ | 理由（「--version が 5 秒で終わりませんでした」）＋「詳細を表示」で出力＋再検出 |
| missing | 未導入 | `CircleDashed` | `--status-neutral` | PATH に無い | 手順（導入のコマンド＋「Terminal で実行」→ ログイン → 再検出）＋「公式の導入手順」（外部リンク） |

導入・ログインのコマンド（アプリの中に固定で持つ。設定ファイルから読まない。2026-12-13 時点の各公式の README に基づく。**実装時に各 CLI の公式の手順と `--help` で確かめ、確認日をコードに書く**）:

| Agent | 導入 | ログイン | ログインの確かめ方 |
|---|---|---|---|
| Claude Code | `npm install -g @anthropic-ai/claude-code` | `claude` を起動して案内に従う | 確かめるコマンドが無ければ「使える」とし、出力で判断（上の login） |
| Codex CLI | `npm install -g @openai/codex` | `codex login` | `codex login status` の終了コード |
| Gemini CLI | `npm install -g @google/gemini-cli` | `gemini` を起動して Google アカウントを選ぶ | 出力で判断 |
| Aider | 公式の手順へのリンクだけ | — | — |
| Ollama | `brew install ollama`、モデルは `ollama pull {モデル}` | 不要 | — |

- 「Terminal で実行」: Settings の下に Terminal の引き出し（高さ 280px、`--bg-inset`）を開き、利用者のログインシェルでそのコマンドを実行する。押したときだけ実行し、勝手に実行しない。終了コード 0 で終わったら自動で再検出する
- 検出の API（案）: `GET /api/agents/detect` → `[{ id, label, command, state, path, version, reason, checkedAt }]`、`POST /api/agents/detect` で再検出。起動時と再検出で実行し、結果は覚えておく（画面を開くたびに CLI を起動しない）
- アドレスの `#<id>`（`/settings/agents#codex`）で、その行を開いた状態で表示する（入力欄の「設定 →」から来るとき）

### 9.6 初回（使える Agent が0）— 見本 `first-run-*.png`

ホームの入力欄と一覧の代わりに出す（タスクが1件以上あるときは一覧を残し、上の帯の下に `.band.attention`「使える Agent がありません」＋「Agents を開く」）。

| 部分 | 寸法 | 中身 |
|---|---|---|
| 枠 `.first-run` | 本文の左上から 48px 32px、最大幅 860px、間 20px、左揃え | |
| 見出し | 16px/600 | 使える Agent がまだありません |
| 本文 | 14px/22px、最大 620px | Lineup は、この Mac に入っている Agent の CLI に作業させます。下のどれか1つを入れてログインすると、この画面の上に指示を書く欄が出て、すぐに始められます。 |
| 一覧 `.setup-list` | 1つの枠、行は上下 12px | 列 `132px minmax(0,1fr) auto`: 名前（13px/600）＋状態（印＋「未導入」／「ログインが必要」）｜導入のコマンド（7.21、ログインが必要ならログインのコマンド）｜「Terminal で実行」 |
| 補足 | 13px | 入れたら、一度その Agent を Terminal で起動してログインします（`claude`・`codex login`・`gemini`）。終わったら「再検出」を押してください。 |
| ボタン | md | 「再検出」（primary）、「Settings › Agents で詳しく見る」（ghost） |
| 注記 | 12px `--text-tertiary` | 探した場所（PATH の主なフォルダ）。Aider・Ollama・自作の Agent は Settings › Agents から |

- 並びは Claude Code・Codex CLI・Gemini CLI の3つだけ（ほかは Settings で）
- 左の欄の New task・C はこの画面を出す。下の欄は「Agent 0 / 6 実行中」（今日の費用は出さない）

### 9.7 設定の承認 — 見本 `approve-*.png`

- 入口（どれも同じダイアログを開く）: 全画面の `.band.approval`「`workbench.config.json` が変わりました。承認するまで、増えた Agent・モデル・検証コマンドは使えません」＋「内容を見て承認」（primary）／左の欄の `.side-alert`／⌘K「設定を承認」／入力欄の「検証: 承認待ち」／Settings › 設定ファイル
- ダイアログ `.dialog.wide`（幅 600px）: 見出し「設定ファイルの変更を承認しますか」→ 本文「承認すると、下のコマンドを Lineup がこの Mac で実行できるようになります。」→ 変更の一覧 `.change-list`（区分ごと: 検証コマンド・Agent・モデル・Setup command。行は `+`（緑）/`−`（赤）＋等幅の値＋右に何に使われるか 12px）→ 下の帯: 左に「ファイル全体を見る」（ghost）、右に「キャンセル Esc」「承認する」（primary・shield-check）
- 承認・キャンセルの後は元の画面へ戻り、帯と左の欄の行を消す。中身は今の `ConfigTrustDialog` の判定（`configTrust.ts`）をそのまま使い、見た目と入口だけ変える

### 9.8 Workspaces・Workspace の画面

- Workspaces（`/workspaces`）は v1 の 8.5 のまま。行の「タスク」の列に題名を必ず出す（第6回: カードに題名が無く `task/<id>` から探す）
- Workspace の画面: ファイルの木は文字の記号（▸・▾・＋）をやめ、lucide の `ChevronRight`/`ChevronDown`（12px）＋`Folder`/`FolderOpen`/`File`（14px、`--text-tertiary`）。行 26px、字下げ 12px。「新規ファイル」は木の帯の右の plus のアイコンボタン（title「新規ファイル」）
- `?file=<パス>` で来たら、そのファイルを開き、木でもそこまで開いて選ぶ

## 10. アイコンの対応（lucide-react）

v1 の表に足すもの:

| 所 | アイコン |
|---|---|
| 開始・送信 | `ArrowUp`（v1 の `CornerDownLeft` を置き換え） |
| 種類の選択 | `Tag` |
| Workspace で開く・Workspace のリンク | `FolderOpen` |
| ファイルを Workspace で開く（行の右） | `ArrowUpRight` |
| 題名を直す | `Pencil` |
| 状態「競合」 / 「Discard 済み」 | `TriangleAlert` / `CircleSlash` |
| エラーの帯 | `OctagonAlert`（v1 の `TriangleAlert` から変更） |
| ログインが必要 / 不明 / 未導入 | `KeyRound` / `CircleHelp` / `CircleDashed` |
| Terminal で実行 | `SquareTerminal` |
| 承認 | `ShieldCheck` |
| 設定 → | `ArrowRight` |
| 外部の手順 | `ExternalLink` |
| ファイルの木 | `Folder` / `FolderOpen` / `File` / `ChevronRight` / `ChevronDown` |

## 11. 文言の決まり

v1 のまま（用語は英語、説明は日本語、状態名は名詞、ボタンは動詞）。v2 で足すもの:

- 状態名: 要対応・競合・入力待ち・作業中・停止・完了・Discard 済み。「止まった」「やめる」は使わない
- 入力欄の開始は「開始」（キーの横）。ボタンはアイコンだけで `aria-label="開始"`
- 一覧の理由は 12 文字まで
- 推定・自動のものは、そうだと分かる言葉を title に入れる（「指示から推定しました。押すと変えられます」「指示から自動で作りました」）
- 依頼の言葉（「知りたいこと」「ポイント」）を画面の見出しにしない

## 12. 使わないもの（数えて 0 件にする）

v1 の一覧（素の `<select>`、`window.confirm()`/`alert()`、絵文字、点滅・回転・脈打つ印・`animation`・`@keyframes`、グラデーション、見出しの上の小さなラベル、カードの中のカード・カードを並べた数字、状態の色の流用、飾りのアイコン、中央揃えの空の状態、同じ帯に primary が2つ）に足すもの:

- **新しいタスクのための専用ページ・題名の入力欄**（8 章）
- 画面ごとに別の状態のアイコン（7.6 の `TaskStatusIcon` 以外から出さない）
- Agent・モデルの ID 表示（`claude / opus`）と、切れた Agent · モデル名
- UTC の生の時刻文字列
- 文字の記号で描いた木・開閉（▸・▾・＋）
- textarea のリサイズの印（入力欄・追加の指示）
- 本文より大きな図の文字

見本では `render.mjs` で横スクロール・切れを、`grep` で `animation`・`gradient`・`<select`・絵文字を数えて、どれも 0（Terminal の出力の記号 ✕ ❯ ✻ は CLI の実際の出力なので除く）。

## 13. 実装の順番と確かめ方

| 順 | 中身 | 確かめ方 |
|---|---|---|
| 1 | `workbench.css` を `styles.css` の土台にする（:root・部品・画面の class） | 14 章の class がすべて CSS にある。`e6ffed` `ffeef0` が 0 |
| 2 | 状態を7つに（`TASK_STATES`・`deriveTaskState`）、`TaskStatusIcon` を1つに | Discard したタスクが「Discard 済み」グループに入る。印を出しているコードが `TaskStatusIcon` だけ（`grep` で他の状態アイコンの直書きが 0） |
| 3 | 左の欄（2.2）・上の帯・状態の帯 | 全画面で左の欄が同じ。primary が左の欄に1つ。承認待ちで `.side-alert` が出る |
| 4 | `Composer` と選択の箱（7.18・7.19・7.5）、題名・種類の推定（8.2・8.3） | ホームで「C → 書く → ⌘↵」の3手で始まり、画面が移らない。「直して」を含む指示で種類が不具合修正、点線の枠。推奨が Stats の推奨と一致 |
| 5 | 浮かせた入力（9.2）・⌘K の開始 | タスク画面で C → 書く → ⌘↵ でタスクが増え、タスク画面のまま |
| 6 | Tasks（9.1） | `home-1440.png` と並べる。行の列が縦にそろう。J/K/↵/C// が動く。Agent · モデルが切れない |
| 7 | タスク画面（9.3） | 4状態を `task-*.png` と並べる。数字の4区画が出る。作業中に費用が「途中」で増える。Diff が最初のファイルを開いて始まる。「Workspace で開く」でそのファイルが開く。競合で帯と3つの操作が出る |
| 8 | Stats（9.4） | `stats-*.png` と並べる。図に点の名前・軸の目盛り・単位がある。上の費用の合計＝表の「件数×平均費用」の和 |
| 9 | Agents・初回・承認（9.5〜9.7） | PATH から codex を外して再検出 → 未導入、入れて再検出 → 使える。Agent が0の環境でホームが初回の案内。設定を書き換えるとどの画面にも帯が出て、そこから承認できる |
| 10 | Workspace の画面の木（9.8） | ▸・＋ の文字が 0 |

どの段でも: 1280×800 と 1440×900 で撮って文字の欠け・はみ出し・重なりが 0、12 章が 0、1文字のキーが入力中に効かないこと、指示や題名に `'` `"` `<` を含むタスクで一覧・⌘K・入力欄が壊れないことを確かめる。

## 14. 構造の約束（class と入れ子）

実装の画面を撮ったとき、下の要素が**この入れ子で**ある（`document.querySelector` で数えて確かめられる）。見本の HTML（`mockups/*.html`）をそのまま JSX に移すのがいちばん早い。

| 画面 | 必ずあるもの |
|---|---|
| 全画面 | `.app > .sidebar + .main`、`.sidebar > .titlebar > .repo-switch`、`.sidebar .new-task.btn.primary`（左の欄の primary はこれ1つ）、`.side-foot .capacity-bar > i`（上限の数）、`.main > .page-head`（高さ 48px） |
| Tasks | `.main > .page-head + .home-compose > .composer`（承認待ちのときは間に `.band.approval`）、`.home-compose > .composer > .composer-input + .composer-bar`、`.composer-bar > .opt.kind`・`.opt`（Agent · モデル）・`.opt`（Base branch）・`.composer-send`、`.page-body > .list-head + .group-head + .row`、`.row > .cell.agent > b`、`.main > .list-foot` |
| 浮かせた入力 | `.overlay-layer > .quick-compose > .quick-head + .composer + .quick-foot`。開いた選択は `.popover > .combo-head + .combo` |
| タスク画面 | `.page-head > .crumb > .title-edit`、`.page-head > .status`、（状態により）`.band.{attention,waiting,conflict,discarded}`、`.task-grid > .info + .work`、`.info > .sec > .figures > .figure`（4つ）、`.info .dl a`（Workspace のリンク）、`.work > .diff-pane > .pane-head + .code`、`.work > .term > .pane-head + .term-out + .composer.reply` |
| Stats | `.stats-wrap > .summary > .metric`（5つ）、`.split > section .chart svg` と `section .tbl-wrap table`、図の中に点の名前の `text` が点と同じ数 |
| Settings › Agents | `.settings > .subnav + .settings-body`、`.agent-list > .agent-head + .agent-item > .agent-row`、開いた行に `.agent-detail .steps li .cmd` |
| 初回 | `.first-run > h2 + p + .setup-list > .setup-row > .cmd` |
| 承認 | `.band.approval`（承認待ちのとき全画面）、`.dialog.wide .change-list > .change-group > .change` |

React の部品名の対応: `Composer`（`.composer`）、`QuickCompose`（`.quick-compose`）、`AgentModelList`（`.popover` の `.combo`）、`TaskStatusIcon`（状態の印）、`StatusBand`（`.band`）、`TaskFigures`（`.figures`）、`RelativeTime`（`.rel-time`）、`CommandLine`（`.cmd`）、`AgentsSettings`（`.settings` の Agents）、`FirstRun`（`.first-run`）、`ConfigApprovalDialog`（`.dialog.wide`）。v1 の部品（`Button`・`Kbd`・`ChipGroup`・`Badge`・`TaskRow`・`DataTable`・`EmptyState`・`Skeleton`・`ErrorBanner`・`Toast`・`ConfirmDialog`）はそのまま。
