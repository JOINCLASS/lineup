# Lineup 画面設計書 v3

- 2026-12-14 デザイン部。v2（2026-12-13）を、第1回のデザインレビュー（`review-r1-2026-12-14.md`。50 点）の「設計 v2 そのものを直すべき点」R1〜R12 と、指摘 1〜34 のうち設計で決めていなかった所で改訂した。対象は `~/workspace/ai-workbench/src/web/`（Electron＋React。製品名は Lineup）。v2 で決めていなかった画面（Workspaces・Workspace・Settings の残りの区分）と、幅・量・時間で崩れる所（狭い窓・長い名前・読み込み中・0 件）を決めた
- 見本: `mockups/` の HTML と PNG（各画面 1440×900 と 1280×800。`*-1440.png` `*-1280.png`。ホームだけ 1024×700 と 1920×1080 も）。部品の一覧は `states.png`

| 見本 | 中身 | 版 |
|---|---|---|
| `home` | Tasks（ホーム）。上に入力欄1つ（指示を書いた途中）。`home-1024`・`home-1920` は幅の見本（3.1） | v3 で列・幅を変更 |
| `home-empty` | Agent はあるがタスク0。上の帯は「Tasks」だけ、列見出し・下の帯なし | v3 新規 |
| `loading` | ホームの読み込み中。入力欄・列見出しは本物、値だけ骨組み | v3 新規 |
| `new-task` | タスク画面の上で C を押した浮く入力。「Agent · モデル」の一覧を開いた状態 | v2 |
| `compose-workspace` | Workspace の画面の上で C（指示は空・開始は押せない見た目） | v3 新規 |
| `compose-duplicate` | Discard 済みのタスクで「指示を複製して書き直す」を押した直後（同じ指示・同じ種類、Agent · モデルは推奨から選び直し） | v3 新規 |
| `task-working` / `task-attention` / `task-conflict` / `task-discarded` | タスク画面の4つの状態。v3 で Merge の見た目（作業中は押せない・検証が失敗なら通常のボタン）、ファイルの変更の札、帯のボタンの文字を変えた | v3 で変更 |
| `task-menu` | タスク画面の「…」を押した直後（作業中） | v3 新規 |
| `stats` | Stats（種類「不具合修正」）。縦軸を 104% まで取った | v3 で変更 |
| `stats-few` | Stats で組み合わせが1つ（図を出さず1文） | v3 新規 |
| `workspaces` | Workspaces（表） | v3 新規 |
| `workspace` | Workspace の画面（ファイルの木・タブ・Diff・変更・Commit・Merge・Terminal） | v3 新規 |
| `settings-general` / `agents` / `settings-tasks` / `settings-config` / `settings-keys` | Settings の5区分 | v3 で4区分を新規 |
| `first-run` | 初回。ログインのコマンドを表の行に入れた | v3 で変更 |
| `approve` | 設定ファイルの承認（変更の一覧）。後ろは `home-approval` | v2 |
| `states` | 部品と状態の一覧。v3 で押せないボタン・フォーカスの輪・メニュー・変更の札・設定の部品・裏の通信の失敗・検証を実行せずに Merge の確認を足した | v3 で追記 |

- **CSS は `mockups/src/workbench.css` の1つだけ**（見本の HTML は `<style>` を持たない。`states.html` の見本用の枠だけ例外）。この CSS を `styles.css` の土台にし、class 名と入れ子をそのまま React の部品に移す（14 章）
- 見本の作り直し: `python3 mockups/src/make_task_pages.py`（タスク画面4状態）→ `python3 mockups/src/make_settings_pages.py`（Settings の4区分）→ `python3 mockups/src/build.py`（アイコンと左の欄を差し込む）→ `node mockups/src/render.mjs`（描いて、横スクロール・文字の切れ・省略を数える）。Stats の図は `mockups/src/stats.js`（`<body data-kind>` で種類を選ぶ）
- アイコンは lucide-react（ISC）から取り出した `mockups/src/icons.svg`。v3 で columns-2・minus・file-plus・panel-left-close・panel-left-open・wifi-off・rotate-ccw・eye・sliders-horizontal・file-cog・arrow-down・undo-2 を足した
- 見本のデータ（sample-app・タスク・数字・版・パス）は架空。右下の「画面のデータは架空です」は見本だけの注記で、実装しない

## 0. 変更履歴

### v3（2026-12-14）

レビュー第1回の番号（R は「設計を直すべき点」、数字は指摘）を「なぜ」に書いた。

| # | 何を変えたか | なぜ | 章 |
|---|---|---|---|
| 1 | **幅ごとの並びを決めた**（1024〜1199・1200〜1365・1366〜1599・1600〜）。最小の窓を 1024×700 に。1200px 未満は左の欄を印だけの 72px にし（`[` で開閉）、ホームの列を「状態｜題名（最低 240px）｜Agent · モデル｜検証の印｜経過」に。1600px 以上は一覧を最大 1440px で左寄せ、上の帯の操作も同じ右端へ | R1・指摘 14。13 インチで窓を半分にすると 1024〜1200px。R1 の 56px は信号ボタン（左 16〜68px）が入らないため 72px にした | 3.1 |
| 2 | **長い名前の省略の決まり**。題名は末尾を省略（列は最低 240px）。Agent の名前は省略しない。モデルは表示名 → ID の最後の `/` より後ろ（OpenRouter の前置きを落とす）→ Ollama の `:latest` を落とす → それでも入らなければ末尾を省略。全文は title | R2・指摘 3 | 3.2・7.8 |
| 3 | 一覧の種類を枠なしの文字に（枠付きの札は入力欄・タスク画面・Stats の選択だけ） | R2・指摘 26 | 7.8 |
| 4 | **押せないボタンの見た目**: 不透明度で薄めず、地 `--bg-active`・文字 `--text-disabled`。理由は title と近くの文に | R4・指摘 21 | 7.1 |
| 5 | **Merge の押せる条件を表に**。作業中・検証の実行中は押せない。検証が未実行・失敗のときは押せるが確認が出る（v2 は不合格なら押せない）。primary は検証が合格のときだけ | 指摘 2。依頼「検証未実行・不合格は確認つき」。押せない理由を探させるより、確認で「検証を実行」を選べる方が手数が少ない | 9.3.2 |
| 6 | **Workspaces を表にし、Workspace の画面を設計した**（木・タブ・Diff の塊の操作・変更の欄・Commit・Merge・Terminal）。git の記号（`M` `??`）は「変更・新規・削除・改名・競合」の札に。Monaco と Terminal の配色を変数から作る対応表 | R5・指摘 9・34 | 4.1・4.2・7.7・9.8・9.9 |
| 7 | **Settings の5区分すべての中身**（一般・Agents・タスク・設定ファイル・キー）。左の欄の Settings は `/settings/general` のページ（ダイアログをやめる）、⌘, でも開く。Agents の丸は「ログインが必要・不明」だけを数える | R6・R9・指摘 7・30 | 9.5 |
| 8 | **タスク画面の「…」の中身**を状態ごとに決めた。Discard は帯にあるのでメニューに重ねない | R7・指摘 5 | 9.3.3 |
| 9 | **「指示を複製して書き直す」**: クリップボードを使わず、その画面の上に浮く入力欄を、同じ指示・同じ種類（確定）・同じ Base branch で開く。Agent · モデルは推奨から選び直す。下書きがあれば退避し「前の下書きに戻す」 | 指摘 6 | 8.1・8.7 |
| 10 | **浮く入力欄のキー操作**（C・Esc・↑↓・Tab・外を押す・IME の変換中）を表にした。ホームの入力欄で Esc → 一覧の行へフォーカス | 指摘 1・12 | 8.7 |
| 11 | **承認待ちの帯を全画面に**（タスク画面もタスクの帯が無いときは出す。Settings › 設定ファイルは本文に同じものがあるので出さない）。承認ダイアログと Settings › 設定ファイルは、設定の鍵名と JSON を出さず「変更の一覧」で | 指摘 10 | 2.3・9.7 |
| 12 | **読み込み中の決まり**: 入力欄・上の帯・列見出しは最初の描画から。値だけ骨組み。4px 以上動かさない。Agent の表示名は検出を待たずに既知の対応表から | R10・指摘 4 | 7.12 |
| 13 | **裏の通信の失敗をトーストにしない**。左の欄の下に「接続が切れました · 再接続中」 | R10・指摘 25 | 7.14 |
| 14 | **フォーカスの輪を1つの決まりに**（outline 2px `--focus-ring`、角丸に沿う。中に入力がある枠は外枠の `:focus-within`） | R11・指摘 16 | 7.16 |
| 15 | **空・初回・0 件で意味の無い部品を出さない表**（絞り込み・列見出し・下の帯・$0.00） | 指摘 20 | 7.11 |
| 16 | **Stats の図**: 期間の選択、縦軸 104%、同じ座標の点をまとめる、組み合わせが1つなら図を出さない | R3・指摘 19 | 9.4 |
| 17 | **文言の決まりを更新**（禁止語の表・確認の見出しは問い・単位・経過時間の丸め方） | 指摘 22・23・32 | 11・7.17 |
| 18 | **見本データ（LINEUP_DEMO）の決まり**: 状態と中身を矛盾させない。Terminal にホスト名・ユーザー名を写さない | R12・指摘 13・34 | 13.2 |
| 19 | 初回の画面: ログインのコマンドを表の行に入れ、補足の文からコードを抜いた。並べるのは3つだけ | R8・指摘 28・29 | 9.6 |
| 20 | キーの表示: 同時に押すキー（⌘K）は1つの箱、順に押すキー（G T）は別の箱。下の帯には効くキーだけ | 指摘 24・31 | 7.2・7.16 |
| 21 | トーストの「開く ↵」を「開く」ボタンだけにした（↵ はホームで「行を開く」と重なる） | v2 の見直し | 8.1・7.14 |
| 22 | 9 章（画面ごとの寸法・配置・部品）と 14 章（構造の約束）を新しい画面まで広げた | R5・R6 | 9・14 |

### v2（2026-12-13）

| # | 何を変えたか | なぜ | 章 |
|---|---|---|---|
| 1 | **New task のページをやめ、入力欄1つにした**。指示を書いて ⌘↵ で始める。題名は指示から自動で作り、タスク画面で直す。種類は指示から推定して札で出し、押せば変える。Agent · モデル・Base branch は入力欄の下の小さな選択。検証コマンドは承認済みのものを自動で使う | CEO 12/13「題名・指示文を分けるのは最近のツールから見て後退」 | 8 |
| 2 | ホームの上に入力欄を常に置く。ほかの画面では C（左の欄の New task・⌘K も同じ）で同じ入力が浮く。始めても画面は移らない | 同上「画面を移らず始められるように」 | 8・9.1・9.2 |
| 3 | `/tasks/new` を無くす（開かれたらホームへ移して入力欄にフォーカス） | 1 の結果 | 2.1 |
| 4 | **Settings › Agents を新設** | CEO 12/13「Agent をどう使えるようにするか画面から分からない」 | 9.5 |
| 5 | **初回（使える Agent が0）の案内**をホームに出す | 同上 | 9.6 |
| 6 | 入力欄で使えない Agent を選ぼうとしたら、一覧の中で理由と「設定 →」を出す | 同上 | 8.4 |
| 7 | 状態を5つから7つに（競合・Discard 済み）。印と色は全画面で1つの対応表 | 第6回の外部評価 | 7.6 |
| 8 | タスク画面の情報欄に数字の4区画 | 同上 | 9.3 |
| 9 | タスク画面から、そのタスクの Workspace の画面へ直接行ける | 同上 | 9.3 |
| 10 | 競合の帯（Agent に直させる・Workspace で直す・もう一度 Merge・Discard） | 同上 | 9.3 |
| 11 | 設定の承認を、全画面の帯・左の欄・⌘K から同じダイアログで | 同上 | 9.7 |
| 12 | Stats の図を選んだ種類だけにし、点の名前・軸・推奨・凡例を付けた | 同上 | 9.4 |
| 13 | 時刻は相対表示＋ title に現地時刻 | 同上 | 7.17 |
| 14 | Agent · モデルは表示名 | 同上 | 7.8 |
| 15 | Base branch の初期値を「今のブランチ」に（タスクのブランチなら既定のブランチ） | CEO 12/13 | 8.3 |
| 16 | 画面ごとの「構造の約束」 | 第6回 | 14 |
| 17 | 左の欄の「要対応」に競合も入れる。Settings を左の欄の下から Settings のページへ | 7・4 の結果 | 2.2 |

### v1（2026-12-13）

最初の版。骨格（左の欄・上の帯）、色・文字・余白、部品、ホーム・New task（ページ）・タスク画面・Stats。

## 1. 何のための画面か（設計の軸）

使う人は、コードをほとんど書かないエンジニア。複数の Agent を同時に動かし、たまに Diff を読んで少し直す。13 インチの MacBook で窓を半分にして使うこともある。画面でいちばん多い行動は次の順。

1. 一覧で「自分の手が要るタスク」（要対応・競合・入力待ち）を見つけて開く
2. Agent に答える・追加で頼む（Terminal に直接入力する。AI に頼む入力欄は Terminal の 1 つだけ）
3. Diff と検証結果を見て、Merge するか Discard するか決める（**見て判断する**のはタスク画面）
4. **指示を書いて新しいタスクを始める**。種類に合う Agent · モデルは実績から自動で選ばれ、必要なときだけ変える
5. 直すときは **Workspace で直す**。塊の Stage・取り消し、Commit、競合の解消は Workspace の画面だけで行う
6. ときどき Stats で、どの組み合わせが安くて品質が良いかを確かめる

ここから決めたこと:

- **新しいタスクは「C → 書く → ⌘↵」の3手**で、どの画面からでも、画面を移らずに始まる（8 章）
- **左の欄はタスクのためにある**。主ボタンは New task。下に要対応（要対応・競合・入力待ち）と作業中のタスクを常に出す
- **見る画面と直す画面を分ける**。タスク画面は読むだけ（状態・Terminal・読み取り専用の Diff・検証・Merge・Discard）。直す操作（塊の Stage・取り消し、Commit、競合解消）は Workspace に集め、タスク画面には「Workspace で直す」の入口だけを置く
- **Merge の方式選択と知らせは 1 つの部品**を、タスク画面と Workspace の両方から使う
- **Workspace は表に出さない**。タスクと一緒に自動で作られる。タスク画面から、そのタスクの Workspace の画面へ1クリックで行ける
- **数字は比べられる形で出す**。費用・合格率・時間は等幅の数字で右に揃え、推奨は理由（決め方）と一緒に出す
- **状態は形＋色＋文字**の3つで表し、全画面で同じ印を使う
- **どの画面も同じ部品・同じ色で作る**（v3）。旧い見た目の画面を残さない。押せないものは押せない見た目と理由を出し、押して何も起きない部品を置かない
- **崩れる条件を先に決める**（v3）: 狭い窓・長い名前・読み込みの最初の1秒・0 件・失敗

## 2. 情報設計

### 2.1 画面とアドレス

| 画面 | アドレス | 左の欄の現在地 | 備考 |
|---|---|---|---|
| Tasks（ホーム） | `/` | Tasks | 上に入力欄、下に状態ごとのグループで全タスク |
| New task | なし（`/tasks/new` は `/?compose=1` へ移し、入力欄にフォーカス） | — | ホームの上の入力欄、またはどの画面でも C で浮く入力欄（9.2）。アドレスは変えない |
| タスク画面 | `/tasks/:id` | 左の欄のそのタスクの行 | |
| Stats | `/stats?kind=…&range=30d` | Stats | 種類と期間（`7d` / `30d` / `90d` / `all`）をアドレスに持つ |
| Workspaces | `/workspaces` | Workspaces | 表（9.8） |
| Workspace の画面 | `/workspaces/:id?file=<パス>` | Workspaces | `file` があればそのファイルを開き、木でもそこまで開いて選ぶ |
| Settings | `/settings/:section`（`general` / `agents` / `tasks` / `config` / `keys`）。`/settings` は `general` へ移す | Settings（左の欄の下） | ページ。ダイアログにしない。入口は左の欄の Settings・⌘,・⌘K「Settings を開く」「Agents を開く」 |

### 2.2 左の欄（幅 240px。窓 1200px 未満は 72px の印だけ。全画面で同じ）

| 部分 | 高さ・寸法 | 中身 |
|---|---|---|
| タイトルの帯 | 48px。左 80px は macOS の信号ボタン。帯全体を窓のドラッグ範囲に（ボタンは `no-drag`） | リポジトリの切り替え（頭文字 18px＋名前 13px/600＋chevron-down）、右端に検索（⌘K） |
| New task | 32px、幅いっぱい、primary、下に 12px | plus＋「New task」＋右端にキー `C`。押すと 9.2 の浮く入力欄（ホームでは上の入力欄にフォーカス） |
| ナビ | 1行 30px、角丸 6px | Tasks（全件数）・Stats・Workspaces（件数）。0 件の数は出さない |
| 要対応 | 見出し 28px（右に件数の丸＝橙）、行 30px | 状態が要対応・競合・入力待ちのタスク。この順。印＋題名（省略、title に全文） |
| 作業中 | 同上（件数の丸は灰） | 状態が作業中のタスク |
| 下の欄 | 上に線、内側 12px、間 8px | 上から ①設定の承認待ちがあるとき `.side-alert`（shield-check＋「設定の承認待ち」＋件数。押すと 9.7）②裏の通信が切れているとき `.conn-line`（7.14）③「Agent n / 上限 実行中」と「今日 $x」④上限の数だけ区切った棒（4px）⑤Settings（`/settings/general`。title「Settings  ⌘,」）と右端に `?` のボタン（`aria-label="キーの一覧"`。押すとキーの一覧） |

- 停止・完了・Discard 済みは左の欄に出さない。0 件の見出しは出さない
- n は Agent のプロセスが動いているタスク（要対応・競合・入力待ち・作業中）の数。上限は `maxConcurrentTasks`
- 「今日 $x」は今日作ったタスクの費用の合計（費用が取れないタスクは足さない。1件も無ければ出さない）

**印だけの左の欄（v3。窓 1200px 未満の既定）** — 見本 `home-1024.png`

| 部分 | 寸法 | 中身 |
|---|---|---|
| 幅 | 72px（`--rail-w`）。信号ボタンが左 16〜68px にあるため、これより狭くしない | |
| タイトルの帯 | 48px | 信号ボタンだけ（リポジトリの切り替え・検索は隠す。⌘K は効く） |
| New task | 40×32px、primary、plus だけ | title「New task  C」 |
| ナビ・タスク | 40×32px（タスクは 30px）、印だけ、中央 | title に名前。要対応・作業中の群は見出しの代わりに上に線（幅 40px）。件数の丸は出さない |
| 下の欄 | 内側 12px 8px | 承認待ちは印だけ（40px）、接続の1行は印だけ、「5 / 6」（12px）＋棒（幅 44px）、Settings は印だけ。`?` は隠す（`?` キーは効く） |
| 開閉 | `[` キー、またはタイトルの帯をダブルクリック | 開くと 240px の左の欄を本文の上に重ねる（影 `--shadow-popover`、本文は動かさない）。外を押す・Esc・項目を選ぶと閉じる。1200px 以上の窓では `[` で 72px と 240px を切り替え、選んだ方を覚える |

### 2.3 本文の上の帯と状態の帯

上の帯: 高さ 48px、左右 24px、下に線。左に画面名（14px/600）かパンくず、右に操作（28px）。一つの帯に primary は1つだけ。本文（`.main`）は余白を持たない（上の帯の文字の中心が、左の欄のリポジトリ名と同じ y=24px に来る。レビュー指摘 8）。

帯のすぐ下に**状態の帯**（7.20）を最大1本出せる。

| 画面 | 出す帯（上が優先） |
|---|---|
| タスク画面 | ①そのタスクの状態の帯（要対応・入力待ち・競合・Discard 済み）②無ければ設定の承認待ち |
| Settings › 設定ファイル | 出さない（本文の先頭に同じ内容と「内容を見て承認」がある） |
| 初回（使える Agent が0） | 出さない（承認は Agent が使えるようになってから） |
| ほかの全画面（Tasks・Stats・Workspaces・Workspace の画面・Settings のほかの区分） | 設定の承認待ち（`.band.approval`） |

承認待ちの帯は、承認かキャンセルをするまで消さない（閉じる × を付けない）。キャンセルしても、設定ファイルが変わったままなら次に開いた画面でまた出す。

### 2.4 ⌘K（コマンド）

上から 96px、幅 560px、入力 48px、候補 36px、角丸 12px。

- 候補は「操作」「タスク」の見出し（28px、12px `--text-tertiary`、左揃え）で分ける
- タスクの行: 左に `TaskStatusIcon`（14px）、題名、右に状態名（12px `--text-tertiary`、7.6 の名前）。**完了・Discard 済みも検索に含める**（並びは 7.6 の順、同じ状態の中は新しい順）
- 入力した文字がどの操作・タスクにも当たらないときも、**先頭に「「入力した文」で開始」**を出す（`⌘↵`）。選ぶと、その文を指示として入力欄と同じ初期値（8.2〜8.5）でその場で始める（入力欄は開かない）。一致0の文「一致するものがありません」は左揃えで、開始の行の下に出す
- 操作: New task（C）・Stats を開く（G S）・Workspaces を開く（G W）・Settings を開く（⌘,）・Agents を開く・Agent を再検出・設定を承認（承認待ちがあるときだけ）・キーの一覧（?）。タスク画面にいるときは「指示を複製して書き直す」「題名を直す」も
- 題名の `'` `"` `<` は文字として出す（HTML として解釈しない）

## 3. 寸法

| 項目 | 値 |
|---|---|
| 想定する窓 | 1024〜2560px。**最小 1024×700**（Electron の `BrowserWindow` の `minWidth: 1024, minHeight: 700`）。見本は 1440×900・1280×800、ホームは 1024×700・1920×1080 も描いて、横スクロール0・文字の切れ0を数えた |
| 枠の高さ | `grid-template-rows: minmax(0, 1fr); height: 100vh`、左の欄・本文は `min-height: 0` |
| 左の欄 | 240px（1200px 未満は 72px。2.2） |
| 本文の上の帯 | 48px |
| 状態の帯 | 最小 44px（2行のときは中身の高さ。上下 8px） |
| 入力欄（ホーム） | 外側の上下 16px・左右 24px。入力 14px/22px・最小 2行（44px）・最大 220px で止めて中を流す。下の選択の列 34px |
| 浮く入力欄 | 幅 680px（窓 1366px 未満は 640px）、上から 96px、角丸 12px。入力は最小 88px |
| 一覧の行 | 36px（グループ見出し 36px、列見出し 32px） |
| 表の行 | 40px（見出し 32px）。選択の箱の中の行は 36px。メニューの行は 32px |
| ボタン | 28px（標準）／32px（md）／24px（sm: 帯・区画の中の小さな操作） |
| 入力欄の下の選択（`.opt`） | 26px、左右 8px、12px/500 |
| 入力・選択 | 32px |
| 角丸 | 4px（札・キー）／6px（ボタン・入力・行）／8px（枠・入力欄・選択の箱・メニュー）／12px（ダイアログ・⌘K・浮く入力欄） |
| 影 | 重なる部品（トースト・ダイアログ・⌘K・選択の箱・メニュー・浮く入力欄・重ねて開いた左の欄）だけ `0 8px 24px rgb(0 0 0 / .45)`。ほかは線で区切る |
| アイコン | 16px（ボタン・ナビ）、14px（行・札・状態・選択）、12px（選択の chevron・木の開閉） |

### 3.1 幅ごとの並び（v3）

窓の幅で決める（本文の幅ではない）。CSS は `@media (max-width: 1199px)`・`(min-width: 1200px) and (max-width: 1365px)`・`(max-width: 1365px)`（v2 の狭い列）・`(min-width: 1600px)`。

| 窓の幅 | 左の欄 | Tasks（ホーム）の列 | タスク画面 | Stats | Settings | Workspaces | Workspace の画面 |
|---|---|---|---|---|---|---|---|
| 1024〜1199 | 72px の印だけ（2.2） | `20px minmax(240px,1fr) 160px 16px 56px`（状態｜題名｜Agent · モデル｜検証の印だけ｜経過）。種類・Diff・費用は隠す | 情報欄 280px。上の帯のボタンは印だけ（文字は title。`.bl` を隠す）。帯の主文は省略し、2行目の文で補う | 2列を1列に（推奨の表を図の下へ）。上の数字は5区画のまま | 区分 168px・本文の左右 24px | 状態｜タスク｜ブランチ 180｜変更 112｜→。Agent · モデル・最終更新は隠す | 木 200｜エディタ｜変更 260。Diff は上下に並べる（inline） |
| 1200〜1365 | 240px | v2 の狭い列 `20px minmax(0,1fr) 200px 120px 64px 56px 64px`（種類を隠す） | 情報欄 300px | v2 のまま | 区分 200px | 最終更新を隠す。Agent · モデル 168 | 木 220｜エディタ｜変更 280 |
| 1366〜1599 | 240px | v2 の列 `20px minmax(0,1fr) 96px 200px 128px 72px 64px 64px` | 情報欄 320px | v2 のまま | 区分 200px | すべての列 `20px minmax(0,1fr) 220px 136px 200px 88px 16px` | 木 240｜エディタ｜変更 300 |
| 1600〜 | 240px | 一覧・入力欄は最大 1440px で左寄せ（右は `--bg-canvas`）。上の帯の右の操作も一覧の右端にそろえる（`.page-head.capped`）。線は全幅 | 情報欄 360px | v2 のまま（最大 1240px） | 区分 200px・本文最大 960px | 最大 1440px で左寄せ | 木 260｜エディタ｜変更 320 |

高さ:

- タスク画面の Terminal は既定 `min(360px, 作業面の 40%)`。境目で変えた高さは覚える
- Workspace の画面の Terminal は既定 280px（700px の窓でもエディタに 330px 以上残る）
- 窓の高さが 800px 未満のときは、ホームの入力欄を最小 2 行のまま、下の帯（36px）を出さない

Diff の並び: エディタの幅が 900px 以上なら左右（side by side）、未満なら上下（inline）。利用者が切り替えたら覚える。

### 3.2 長い文字の省略（v3）

| 対象 | 決まり | 全文の出し方 |
|---|---|---|
| タスクの題名（一覧・左の欄・パンくず・⌘K・Workspaces） | 1行。末尾を「…」。一覧の題名の列は最低 240px（1024px でも）。題名の右の理由（12 文字まで）は題名より先に縮む（`flex-shrink: 1000`） | title。パンくずは押すと題名の入力になり全文が出る |
| Agent · モデル | **Agent の表示名は省略しない**（組み込みは最長「Claude Code」。設定の `label` は 16 文字まで、超えたら設定の読み込みで警告）。モデルは ①`models[].label` ②無ければ ID の最後の `/` より後ろ（`openrouter/anthropic/claude-3.7-sonnet:thinking` → `claude-3.7-sonnet:thinking`）③Ollama の `:latest` を落とす（`llama3:latest` → `llama3`。`qwen2.5-coder:32b` のような大きさは残す）④それでも列に入らなければ末尾を「…」 | セル・情報欄の値に title「{Agent の表示名} · {モデルの ID 全文}」 |
| ファイルのパス | 頭（フォルダ）を省略し、ファイル名を残す（`direction: rtl` と `<bdi>`） | title |
| ブランチ名・Workspace の名前 | 末尾を省略 | title |
| コマンド（`.cmd`） | 入る幅を取る。入らなければ末尾を「…」。コピーは全文 | title |
| 数字・状態名・ボタンの文字 | 省略しない。列の幅は最大の値で決める。ボタンが入らない幅では文字を隠して印だけにする（3.1） | title |
| 説明文 | 折り返す。`word-break: auto-phrase; text-wrap: pretty`（Electron の Chromium で効く）で文節の途中・最後の1〜2文字だけの行を作らない | — |

## 4. 色（:root の変数）

v1・v2 の変数（`mockups/src/workbench.css` の `:root`）に、v3 で足したもの:

```css
--syntax-keyword: #c792ea;   /* コードの書式（見本の Diff と Monaco で同じ値） */
--syntax-string: #a5d6a7;
--syntax-comment: #7f848e;
--syntax-function: #82aaff;
--syntax-number: #f78c6c;
--syntax-type: #ffcb6b;
--term-fg: #c9ccd3;          /* Terminal の文字 */
--selection: rgb(47 107 232 / .30);  /* エディタ・Terminal の選択 */
--rail-w: 72px;
```

色の決まり（v2 に足す）:

- 状態の帯の地と線（7.20）は各状態の色の 10% と 35%。承認待ちは `--accent` の 10% と 35%
- 費用が取れない値は「—」を `--text-tertiary` で出し、title に理由。0 と書かない
- 推奨は `--accent-text`。状態の色を推奨に使わない
- **直書きの色を使わない**（`#7cb7ff` のような値。指摘 16）。Monaco・xterm のように JS で色を渡す所も、下の表のとおり変数から作る

### 4.1 Monaco の配色（v3。テーマ名 `lineup-dark`）

Monaco は CSS の変数を読めないため、起動時に `getComputedStyle(document.documentElement)` で変数を読み、8 桁の16進（`#rrggbbaa`）にして `monaco.editor.defineTheme('lineup-dark', { base: 'vs-dark', inherit: true, rules, colors })` で定義する。エディタ・Diff エディタはすべて `theme: 'lineup-dark'`。**`vs-dark` のまま使わない**（既定の差分の色がオリーブになる。指摘 9）。

| Monaco の色の鍵 | 変数 | 値（v3） |
|---|---|---|
| `editor.background`・`editorGutter.background` | `--bg-canvas` | `#131417` |
| `editor.foreground` | `--text-primary` | `#e8e9ec` |
| `editorLineNumber.foreground` | `--text-tertiary` | `#8d919a` |
| `editorLineNumber.activeForeground` | `--text-secondary` | `#a8abb3` |
| `editor.lineHighlightBackground`（`lineHighlightBorder` は透明） | `--bg-hover` | `#1c1e22` |
| `editor.selectionBackground` | `--selection` | `#2f6be84d` |
| `editor.inactiveSelectionBackground`・`editor.findMatchHighlightBackground` | `--accent-subtle` | `#2f6be829` |
| `editorCursor.foreground` | `--accent-text` | `#8ab0ff` |
| `editorWhitespace.foreground`・`editorIndentGuide.background1` | `--border-subtle` | `#1f2125` |
| `editorIndentGuide.activeBackground1` | `--border-strong` | `#3b3e45` |
| `editorWidget.background`・`editorSuggestWidget.background`・`editorHoverWidget.background` | `--bg-elevated` | `#1a1b1f` |
| `editorWidget.border`・`editorSuggestWidget.border`・`editorHoverWidget.border`・`input.border` | `--border` | `#2a2c31` |
| `editorSuggestWidget.selectedBackground`・`list.activeSelectionBackground` | `--bg-active` | `#23252a` |
| `focusBorder` | `--accent` | `#2f6be8` |
| `scrollbarSlider.background` / `hoverBackground` / `activeBackground` | `--border-strong` の 40% / 60% / 80% | `#3b3e4566` / `#3b3e4599` / `#3b3e45cc` |
| `editorOverviewRuler.border` | 透明 | `#00000000` |
| `diffEditor.insertedLineBackground`・`diffEditorGutter.insertedLineBackground` | `--diff-add-bg` | `#3fb27f21` |
| `diffEditor.insertedTextBackground` | `--diff-add` の 18% | `#4cc38a2e` |
| `diffEditor.removedLineBackground`・`diffEditorGutter.removedLineBackground` | `--diff-del-bg` | `#e5484d21` |
| `diffEditor.removedTextBackground` | `--diff-del` の 18% | `#f0717a2e` |
| `diffEditor.diagonalFill`・`diffEditor.border` | `--border-subtle` | `#1f2125` |
| `diffEditorOverview.insertedForeground` / `removedForeground` | `--diff-add` / `--diff-del` | `#4cc38a` / `#f0717a` |
| `merge.currentHeaderBackground` / `currentContentBackground` | `--status-conflict` の 30% / 12% | `#b58cf54d` / `#b58cf51f` |
| `merge.incomingHeaderBackground` / `incomingContentBackground` | `--status-working` の 30% / 12% | `#4ea1ff4d` / `#4ea1ff1f` |
| `editorError.foreground` / `editorWarning.foreground` | `--status-stopped` / `--status-waiting` | `#ec5a60` / `#e5b54a` |

書式（`rules`）: `keyword`・`storage` → `--syntax-keyword`、`string` → `--syntax-string`、`comment` → `--syntax-comment`（斜体にしない）、`entity.name.function`・`support.function` → `--syntax-function`、`number`・`constant` → `--syntax-number`、`type`・`entity.name.type` → `--syntax-type`、ほか → `--text-primary`。

エディタの設定: `fontFamily` は `--font-mono`、`fontSize: 12`、`lineHeight: 20`、`minimap: { enabled: false }`、`scrollBeyondLastLine: false`、`renderLineHighlight: 'line'`、`lineNumbersMinChars: 4`、`padding: { top: 8 }`、`glyphMargin: false`。Diff は `renderSideBySide` を 3.1 の幅で切り替え、`renderOverviewRuler: false`、`ignoreTrimWhitespace: false`。

### 4.2 Terminal（xterm）の配色（v3）

| xterm の鍵 | 変数 | 値 |
|---|---|---|
| `background` | `--bg-inset` | `#0b0c0e` |
| `foreground` | `--term-fg` | `#c9ccd3` |
| `cursor` / `cursorAccent` | `--accent-text` / `--bg-inset` | `#8ab0ff` / `#0b0c0e` |
| `selectionBackground` | `--selection` | `#2f6be84d` |
| `black` / `brightBlack` | `--bg-elevated` / `--text-tertiary` | `#1a1b1f` / `#8d919a` |
| `red`・`brightRed` | `--diff-del` | `#f0717a` |
| `green`・`brightGreen` | `--diff-add` | `#4cc38a` |
| `yellow`・`brightYellow` | `--status-waiting` | `#e5b54a` |
| `blue`・`brightBlue` | `--status-working` | `#4ea1ff` |
| `magenta`・`brightMagenta` | `--status-conflict` | `#b58cf5` |
| `cyan`・`brightCyan` | （状態に無い色） | `#5fc7d6` |
| `white` / `brightWhite` | `--text-secondary` / `--text-primary` | `#a8abb3` / `#e8e9ec` |

書体は `--font-mono` 12px、行の高さ 1.5。左右 16px・上下 8px の余白を Terminal の枠の中に取る。

### 4.3 ライトの色（第5版L。テーマ名 `lineup-light`）

`<html data-theme="light">` のとき、`styles.css` の `[data-theme="light"]` が下の値を定義する（ダークは `:root, [data-theme="dark"]` で、4 の値のまま変えない）。比較水準は Linear・Raycast・Cursor・Vercel・GitHub のライト。測定比は WCAG 2.x の相対輝度比で、半透明の地は `--bg-canvas` に重ねた色で測る。必要比は、本文・文字として使うものが 4.5、アイコン・線の要所が 3。判定の `AA` は、測定比が必要比以上であること。

この表の値と測定比は、`tests/e2e/design-spec-colors.spec.ts` が computed style と突き合わせる（値が違う・測定比が違う・必要比に届かない場合は落ちる）。

#### トークン

| トークン | 値 | 対比先 | 測定比 | 必要比 | 判定 | 用途 |
|---|---|---|---|---|---|---|
| `--bg-app` | `#f6f7f9` | — | — | — | — | 背景の段 |
| `--bg-canvas` | `#ffffff` | — | — | — | — | 背景の段 |
| `--bg-elevated` | `#ffffff` | — | — | — | — | 背景の段 |
| `--bg-hover` | `#f3f4f6` | — | — | — | — | 背景の段 |
| `--bg-active` | `#e4e8ee` | — | — | — | — | 背景の段 |
| `--bg-inset` | `#f0f2f5` | — | — | — | — | 背景の段 |
| `--text-primary` | `#16181d` | `--bg-canvas` | 17.76 | 4.5 | AA | 文字 |
| `--text-secondary` | `#444953` | `--bg-canvas` | 9.04 | 4.5 | AA | 文字 |
| `--text-tertiary` | `#5a5f69` | `--bg-canvas` | 6.41 | 4.5 | AA | 文字 |
| `--text-primary` | `#16181d` | `--bg-app` | 16.57 | 4.5 | AA | 文字 |
| `--text-secondary` | `#444953` | `--bg-app` | 8.43 | 4.5 | AA | 文字 |
| `--text-tertiary` | `#5a5f69` | `--bg-app` | 5.98 | 4.5 | AA | 文字 |
| `--text-primary` | `#16181d` | `--bg-active` | 14.44 | 4.5 | AA | 文字 |
| `--text-secondary` | `#444953` | `--bg-active` | 7.35 | 4.5 | AA | 文字 |
| `--text-tertiary` | `#5a5f69` | `--bg-active` | 5.21 | 4.5 | AA | 文字 |
| `--text-disabled` | `#7b808a` | `--bg-canvas` | 3.96 | 3 | AA | 無効の文字・アイコン |
| `--border-subtle` | `#e8eaee` | — | — | — | — | 線（装飾） |
| `--border` | `#d5d9e0` | — | — | — | — | 線（装飾） |
| `--border-strong` | `#b8bec8` | — | — | — | — | 線（装飾。白に 1.87:1） |
| `--border-control` | `#8c939e` | `--bg-canvas` | 3.10 | 3 | AA | 操作の部品の輪郭（switch のオフ・radio・check） |
| `--accent` | `#1f5fd6` | `--bg-canvas` | 5.73 | 3 | AA | アクセント（アイコン・線） |
| `--accent-hover` | `#1a54c0` | `--bg-canvas` | 6.83 | 3 | AA | アクセント hover |
| `--accent-text` | `#1a54c0` | `--bg-canvas` | 6.83 | 4.5 | AA | アクセントの文字 |
| `--accent-subtle` | `rgb(31 95 214 / .10)` | — | — | — | — | アクセントの地 |
| `--on-accent` | `#ffffff` | `--accent` | 5.73 | 4.5 | AA | アクセント上の文字 |
| `--focus-ring` | `#1f5fd6` | `--bg-canvas` | 5.73 | 3 | AA | フォーカスリング |
| `--danger` | `#c42b31` | `--bg-canvas` | 5.62 | 3 | AA | 危険 |
| `--danger-text` | `#b3232a` | `--bg-canvas` | 6.58 | 4.5 | AA | 危険の文字 |
| `--danger-subtle` | `rgb(196 43 49 / .10)` | — | — | — | — | 危険の地 |
| `--status-working` | `#0b5fbf` | `--bg-canvas` | 6.17 | 4.5 | AA | 状態色（文字としても使う） |
| `--status-waiting` | `#7a6300` | `--bg-canvas` | 5.81 | 4.5 | AA | 状態色（文字としても使う） |
| `--status-attention` | `#ad4608` | `--bg-canvas` | 5.74 | 4.5 | AA | 状態色（文字としても使う） |
| `--status-conflict` | `#7440c4` | `--bg-canvas` | 6.42 | 4.5 | AA | 状態色（文字としても使う） |
| `--status-stopped` | `#c0262d` | `--bg-canvas` | 5.90 | 4.5 | AA | 状態色（文字としても使う） |
| `--status-done` | `#16703d` | `--bg-canvas` | 6.14 | 4.5 | AA | 状態色（文字としても使う） |
| `--status-neutral` | `#5a5f69` | `--bg-canvas` | 6.41 | 4.5 | AA | 状態色（文字としても使う） |
| `--status-discarded` | `#5a5f69` | `--bg-canvas` | 6.41 | 4.5 | AA | 状態色 |
| `--diff-add` | `#17703f` | `--bg-canvas` | 6.13 | 4.5 | AA | Diff 追加の文字 |
| `--diff-del` | `#b0242d` | `--bg-canvas` | 6.70 | 4.5 | AA | Diff 削除の文字 |
| `--diff-add-bg` | `rgb(31 150 85 / .14)` | — | — | — | — | Diff 追加の地 |
| `--diff-del-bg` | `rgb(207 34 46 / .12)` | — | — | — | — | Diff 削除の地 |
| `--syntax-keyword` | `#6f3ccf` | `--bg-canvas` | 6.51 | 4.5 | AA | コードの書式 |
| `--syntax-string` | `#0a6b3c` | `--bg-canvas` | 6.60 | 4.5 | AA | コードの書式 |
| `--syntax-comment` | `#5f6672` | `--bg-canvas` | 5.78 | 4.5 | AA | コードの書式 |
| `--syntax-function` | `#1f5fd6` | `--bg-canvas` | 5.73 | 4.5 | AA | コードの書式 |
| `--syntax-number` | `#b34a12` | `--bg-canvas` | 5.38 | 4.5 | AA | コードの書式 |
| `--syntax-type` | `#8a5a00` | `--bg-canvas` | 5.93 | 4.5 | AA | コードの書式 |
| `--term-fg` | `#2b2f36` | `--bg-inset` | 11.98 | 4.5 | AA | Terminal の文字 |
| `--selection` | `rgb(31 95 214 / .22)` | — | — | — | — | 選択 |
| `--diff-meta` | `#5f6672` | `--bg-canvas` | 5.78 | 4.5 | AA | Diff のメタ行 |
| `--overlay` | `rgb(15 17 21 / .32)` | — | — | — | — | 幕（意図的な例外） |
| `--overlay-soft` | `rgb(15 17 21 / .12)` | — | — | — | — | 幕（意図的な例外） |

#### 意図的な例外

- **幕（`--overlay`・`--overlay-soft`）は、ライトでも暗色の半透明にする。** ダイアログ・⌘K の背後を暗くする役目のため。画面の「暗い面が残っていない（相対輝度 < 0.2）」の検査から除外する。測定比は付けない。
- 上の幕以外に、例外は無い。

#### Monaco（`lineup-light`）

ダークの `lineup-dark`（4.1）と同じ対応で、`base: 'vs'` から `defineTheme('lineup-light', …)` する。値は `--bg-canvas` などのライトの変数を読んで作る。エディタ・Diff エディタは、実効テーマが変わると `monaco.editor.setTheme` で再マウントせずに切り替える。

| Monaco の色の鍵 | 変数 | 値（ライト） |
|---|---|---|
| `editor.background` | `--bg-canvas` | `#ffffff` |
| `editorGutter.background` | `--bg-canvas` | `#ffffff` |
| `editor.foreground` | `--text-primary` | `#16181d` |
| `editorLineNumber.foreground` | `--text-tertiary` | `#5a5f69` |
| `editorLineNumber.activeForeground` | `--text-secondary` | `#444953` |
| `editor.lineHighlightBackground` | `--bg-hover` | `#f3f4f6` |
| `editor.lineHighlightBorder` | 透明 | `#00000000` |
| `editor.selectionBackground` | `--selection` | `#1f5fd638` |
| `editor.inactiveSelectionBackground` | `--accent-subtle` | `#1f5fd61a` |
| `editor.findMatchHighlightBackground` | `--accent-subtle` | `#1f5fd61a` |
| `editorCursor.foreground` | `--accent-text` | `#1a54c0` |
| `editorWhitespace.foreground` | `--border-subtle` | `#e8eaee` |
| `editorIndentGuide.background1` | `--border-subtle` | `#e8eaee` |
| `editorIndentGuide.activeBackground1` | `--border-strong` | `#b8bec8` |
| `editorWidget.background` | `--bg-elevated` | `#ffffff` |
| `editorSuggestWidget.background` | `--bg-elevated` | `#ffffff` |
| `editorHoverWidget.background` | `--bg-elevated` | `#ffffff` |
| `editorWidget.border` | `--border` | `#d5d9e0` |
| `editorSuggestWidget.border` | `--border` | `#d5d9e0` |
| `editorHoverWidget.border` | `--border` | `#d5d9e0` |
| `input.border` | `--border` | `#d5d9e0` |
| `editorSuggestWidget.selectedBackground` | `--bg-active` | `#e4e8ee` |
| `list.activeSelectionBackground` | `--bg-active` | `#e4e8ee` |
| `focusBorder` | `--accent` | `#1f5fd6` |
| `scrollbarSlider.background` | --border-control の 40% | `#8c939e66` |
| `scrollbarSlider.hoverBackground` | --border-control の 60% | `#8c939e99` |
| `scrollbarSlider.activeBackground` | --border-control の 80% | `#8c939ecc` |
| `editorOverviewRuler.border` | 透明 | `#00000000` |
| `diffEditor.insertedLineBackground` | `--diff-add-bg` | `#1f965524` |
| `diffEditorGutter.insertedLineBackground` | `--diff-add-bg` | `#1f965524` |
| `diffEditor.insertedTextBackground` | --diff-add の 12% | `#17703f1f` |
| `diffEditor.removedLineBackground` | `--diff-del-bg` | `#cf222e1f` |
| `diffEditorGutter.removedLineBackground` | `--diff-del-bg` | `#cf222e1f` |
| `diffEditor.removedTextBackground` | --diff-del の 12% | `#b0242d1f` |
| `diffEditor.diagonalFill` | `--border-subtle` | `#e8eaee` |
| `diffEditor.border` | `--border-subtle` | `#e8eaee` |
| `diffEditorOverview.insertedForeground` | `--diff-add` | `#17703f` |
| `diffEditorOverview.removedForeground` | `--diff-del` | `#b0242d` |
| `merge.currentHeaderBackground` | --status-conflict の 30% | `#7440c44d` |
| `merge.currentContentBackground` | --status-conflict の 12% | `#7440c41f` |
| `merge.incomingHeaderBackground` | --status-working の 30% | `#0b5fbf4d` |
| `merge.incomingContentBackground` | --status-working の 12% | `#0b5fbf1f` |
| `editorError.foreground` | `--status-stopped` | `#c0262d` |
| `editorWarning.foreground` | `--status-waiting` | `#7a6300` |
| `keyword` | `--syntax-keyword` | `#6f3ccf` |
| `storage` | `--syntax-keyword` | `#6f3ccf` |
| `string` | `--syntax-string` | `#0a6b3c` |
| `comment` | `--syntax-comment` | `#5f6672` |
| `entity.name.function` | `--syntax-function` | `#1f5fd6` |
| `support.function` | `--syntax-function` | `#1f5fd6` |
| `function` | `--syntax-function` | `#1f5fd6` |
| `number` | `--syntax-number` | `#b34a12` |
| `constant` | `--syntax-number` | `#b34a12` |
| `type` | `--syntax-type` | `#8a5a00` |
| `entity.name.type` | `--syntax-type` | `#8a5a00` |

#### Diff（追加／削除の地と文字）

Diff の行（`DIFF_THEME`）と Monaco の Diff は、同じ変数を使う。文字と地の対比は 4.5 以上。地は `--bg-canvas` に重ねて測る。

| 文字 | 地 | 測定比 | 判定 |
|---|---|---|---|
| `--diff-add` | `--diff-add-bg` | 5.19 | AA |
| `--diff-del` | `--diff-del-bg` | 5.51 | AA |

#### xterm（Terminal）

ダークは 4.2。ライトは地が `--bg-inset`。ANSI 色は、状態の色に対応するものは変数から、状態に無い色（cyan・brightCyan・brightMagenta）だけ、ライトの地で 4.5 以上になる値を `themes.ts` に持つ。切り替えは各 Terminal の `options.theme` を更新するだけで、再マウントしない。

| xterm の鍵 | 変数 | 値（ライト） | 測定比（対 `--bg-inset`） |
|---|---|---|---|
| `background` | `--bg-inset` | `#f0f2f5` | — |
| `foreground` | `--text-primary` | `#16181d` | `15.83` |
| `cursor` | `--accent-text` | `#1a54c0` | `6.09` |
| `selectionBackground` | `--accent` の 25% | `#1f5fd640` | — |
| `black` | `--text-primary` | `#16181d` | `15.83` |
| `red` | `--status-stopped` | `#c0262d` | `5.26` |
| `green` | `--status-done` | `#16703d` | `5.48` |
| `yellow` | `--status-waiting` | `#7a6300` | `5.18` |
| `blue` | `--status-working` | `#0b5fbf` | `5.50` |
| `magenta` | `--status-conflict` | `#7440c4` | `5.72` |
| `cyan` | （状態に無い色） | `#0b6b7a` | `5.51` |
| `white` | `--text-secondary` | `#444953` | `8.06` |
| `brightBlack` | `--text-tertiary` | `#5a5f69` | `5.72` |
| `brightRed` | `--diff-del` | `#b0242d` | `5.97` |
| `brightGreen` | `--diff-add` | `#17703f` | `5.47` |
| `brightYellow` | `--status-attention` | `#ad4608` | `5.12` |
| `brightBlue` | `--accent-text` | `#1a54c0` | `6.09` |
| `brightMagenta` | （状態に無い色） | `#6b38bd` | `6.40` |
| `brightCyan` | （状態に無い色） | `#0a5f6d` | `6.52` |
| `brightWhite` | `--text-primary` | `#16181d` | `15.83` |

## 5. 文字

v1 のまま（書体は system-ui＋SF Mono、外部配信から読まない。`--text-xs` 11 〜 `--text-2xl` 24、太さ 400/500/600、700 は使わない）。

| 変数 | px / 行の高さ | 使う所（v2・v3 で足したもの） |
|---|---|---|
| `--text-md` | 14 / 22 | 入力欄の指示、Settings の見出し、初回の本文 |
| `--text-lg` | 16 / 24 | タスク画面の数字の4区画の値、ダイアログ・初回の見出し |
| `--text-base` | 13 / 20 | Settings の各行の名前、メニューの行、木の行、エディタのタブ |
| `--text-sm` | 12 / 16 | 入力欄の下の選択、選択の箱の行、図の文字、Settings の説明（行の高さ 18px） |

- 数字と単位は改行で離さない（`3&nbsp;files`・`5&nbsp;/&nbsp;6`）

## 6. 余白

v1 のまま（4/8/12/16/20/24/32/48。アイコンと文字の間の 6px だけ例外）。

## 7. 部品

React の部品名と、見本の class。v1 から変えないもの（7.3 入力・7.4 チップ・7.9 グループ見出し・7.10 表）は v1 の決まりをそのまま使う。

### 7.1 ボタン `Button`（`.btn`）

- `sm`（`.btn.sm`）: 高さ 24px、左右 8px、12px
- 中身は必ず `display: inline-flex; align-items: center; gap: 6px`。アイコンを文字の上にずらさない
- 帯の中の並び: 通常 → danger → primary（primary は右端）
- 文字は `<span class="bl">` に入れる（狭い窓で文字を隠して印だけにするため。3.1）。印だけのときは title に文字とキー
- **押せない（`disabled`）の見た目（v3）**: 不透明度で薄めない。primary・通常・danger とも、地 `--bg-active`・枠 `--border`・文字とアイコン `--text-disabled`・`cursor: not-allowed`。ghost は地と枠なしで文字だけ `--text-disabled`。**押せない理由を必ず title に**書き、利用者が理由を知らないと困るもの（Merge・開始）は近くの文にも出す（Merge は検証の区画、開始は `.composer-meta`）
- 押して何も起きないボタンを置かない（作っていない機能のボタン・メニュー・区分は出さない）

### 7.2 キー `Kbd`（v3）

- **同時に押すキーは1つの箱**（`<Kbd keys={['⌘','K']} />` → `.kbds` の中に `.kbd`。箱は高さ 18px・左右 4px・角丸 4px・枠 `--border`、中のキーの間 2px）
- **順に押すキーは別の箱**（`G` `T`・`J` `K`）。箱の間 4px
- 下の帯・メニュー・ボタンの中には、その画面で実際に効くキーだけを出す（指摘 24）

### 7.5 Agent · モデルの一覧 `AgentModelList`（`.popover` の中の `.combo`）

| 部分 | 寸法 | 中身 |
|---|---|---|
| 箱 | 幅 480px、角丸 8px、地 `--bg-elevated`、影。開いた選択のすぐ下（4px）、左端をそろえる。下に入らなければ上に開く | |
| 探す | 36px（`.pop-search`、中に `<input>`） | search＋「Agent · モデルを探す」。文字を打つと絞る |
| 群の見出し | 28px、12px `--text-tertiary` | 「{種類}の実績」＋右に「過去 30 日」 |
| 列見出し | 28px | ✓（16px）｜Agent · モデル｜件数（36px）｜合格率（52px）｜平均費用（60px）。数字は右揃え |
| 行 | 36px、12px、等幅の数字 | 選んでいる行は地 `--bg-active`＋✓。キーで当たっている行は地 `--bg-hover`。名前は `<b>Agent</b> · モデル`（3.2 の省略）。推奨の行に札「推奨」。実績が `minCount` 未満は黄の札「実績不足」、0 件は「実績なし」、費用が取れないものは「不明」 |
| 使えない群 | 見出し「使うには設定が要る」、行は名前を `--text-disabled` | 右に理由＋リンク「設定 →」（`/settings/agents#<id>`）。選べない（`aria-disabled`） |
| 下の段 | 12px `--text-tertiary` | 決め方の1文＋「Stats で見る」。推奨が無いときは理由 |

- 並び: 推奨 → 件数の多い順 → 実績なし → （群を分けて）使えないもの
- 行は `<button>` にしない（ブラウザの既定の地と枠が出て、行がボタンを積んだ形になる。指摘 17）。`role="option"` の `<div>` で、`.combo { appearance: none; background: transparent; border: 0; }`
- **キー操作（v3）**: 開くと探す欄にフォーカス。↑↓ で行を移る（`aria-activedescendant`。端で止まり回り込まない。使えない行は飛ばす）、↵ で決めて閉じる、Esc で閉じて元の `.opt` にフォーカス、Tab は箱の中に留めない（閉じて次の部品へ）
- **外を押すと閉じる**: `document` の `pointerdown` で、箱と元の `.opt` の外なら閉じる（決めずに閉じる）

### 7.6 状態の印 `TaskStatusIcon`（全画面で1つの対応表）

| 状態（値） | 文字 | 印（14px） | 色 | どんなとき |
|---|---|---|---|---|
| `attention` | 要対応 | lucide `CircleAlert` | `--status-attention` | Agent が人の判断（許可・信頼・ログイン）を待っている |
| `conflict` | 競合 | lucide `TriangleAlert` | `--status-conflict` | 最後の Merge が競合で失敗し、その後 Workspace が変わっていない |
| `waiting` | 入力待ち | lucide `CirclePause` | `--status-waiting` | Agent が次の指示を待っている |
| `working` | 作業中 | 自作（円の線＋右半分の塗り） | `--status-working` | Agent が動いている |
| `stopped` | 停止 | lucide `CircleStop` | `--status-stopped` | Agent のプロセスが終わった（終了コード ≠ 0 か、人が止めた） |
| `done` | 完了 | lucide `CircleCheck` | `--status-done` | Merge した |
| `discarded` | Discard 済み | lucide `CircleSlash` | `--status-discarded` | Discard した |

- 印は `TaskStatusIcon` からだけ出す（ホームの行・グループ見出し・左の欄・タスク画面・Terminal のタブ・⌘K・**Workspaces の表・Workspace の画面の上の帯**）
- 並び: 要対応 → 競合 → 入力待ち → 作業中 → 停止 → 完了 → Discard 済み
- 点滅・回転・脈打つ動きは付けない
- 検証の結果: 合格 `CircleCheck`（緑）、失敗 `CircleX`（赤）、未実行 `CircleDashed`＋「未実行」（灰）、実行中 `CircleDashed`＋「実行中」（青）
- Agent の使える状態（9.5）・ファイルの変更（7.7）は別の対応表で、タスクの状態の印を流用しない

### 7.7 ファイルの変更の札 `FileChangeBadge`（`.fstat`。v3 新設）

git の記号（`M` `A` `D` `R` `??` `UU` など）を画面に出さない。全画面（タスク画面の Diff の一覧・Workspace の画面の変更の欄・承認ダイアログ以外のファイルの一覧）で次の5つだけ。

| git の状態 | 札 | 色（文字／地） |
|---|---|---|
| `M`（変更） | 変更 | `--status-waiting`／その 12% |
| `A`・`??`（新規・追跡していない） | 新規 | `--diff-add`／12% |
| `D` | 削除 | `--diff-del`／12% |
| `R`・`C`（名前を変えた・複写） | 改名 | `--text-secondary`／`--bg-active` |
| `UU` `AA` `DU` ほか未解決の競合 | 競合 | `--status-conflict`／14% |

札は幅 30px・高さ 18px・角丸 4px・11px/500。title に同じ語。木の行（9.9）では札の代わりに右端の 6px の丸（変更 黄・新規 緑・競合 紫）。

### 7.8 一覧の行 `TaskRow`（ホーム）

- 列: 3.1 の表。間 16px（状態｜題名｜種類｜Agent · モデル｜Diff｜検証｜経過｜費用）。各セルに列の class（`.c-kind` `.c-diff` `.c-verify` `.c-cost`）を付け、幅で隠す
- **種類は枠なしの文字**（12px `--text-secondary`）。枠付きの札（`Badge`）は入力欄・タスク画面・Stats の選択だけ（v3）
- **Agent · モデル**: `<span class="cell agent" title="{Agent} · {モデルの ID}"><b>{Agent の表示名}</b><span>· {モデルの表示名}</span></span>`。セルは `display: flex; min-width: 0; overflow: hidden`、`b` は `flex: none`、モデルの `span` は `min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap`（3.2）。ID（`claude / opus`）を出さない
- **理由（題名の右、12px、状態の色）は 12 文字までの短い文**（`shortReason`）:

| 状態 | 短い文 | 決め方 |
|---|---|---|
| 要対応 | コマンドの許可待ち／信頼の確認待ち／ログイン待ち／確認待ち | `attentionPatterns` の種類（許可・信頼・認証・そのほか） |
| 競合 | {最初のファイル名} で競合（12 文字を超えたら「競合 n ファイル」） | Merge の結果 |
| 停止 | 終了コード {n}／停止しました（人が止めたとき） | プロセスの終わり方 |
| 入力待ち・作業中・完了・Discard 済み | 出さない | |

  長い説明（`attentionReason` の全文）はタスク画面の帯へ
- 費用: 取れれば「$0.62」、作業中は途中の値、取れなければ「—」（title に理由）
- **選んだ行（J/K）は地 `--bg-active`＋左の 2px の線 `--accent`、乗った行は地 `--bg-hover`**（v3。指摘 33）
- 始めたばかりの行（このウィンドウで今始めたもの）は地 `rgb(47 107 232 / .07)`（`.row.new`）。開くか、次に一覧を読み直すまで。動かさない

### 7.11 空・初回・0 件（v3 で表を作り直した）

押しても意味の無い部品は出さない。空の状態は左揃え、見出し（16px/600）＋本文1〜2文（14px/22px、最大 560px）。

| 場面 | 出すもの | 出さないもの |
|---|---|---|
| 初回（使える Agent が0） | 上の帯「Tasks」だけ・9.6 の案内 | チップ・絞り込み・検索・列見出し・下の帯・左の欄の件数と今日の費用 |
| タスク0（Agent あり）— 見本 `home-empty` | 上の帯「Tasks」・入力欄（フォーカス）・その下 32px に見出し「まだタスクがありません」＋本文「上の欄に指示を書いて ⌘↵ を押すと、Agent が専用の Workspace で作業を始めます。題名と種類は指示から自動で付き、あとで直せます。」 | チップ・絞り込み・列見出し・下の帯 |
| 絞り込み・検索で0 | 上の帯はそのまま。「「{語}」に当たるタスクはありません」＋リンク「絞り込みを解除」 | 列見出し |
| Stats の実績0（完了・Discard が全期間で0） | 上の帯「Stats」だけ。見出し「まだ実績がありません」＋本文「タスクを完了か Discard すると、ここで Agent · モデルを比べられます。」 | 種類のチップ・期間・上の数字・図・表 |
| Stats の選んだ期間・種類で0 | チップと期間は残す。「過去 30 日の{種類}の実績はありません」＋リンク「期間を「すべて」にする」 | 上の数字（$0.00・0% を出さない）・図・表 |
| Stats の組み合わせが1つ — 見本 `stats-few` | 上の数字・推奨・表。図の場所に 9.4 の1文 | 図の枠・軸 |
| Workspaces（タスクの Workspace が0） | リポジトリ本体の行＋1文「タスクを始めると、ここに Workspace が増えます。」 | 下の帯の J/K |
| Workspace の画面で変更が0 | 変更の欄に「変更はまだありません」 | Commit の入力とボタン・「すべて Stage」 |
| タスク画面の Diff が0 | 右の作業面に「変更はまだありません」 | 「変更ファイルを選ぶと…」（選べるものが無い） |
| タスク画面（Discard 済み） | 見出し「Diff と Terminal はありません」＋本文（v2 のまま） | |
| Settings › Agents（全部が未導入） | 9.6 と同じ3つの行を表の先頭に | |
| Workspace の全体検索で0 | 「「{語}」は見つかりませんでした」 | 置換の操作 |

### 7.12 読み込み中 `Skeleton`（v3 で決まりを足した）

- **入力欄・上の帯・列見出し・左の欄の骨格は最初の描画から本物を置き、値の分からない所だけ骨組み**（`Skeleton`: 本物の文字と同じ高さの灰色の帯 `--bg-active`、角丸 4px。動かさない）。見本 `loading`
- **レイアウトを 4px 以上動かす読み込みは作らない**。骨組みの行は本物の行と同じ高さ（36px）、データが来たら置き換えるだけ。骨組みより上にある物（上の帯・入力欄）の高さは変わらない。確かめ方: Playwright で読み込みから 0・400・1000ms の入力欄の `top` と一覧の先頭の行の `top` を測り、差が 0
- 入力欄は最初から書ける。下書き（8.5）は localStorage からすぐ入れる
- 入力欄の下の選択: 種類は下書き・前回の値があればすぐ出し、無ければ骨組み（52px）。Agent · モデルは前回の値を下の表示名ですぐ出し、「推奨」の札だけ検出の後に足す。前回が無ければ骨組み（132px）。Base branch は骨組み（40px）。開始ボタンは使える Agent が確かめられるまで押せない（title「Agent を確かめています」）
- **Agent の表示名は検出を待たない**: 組み込みの対応表 `AGENT_LABELS`（`claude` → Claude Code、`codex` → Codex CLI、`gemini` → Gemini CLI、`aider` → Aider、`ollama` → Ollama）を `shared/` に置き、設定で足した Agent は `/api/agent-kinds` の `label`（約 0.2 秒）を使う。`/api/agents/status`（CLI を起動するため約 0.9 秒）は「使えるか」にだけ使う。ID を一瞬も出さない
- 検出の結果はサーバーで覚え、起動時と「再検出」でだけ CLI を起動する（画面を開くたびに起動しない）
- 一覧の骨組み: 列見出しは本物、グループ見出し2つ＋行5つ。左の欄の件数・「Agent n / 6」の n・チップの件数も骨組み
- タスク画面: 上の帯（パンくずの題名は一覧から分かっていればすぐ）・情報欄の区画の枠・Diff と Terminal の帯は本物、中身は骨組み
- 骨組みを出すまでに待ち時間を入れない（最初から置くので、ちらつきが無い）

### 7.13 エラー `ErrorBanner`

印は `OctagonAlert`（`--status-stopped`）。何が起きたか（日本語）＋次の手（再試行）。原文は「詳細を表示」で開く。

### 7.14 トーストと裏の失敗 `Toast`・`ConnectionLine`（v3 で決まりを足した）

- **トーストは利用者が押した操作の結果だけ**（開始・Merge・Discard・Commit・Push・設定の承認）。成功は 4 秒で消え、失敗は閉じるまで残る
- 失敗の文は「{何}に失敗しました」（「Merge に失敗しました」）＋理由1行＋「詳細を表示」。「操作に失敗しました」のように対象の無い文にしない
- 開始のトーストは「開始しました」＋題名＋「開く」のボタン（v3: キーの ↵ は付けない。ホームで ↵ は「選んだ行を開く」のため）
- **裏の通信の失敗はトーストにしない**（イベントの WebSocket・一覧の読み直し・検出の定期実行・開発用の HMR）。左の欄の下に `.conn-line`（wifi-off 14px＋「接続が切れました · 再接続中」12px `--status-waiting`、`role="status"`）。1・2・4・8 秒…最大 30 秒の間隔で再接続し、つながったら黙って消す。2 分を超えたら文を「接続できません」にし、右に「再試行」のリンク
- 切れている間も一覧などは前回の内容を残す（空にしない）。押した操作が通信できずに失敗したら、それはトーストにする
- `unhandledrejection` は記録（コンソール・ログ）だけにし、画面には出さない（指摘 25）

### 7.15 確認ダイアログ `ConfirmDialog`

- 取り消せない・取り消しにくい操作だけに出す。`window.confirm()` は使わない
- **見出しは問い**（「〜しますか」。「？」は付けない）。本文は結果だけ（何が消える・何が main に入る・元に戻せるか）。ボタンは「動詞＋する」（「Discard する」「Merge する」「完了にする」）、取り消しは「キャンセル」
- 初めのフォーカスは「キャンセル」。Esc で閉じる。`role="alertdialog"`・`aria-modal`

| 操作 | 見出し | 本文 | ボタン |
|---|---|---|---|
| Discard | このタスクを Discard しますか | Workspace {名前} と、まだ Merge していない変更（3 files）を削除します。元に戻せません。 | キャンセル／Discard する（danger-solid） |
| Merge（検証が未実行） | 検証を実行せずに Merge しますか | 検証コマンド {npm test} はまだ実行していません。Merge すると、3 files の変更が main に入ります。 | キャンセル／検証を実行／Merge する（primary） |
| Merge（検証が失敗） | 検証が失敗したまま Merge しますか | {npm test} が {3分前} に失敗しました（1 failed）。Merge すると、失敗したままの変更が main に入ります。 | キャンセル／検証を実行／失敗のまま Merge する（danger-solid） |
| Merge（変更が0） | 変更なしで完了にしますか | Workspace に変更がありません。完了にすると Workspace を削除します。 | キャンセル／完了にする |
| 塊を取り消す（Workspace） | この変更を取り消しますか | {ファイル} の {12〜26 行目} の変更を、最後の Commit の状態に戻します。元に戻せません。 | キャンセル／取り消す（danger-solid） |
| 保存していないタブを閉じる | 保存していない変更を捨てますか | {ファイル} の変更は保存されていません。 | キャンセル／捨てる（danger）／保存して閉じる（primary） |
| 空の Workspace を削除 | この Workspace を削除しますか | Workspace {名前} とブランチ {ブランチ} を削除します。Commit していない変更も消えます。 | キャンセル／削除する（danger-solid） |

### 7.16 フォーカスとキーボード（v3 で決まりを1つにした）

フォーカスの輪:

- **`:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }` だけ**を使う。outline は角丸に沿う（Chromium 94 以降）。色を直書きしない
- 一覧の行・木の行・メニューの行・選択の箱の行など、隣と接する行は `outline-offset: -2px`（内側に描き、隣の行に掛けない）
- **中に入力がある枠**（`.composer`・⌘K の入力の帯・題名の入力）は、中の入力の outline を消し（`.composer-input:focus-visible { outline: none }`）、外枠に `:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-subtle); }`。二重の輪・四角い輪を角丸の外に出さない（指摘 16）
- 開いたときの初めのフォーカス: 浮く入力欄 → 入力、⌘K → 入力、メニュー → 最初の行、選択の箱 → 探す欄、確認ダイアログ → キャンセル、承認ダイアログ → キャンセル。閉じたら開く前の要素へ戻す

キー（Settings › キー と `?` の一覧は同じ表 `ShortcutTable` から作る。見本 `settings-keys`）:

| キー | 動き | 画面 |
|---|---|---|
| `C` | 指示を書く（ホームは上の入力欄へ、ほかは浮く入力欄） | 全画面 |
| `⌘K` | コマンド（文を打って ⌘↵ でも開始） | 全画面 |
| `G` `T` / `G` `S` / `G` `W` | Tasks / Stats / Workspaces へ（G の後 1 秒以内） | 全画面 |
| `⌘,` | Settings | 全画面 |
| `[` | 左の欄を畳む・開く | 全画面 |
| `?` | キーの一覧（ダイアログ。中身は Settings › キーと同じ表） | 全画面 |
| `Esc` | 閉じる。入力欄ではフォーカスを外す（下書きは残す）。8.7 | 全画面 |
| `J` / `K`、`↵` | 一覧の行を移動、開く | Tasks・Workspaces |
| `/` | 題名で絞り込む（上の帯の検索を開いてフォーカス） | Tasks |
| `⌘↵` | 開始（入力欄）／追加の指示を送る（タスク画面）／Commit（Commit の入力） | 入力欄・タスク画面・Workspace |
| `⌘⇧↵` | 開始して、そのタスク画面を開く | 入力欄 |
| `Tab` / `⇧Tab` | 入力欄 → 種類 → Agent · モデル → Base branch → 開始。選択の上で `↓`・`↵`・`Space` で開く | 入力欄 |
| `⌘J` | Terminal（Agent）にフォーカス | タスク画面 |
| `F2` | 題名を直す | タスク画面 |
| `⌘P` / `⌘⇧F` / `⌘S` / `⌘\` | ファイルを開く / 全体を検索 / 保存 / エディタを左右に分ける | Workspace の画面 |

1文字のキー（C・J・K・G・/・?・[）は、入力欄・textarea・Terminal・Monaco にフォーカスがあるとき、IME の変換中、浮く入力欄・ダイアログが開いているときは効かせない。

### 7.17 時刻と経過時間 `RelativeTime`・`Duration`（v3 で経過時間を足した）

時刻（いつ起きたか）:

- 相対（「40秒前」「3分前」「2時間前」「昨日 14:20」「12月10日」）。7日を超えたら日付
- `title` に現地時刻の絶対表記（「2026年12月13日 14:17」）。下に 1px の点線（`.rel-time`）
- UTC の生の文字列を画面に出さない。1分ごとに描き直す

経過時間（どれだけかかったか。一覧の「経過」・数字の4区画・Stats の平均時間）:

| 長さ | 出し方 | 例 |
|---|---|---|
| 1分未満 | 秒 | 40秒 |
| 1分〜1時間未満 | 分（切り捨て） | 18分 |
| 1時間〜1日未満 | 時間だけ（分を切り捨て） | 8時間 |
| 1日以上 | 日＋時間（時間が0なら日だけ） | 1日 2時間 |

- 0 の単位は書かない（「10時間0分」「18分0秒」にしない）。補足の「うち待ち」が 0 なら補足ごと出さない
- `title` に詳しい値（「8時間12分40秒」）

### 7.18 入力欄 `Composer`

ホームの上・浮く入力欄・タスク画面の追加の指示で**同じ部品**（`.composer`）。

| 部分 | class | 寸法 | 中身 |
|---|---|---|---|
| 枠 | `.composer` | 地 `--bg-elevated`、枠 `--border`、角丸 8px。フォーカス中は 7.16 の外枠の輪 | |
| 入力 | `.composer-input`（textarea） | 14px/22px、内側 12px 16px 4px。最小 2行、最大 220px。枠なし・リサイズの印なし | placeholder「Agent への指示を書く。⌘↵ で開始」 |
| 下の列 | `.composer-bar` | 内側 4px 8px 8px、項目の間 4px | 左から: 種類 `.opt.kind`、Agent · モデル `.opt`、Base branch `.opt`、検証 `.opt.static`、`.spacer`、`.composer-meta`（「Agent 5 / 6 実行中」「⌘↵ 開始」）、開始ボタン（primary・アイコンだけ 28px・arrow-up） |
| 小さな選択 | `.opt` | 26px、左右 8px、角丸 6px、12px/500、地なし | アイコン 14px＋値＋chevron 12px。種類は枠あり（推定中は点線 `.inferred`、決めたら実線） |

- 追加の指示（タスク画面）は `.composer.reply`: 1行（最小 38px）、右に「⌘↵ 送信」と送信ボタン。下の選択は出さない
- 文字が空のとき開始・送信のボタンは押せない見た目（7.1）。title「指示を書くと押せます」
- 上限のとき: 開始ボタンは押せない。`.composer-meta` を「上限 6 / 6」（`--status-waiting`）にし、1366px 以上では右に「（タスクを終えると始められます）」も文字で。⌘↵ を押したら入力欄の上に 7.13 の1行「同時に動かせる Agent は 6 つまでです」を 4 秒

### 7.19 選択の箱 `Popover`

種類・Agent · モデル・Base branch・Stats の期間の選択に使う。`.popover`（地 `--bg-elevated`・枠・角丸 8px・影）。中は `.pop-search`（36px）・`.pop-group`（28px）・`.pop-item`（32px）・`.pop-foot`。キー操作と外を押したときは 7.5 と同じ。

- 種類: 設定の種類を並べ、推定した種類に「推定 ·『直して』から」（12px `--text-tertiary`）を右に
- Base branch: 探す＋ブランチの一覧。今のブランチに「今のブランチ」、既定のブランチに「既定」の札

### 7.20 状態の帯 `StatusBand`

`.band.{attention|waiting|conflict|discarded|approval}`。最小 44px、左右 24px、下に線。左に印 14px、中に1〜2行（`.main-line` 13px・省略、`.sub-line` 12px `--text-secondary`）、右に操作（`.acts`、primary は1つまで）。どれを出すかは 2.3。

### 7.21 コピーできるコマンド `CommandLine`

`.cmd`: 高さ 36px、地 `--bg-inset`、枠、角丸 6px、等幅 12px。左に `$`、コマンド、右に「コピー」（ghost sm）と「Terminal で実行」（通常 sm）。コピーしたらボタンの文字を 2 秒だけ「コピーしました」に（動きは付けない）。

### 7.22 メニュー `Menu`（`.menu`。v3 新設）

タスク画面・Workspace の画面の「…」、木の右クリック、Workspaces の行の右クリックで使う。見本 `task-menu`。

| 部分 | 寸法 | 中身 |
|---|---|---|
| 箱 | 最小幅 240px（中身に合わせて広がる）、内側 4px、角丸 8px、地 `--bg-elevated`、枠、影。押したボタンの下 4px、右端をそろえる | |
| 行 `.menu-item` | 32px、左右 8px、角丸 6px、13px | アイコン 14px（`--text-tertiary`）＋文字＋右にキー（`Kbd`）か補足（12px `--text-tertiary`。例: ブランチ名） |
| 区切り `.menu-sep` | 1px、上下 4px | 意味のまとまりの間だけ |
| 危ない操作 | `.menu-item.danger`（文字とアイコン `--danger-text`） | 最後のまとまりに置く |
| 使えない行 | `aria-disabled="true"`、文字 `--text-disabled`、右に理由（「削除済み」） | 状態で使えないだけの行。作っていない機能は行ごと出さない |

- `role="menu"`／`role="menuitem"`。開くと最初の行にフォーカス（地 `--bg-hover`）。↑↓ で移り（使えない行は飛ばす）、↵ で実行して閉じる、Esc で閉じて「…」へフォーカスを戻す。外を `pointerdown` で押すと閉じる
- ボタン側は `aria-haspopup="menu"`・`aria-expanded`

### 7.23 設定の部品 `Switch`・`Stepper`・`RadioList`（v3 新設）

素のチェックボックス・`<input type="number">`・`<select>` を使わない（指摘 7）。

| 部品 | class | 寸法 | 決まり |
|---|---|---|---|
| 切り替え | `.switch`（`role="switch"`・`aria-checked`） | 32×18px、つまみ 14px | オン: 地 `--accent`・つまみ白。オフ: 地 `--border-strong`・つまみ `--text-primary`。Space・↵ で切り替え |
| 数の入力 | `.stepper` | 高さ 32px、−・＋は 32px 四方、値の欄は最小 52px | 値は等幅の数字＋単位（12px `--text-tertiary`）。値の欄を押すと直接入力（↑↓ で ±1）。範囲外は止める（ボタンを押せない見た目に） |
| 1つを選ぶ | `.radio-list > .radio`（`role="radiogroup"`/`radio`） | 丸 16px、中の点 8px | 各行に説明1行（12px `--text-tertiary`）を付けてよい。↑↓ で移って選ぶ |
| 選択 | `.select`（自前。`Popover` を開く） | 32px（sm は 28px） | 値は左揃え、右に chevron |

### 7.24 Settings の行 `SettingRow`（`.set-row`。v3 新設）

`.set-section > h2.set-h（14px/600、右に補足 12px）+ .set-list（1つの枠、角丸 8px）> .set-row`。行は最小 60px、内側 12px 16px、`grid-template-columns: minmax(0,1fr) auto`（左に名前 13px/500 と説明 12px/18px 最大 560px、右に操作）。操作が大きいもの（ラジオの並び）は `.set-row.block`（名前の下に操作）。

- 変えたらすぐ保存する（保存ボタンを作らない）。保存に失敗したら、その行の下に `.field-error` の1行（トーストにしない。ページの中で起きたことはページの中で見せる）
- 説明文は 3.2 の折り返し

## 8. New task（入力欄1つ）

### 8.1 始め方

| 入口 | 何が起きるか | 手数 |
|---|---|---|
| ホームの上の入力欄 | 押すか `C` でフォーカス → 書く → `⌘↵` | 3 |
| どの画面でも `C`（左の欄の New task も同じ） | 9.2 の浮く入力欄が今の画面の上に開く → 書く → `⌘↵`。後ろの画面はそのまま（見本 `new-task`・`compose-workspace`） | 3 |
| ⌘K | 文を打つ → 先頭の「「…」で開始」で `⌘↵`（その場で開始） | 3 |
| 「指示を複製して書き直す」（タスク画面の「…」・Discard 済みの帯・停止の Terminal・⌘K） | 浮く入力欄に同じ指示・同じ種類が入って開く → `⌘↵`（見本 `compose-duplicate`） | 2 |

始めても画面は移らない（`⌘⇧↵` のときだけ、そのタスク画面へ）。始めたら入力欄を空にして閉じ（浮く入力欄のとき）、トースト「開始しました」＋題名＋「開く」を 4 秒出す。一覧には新しい行が `.row.new` で出る。

**「指示を複製して書き直す」の動き（v3。指摘 6）**

1. 押すと、**今の画面の上に**浮く入力欄（9.2）を `{ prompt, kind, baseBranch, from: taskId }` で開く。画面は移らない。クリップボードは使わない。トーストも出さない
2. 指示は複製元の全文（カーソルは文の最後）。**種類は複製元と同じで確定**（実線の枠。指示を書き換えても推定し直さない）
3. Agent · モデルは**その種類の推奨から選び直す**（同じ組み合わせで失敗したから書き直すことが多いため）。推奨が無ければ複製元と同じ組み合わせ。下の帯に「複製元は {Agent · モデル}（検証 {結果}）。Agent · モデルは推奨から選び直しました」
4. Base branch は複製元と同じ。そのブランチが無くなっていれば 8.3 の初期値
5. 見出しの帯に「· 複製元: {題名}」（省略、title に全文）
6. 入力欄に別の下書きがあったら、上書きせずに退避し、下の帯の右に「前の下書きに戻す」（押すと入れ替える）。複製を開始せずに閉じたら、退避した下書きを戻す（複製した指示は残さない）

### 8.2 題名（自動・あとで直せる）

- 指示の最初の文（最初の「。」「.」「改行」まで）を題名にする。40 文字を超えたら 40 文字で切って「…」。前後の空白を取る
- 入力欄に題名の欄は出さない
- タスク画面のパンくずの題名を押すか `F2` で、その場で入力に変わる（pencil 14px を常に `--text-tertiary` で添える）。`↵` で保存、`Esc` で戻す。title に「題名を直す（指示から自動で作りました）」

### 8.3 下の選択の初期値

| 選択 | 初期値 | 変え方 |
|---|---|---|
| 種類 `.opt.kind` | 指示の言葉から推定（Settings › タスクの表）。当たらなければ前回の種類。推定のあいだは点線の枠 | 押して選ぶ。選んだら実線になり、以後は推定し直さない |
| Agent · モデル | その種類の推奨。無ければその種類で前回使った組み合わせ → 前回の組み合わせ → 使える Agent の既定のモデル。推奨のときだけ札「推奨」 | 押して 7.5 の一覧から選ぶ。人が選んだら、種類を変えても動かさない |
| Base branch | Settings › 一般の「Base branch の初期値」（既定は今のブランチ。今のブランチがタスクのブランチ `task/…` なら既定のブランチ） | 押して選ぶ |
| 検証 `.opt.static` | 承認済みの `verifyCommands` の先頭。1つなら押せない表示、2つ以上なら選べる、0 なら出さない | 承認待ちなら「検証: 承認待ち」、押すと 9.7 |

種類の推定の言葉の既定は Settings › タスク（9.5.3）の表。

### 8.4 使えないとき

| 場合 | 出し方 |
|---|---|
| 指示が空 | 開始ボタンを押せない見た目（7.1） |
| 選んでいる Agent が使えない | `.opt` の値を `--status-waiting` の色にし、`⌘↵` で開始せず 7.5 の一覧を開いて理由を見せる |
| 一覧で使えない Agent を選ぼうとした | 選べない。行の「設定 →」で `/settings/agents#<id>` へ。下書きは保存し、戻ると入力欄が元の中身で開く |
| 使える Agent が0 | 入力欄を出さず、9.6 の初回の案内（浮く入力欄も同じ案内を出す） |
| 同時実行の上限 | 7.18 の「上限のとき」 |
| 設定の承認待ち | 入力は使える（組み込みの Agent と承認済みの値で）。検証の選択に「承認待ち」 |
| Agent を確かめている（読み込み中） | 7.12 |
| 開始に失敗 | 入力欄は消さない。入力欄の上に 7.13 の1行 |

### 8.5 下書き

入力欄の中身と選択は、リポジトリごとに保存する（`localStorage`）。`Esc` で閉じても、画面を移っても残る。ホームの上の入力欄と浮く入力欄は同じ下書きを使う。開始したら消す。

### 8.6 手数の比べ（新しいタスクを始めるまで）

| 版 | 始め方 | 手数 | 文字の欄 | 画面の移動 |
|---|---|---|---|---|
| 第6回の実装 | New task → 題名 → 指示 → 種類 → Agent → モデル → 作成 | 8 | 2 | 2 |
| 設計 v1 | C → 題名 → Tab → 指示 → 種類のチップ → ⌘↵ | 6 | 2 | 2 |
| **設計 v2・v3** | **C → 指示 → ⌘↵** | **3** | **1** | **0** |

### 8.7 入力欄のキーと外の操作（v3 新設。指摘 1・12）

| 操作 | 浮く入力欄 | ホームの上の入力欄 |
|---|---|---|
| `C`（入力中でない） | 開く。開いていれば何もしない（文字として入る） | 入力欄にフォーカスし、見える位置までスクロール |
| `Esc` | ①IME の変換中（`e.isComposing`、または `keyCode === 229`）は何もしない（変換の取り消しに使うため）②選択の箱が開いていれば箱だけ閉じ、元の `.opt` へ ③閉じる（下書きは残す）。開く前のフォーカスへ戻す | ①②は同じ。③フォーカスを外し、一覧の選んだ行（無ければ先頭の行）へフォーカスを移す。続けて J/K/↵ が効く |
| `↑` `↓` | 入力の中ではカーソルの移動（標準のまま）。`.opt` の上で `↓` は箱を開く。箱の中は 7.5 | 同じ |
| `⌘↵` | 開始（IME の変換中は無視）。指示が空なら何もしない | 同じ |
| `⌘⇧↵` | 開始してタスク画面へ | 同じ |
| `Tab` / `⇧Tab` | 浮く入力欄の中で回る（外へ出ない） | 入力 → 種類 → Agent · モデル → Base branch → 開始 → 一覧へ |
| 外（幕）を押す | 閉じる（下書きは残す）。`pointerdown` が幕の上のときだけ（入力欄の中で押して外で離した文字の選択では閉じない） | — |
| 選択の箱の外を押す | 箱だけ閉じる | 同じ |
| 開いている間 | 後ろの画面の1文字キーは効かない。後ろの画面は更新を続ける（一覧の状態は変わってよい） | — |

## 9. 画面ごとの配置

### 9.1 Tasks（ホーム）— 見本 `home-*.png`・`home-empty`・`loading`

| 区画 | 寸法・配置 | 部品 |
|---|---|---|
| 上の帯 | 48px（1600px 以上は `.capped`） | 「Tasks」＋チップ（すべて／進行中／完了・件数）＋右に ghost「Agent」「種類」（絞り込み）・search のアイコンボタン（`/`）。タスク0・初回はチップと右の操作を出さない |
| 承認待ちの帯 | 2.3 | `.band.approval` |
| 入力欄 | `.home-compose`: 上下 16px・左右 24px、下に線 | `.composer`（7.18） |
| 列見出し | 32px（行が1つも無いときは出さない） | 7.8 |
| 一覧 | グループ見出し 36px（sticky）＋行 36px。並びは 7.6 の順。完了が 10 を超えたら完了を畳む。Discard 済みは初めから畳む | `.group-head`・`.row` |
| 下の帯 | 36px、12px `--text-tertiary`。タスク0・初回は出さない | `J K 移動 · ↵ 開く · C 指示を書く · / 絞り込み · ⌘K コマンド`（効くキーだけ） |

- 状態: 初回（9.6）／タスク0・0 件（7.11）／読み込み中（7.12）／エラー（列見出しの上に 7.13、一覧は前回の内容を残す）

### 9.2 浮く入力欄 `QuickCompose` — 見本 `new-task`・`compose-workspace`・`compose-duplicate`

どの画面（タスク画面・Stats・Workspaces・Workspace の画面・Settings）の上にも、同じ部品をアプリの一番上の層に出す（`main.tsx` の `<App>` の直下。画面の部品の中に置かない）。

| 区画 | 寸法・配置 | 部品 |
|---|---|---|
| 幕 | 窓全体、`--overlay` | `.overlay-layer` |
| 箱 | 幅 680px（1366px 未満 640px）、上から 96px、中央、角丸 12px、影 | `.quick-compose` |
| 見出しの帯 | 40px、下に線 | 「New task」（12px/500）＋リポジトリ名＋（複製のとき）「· 複製元: {題名}」＋右に `Esc` |
| 入力 | 最小 88px（4行）、内側 16px 20px | `.composer`（枠なし） |
| 下の帯 | 36px、上に線、12px `--text-tertiary` | 左「開始するとすぐに Agent が動きます（いま 5 / 6 実行中）」（複製のときは 8.1 の文）、右「⌘⇧↵ 開始して開く」（複製で下書きを退避したときは「前の下書きに戻す」） |

- 開いたら入力にフォーカス。下書きがあれば入れて、文の最後にカーソル
- キーと外の操作は 8.7。`role="dialog"`・`aria-modal="true"`・`aria-label="New task"`、Tab を閉じ込める
- `create`（C・左の欄の New task）は、ホームなら上の入力欄にフォーカス、それ以外は `setQuickOpen(true)`。`nav('/tasks/new')` しない

### 9.3 タスク画面 — 見本 `task-*-*.png`・`task-menu`

**タスク画面は読むだけ**。置くもの: 状態の帯、Agent の Terminal（追加の指示は Terminal に直接入力する）、変更一覧と読み取り専用の Diff、検証・Merge・Discard・起動し直す・完了にする。塊の Stage・取り消し、競合を解く操作は置かない（Stage・取り消しと競合解消は 9.9 の Workspace）。直すときは「Workspace で直す」（競合の帯）と「Workspace で開く」の入口から Workspace へ行く。Merge の方式選択と知らせは Workspace と同じ部品（`mergeModeChoices`・`completeTask`）を使う。

```
┌ 上の帯 48px: Tasks › 題名 ✎ [状態]                 [検証を実行] [Discard] [Merge] […] ┐
├ 状態の帯（2.3）                                                                      ┤
├ 情報欄 320px（3.1）───┬ Diff（残りの高さ）──────────────────────────────────────────┤
│ 指示（4行で省略）       │ 帯 40px: ファイル名 +18 −6 [変更]  [Diff|File] [Workspace で開く] [⧉] │
│ 数字の4区画             │ Monaco の Diff（4.1 の配色）                                │
│ 詳細（定義の表）        ├ Terminal（3.1 の高さ、境目で変えられる）─────────────────────┤
│ 検証                    │ 帯 40px: [Agent ●] [Shell] [+]               [Agent を停止] │
│ Diff のファイル一覧     │ 出力（4.2 の配色）。追加の指示はここに直接入力する           │
└────────────────────────┴─────────────────────────────────────────────────────────┘
```

情報欄（区画は上下 16px 左右 20px、区画の間は線）:

| 区画 | 中身 |
|---|---|
| 指示 | 13px/20px で 4 行まで、「すべて表示」で開く |
| 数字の4区画 `.figures` | 1つの枠を十字に4つに区切る。**経過**（`Duration`、補足「うち待ち 6分」。0 なら補足なし）、**費用**（作業中は札「途中」・10 秒ごとに更新。単価が無ければ「—」・補足「単価が未設定」）、**変更**（値「3 files」、1 なら「1 file」。補足 +42 −11）、**追加の指示**（「1 回」、補足「最後は 9分前」） |
| 詳細 `.dl` | 種類（札）、Agent（`Claude Code · opus`、3.2 の省略と title）、Base branch、**Workspace（folder-open＋名前全体を等幅のリンク → `/workspaces/:id`）**、Setup、作成 |
| 検証 | 見出しの横に合否＋相対時刻、右に「再実行」（ghost sm）。コマンドと出力の末尾 3 行（`--bg-inset`、折り返す）。未実行なら「未実行」＋右に「検証を実行」、下に「未実行のまま Merge すると確認が出ます」（作業中は「Agent が終わったら検証します。未実行のまま Merge すると確認が出ます」）。検証コマンドが無ければ「検証コマンドがありません」＋リンク「設定ファイル →」 |
| Diff | 見出しの横に「3 files · +42 −11」（競合があれば「· 競合 1」）。ファイルの行 30px: `FileChangeBadge`（7.7）＋パス（頭を省略）＋増減＋右に arrow-up-right（乗ったとき・選んでいるときだけ。押すと `/workspaces/:id?file=<パス>`）。行を押すと右の Diff にそのファイル |

#### 9.3.1 右の作業面の中身の出どころ（v3。指摘 11）

| 状態 | Diff の一覧・右の Diff | 数字の「変更」 |
|---|---|---|
| 要対応・競合・入力待ち・作業中・停止 | Workspace の今の変更（Base branch との merge-base からの差）。変更があれば最初のファイルを開いて始める | 同じ差 |
| 完了 | **Merge のコミットの差**（Merge のコミットの1つ目の親との差）。読めなければ記録の `finalDiff.files` を一覧だけ出し、右に「Merge した差分はコミット {sha 7桁} で見られます」＋「コピー」 | 記録の値（一覧と同じ数になる） |
| Discard 済み | 記録の `lastDiff.files` を一覧だけ（`--text-disabled`、開けない） | 記録の値 |
| 変更が0 | 一覧の区画は「変更はまだありません」、右も同じ文 | 「0 files」 |

数字と一覧の数が食い違う画面を作らない（確かめ方: 13 章）。

#### 9.3.2 状態ごとの違いと Merge の条件（v3）

| 状態 | 状態の帯 | 上の帯の操作（左から） | 右の作業面 |
|---|---|---|---|
| 作業中 `task-working` | なし（承認待ちがあればその帯） | 検証を実行・Discard・Merge・… | Diff＋Terminal（出力の最後に処理中の行） |
| 要対応 `task-attention` | `.band.attention`: 印＋理由（`attentionReason` の全文、コマンドは `<code>`）＋「Terminal で答える ⌘J」 | 同上 | Diff＋Terminal（確認の画面） |
| 入力待ち | `.band.waiting`: 「Agent が次の指示を待っています」＋「Terminal で答える ⌘J」 | 同上 | 同上 |
| 競合 `task-conflict` | `.band.conflict`（2行）: 1行目「main に Merge できませんでした。{ファイル} が main の変更と競合しています」、2行目「Agent に直させるか、Workspace で直してから、もう一度 Merge します。」。右に「Workspace で直す」（通常）・「Agent に直させる」（primary） | 検証を実行・Discard・もう一度 Merge（通常）・… | Diff の帯の下に `.code-note`。競合のファイルが一覧の先頭 |
| 停止 | なし（承認待ちがあればその帯） | 検証を実行・Discard・Merge・… | Diff＋Terminal（「Agent は停止しています」＋終了コード＋通常ボタン「指示を複製して書き直す」） |
| 完了 | なし（同） | …だけ | 9.3.1 の Diff＋Terminal（読み取りだけ） |
| Discard 済み `task-discarded` | `.band.discarded`: 「このタスクは {相対時刻} に Discard しました。Workspace とブランチは削除済みです」＋「指示を複製して書き直す」（通常） | …だけ | 7.11 の空の状態 |

**Merge のボタン（`MergeButton`。Workspace の画面の「main へ Merge」も同じ部品・同じ条件）**

| 条件 | 見た目 | 押したとき |
|---|---|---|
| 作業中 | 押せない（7.1）。title「Agent が作業中です。終わると押せます」 | — |
| 検証が実行中 | 押せない。title「検証の結果を待っています」 | — |
| 要対応・入力待ち・停止で、**検証が合格** | **primary** | そのまま Merge（確認なし）。トースト「Merge しました」 |
| 同、**検証が未実行** | 通常のボタン。title「検証が未実行です。押すと確認が出ます」 | 7.15「検証を実行せずに Merge しますか」（キャンセル／検証を実行／Merge する） |
| 同、**検証が失敗** | 通常のボタン。title「検証が失敗しています。押すと確認が出ます」 | 7.15「検証が失敗したまま Merge しますか」（キャンセル／検証を実行／失敗のまま Merge する） |
| 検証コマンドが無い | primary | 確認なし |
| 変更が0 | 通常のボタン | 7.15「変更なしで完了にしますか」 |
| 競合 | 「もう一度 Merge」（通常。primary は帯の「Agent に直させる」） | 検証の条件は上と同じ |
| 完了・Discard 済み | 出さない | — |

- 「Agent に直させる」: Agent に決まった指示を送る（「Base branch {main} を取り込み、{ファイル} の競合を解いて、検証（{コマンド}）が通るまで直してください」）。状態は作業中に戻る
- 「Workspace で直す」: Workspace で Base branch を取り込み（競合の印が入る）、最初の競合のファイルを開いた Workspace の画面へ
- 状態: 読み込み中（7.12）／タスクが無い（「このタスクは見つかりません」＋「Tasks へ」）

#### 9.3.3 「…」のメニュー（v3。R7・指摘 5）— 見本 `task-menu`

7.22 の部品。Discard・Merge・検証を実行は上の帯にあるので、メニューに重ねない。

| まとまり | 行 | 出す状態 |
|---|---|---|
| 1 | 題名を直す（pencil・`F2`） | 全状態 |
| 1 | 指示を複製して書き直す（copy） | 全状態 |
| 2 | Workspace を開く（folder-open） | 要対応・競合・入力待ち・作業中・停止（完了・Discard 済みは出さない） |
| 2 | ブランチ名をコピー（git-branch・右にブランチ名） | 全状態（Discard 済みは削除済みでもブランチ名の記録をコピー） |
| 2 | Merge のコミットをコピー（git-commit-horizontal・右に sha 7 桁） | 完了 |
| 2 | この組み合わせを Stats で見る（chart-column） | 全状態（`/stats?kind={種類}` で、その Agent · モデルの行を選んだ状態） |
| 3 | Agent を停止（square） | 要対応・入力待ち・作業中（Terminal の帯の「Agent を停止」と同じ） |

コピーした行は、メニューを閉じてボタンの title を 2 秒「コピーしました」にする（トーストにしない）。

### 9.4 Stats — 見本 `stats-*.png`・`stats-few`

| 区画 | 寸法・配置 | 中身 |
|---|---|---|
| 上の帯 | 48px | 「Stats」＋種類のチップ（すべて＋種類、件数は選んだ期間の数）、右に**期間**（`.select.sm`、clock＋「過去 30 日」。選択の箱に 過去 7 日 / 過去 30 日 / 過去 90 日 / すべて。アドレスの `range`） |
| 本文 | 外周 24px、最大幅 1240px、区画の間 24px | |
| 上の数字 `.summary` | 1つの枠を5つに区切る | タスク・完了率・検証合格率・費用の合計・合格1件あたりの費用（補足は v2 のまま。補足が無い区画も高さはそろえる） |
| 2列 `.split` | `minmax(0,1fr) 400px`（1200px 未満は1列） | 左「費用と合格率」、右「種類ごとの推奨」 |
| 費用と合格率 | 枠の中に SVG（高さ 276）＋凡例＋注記 | 下の「図の決まり」 |
| 種類ごとの推奨 | 表（種類｜推奨の Agent · モデル｜平均費用） | 選んでいる種類の行は地 `rgb(47 107 232 / .07)` |
| 組み合わせ | 表（v2 のまま）。名前は表示名（ID を出さない） | |

図の決まり（v3 で足したもの）:

- **縦軸は上を 104% まで取り、目盛りは 100% まで**（合格率 100% の点が枠の上端に掛からない）。下は最小値を 10% で切り下げた値
- 横軸は $0.00 から最大値を切り上げた値まで 4〜5 目盛り
- **同じ座標の点は1つにまとめる**（費用の差 $0.01 未満・合格率の差 1% 未満）。名前は「{n} 組み合わせ」、点に乗るか Tab で止まると、名前と件数の一覧（`.popover`）を出す。推奨が含まれていれば点は推奨の色
- **点の名前は図の内側に収める**: 右 → 左 → 上 → 下の順に、図の枠と、ほかの名前・点に重ならない位置を選ぶ。どこにも入らなければ名前を出さず、点に乗ったときに出す（注記に「名前を省いた点があります」）
- **組み合わせが1つ（費用と検証の両方がある組み合わせが2つ未満）のときは図を出さない**。図の場所に `.chart-empty`: 見出し「比べる組み合わせが 1 つだけです」＋「{種類}で使ったのは {Agent · モデル} だけです。別の Agent · モデルでも完了か Discard すると、ここに費用と合格率の図が出ます。数字は下の表で見られます。」。費用が取れないために描けない組み合わせだけのときは「費用が取れないため図に出せません」＋名前
- 文字は 12px（本文より大きくしない）。点は半径 5、`minCount` 以上は塗り・未満は線だけ、推奨は `--accent-text`
- 「すべて」を選んだときは、件数のいちばん多い種類の図（見出しの補足に種類名）

### 9.5 Settings — 見本 `settings-general`・`agents`・`settings-tasks`・`settings-config`・`settings-keys`

全区分に共通:

| 区画 | 寸法・配置 | 中身 |
|---|---|---|
| 上の帯 | 48px | パンくず `Settings › {区分}`。右の操作は区分ごと（Agents だけ「確かめた時刻」と「再検出」） |
| 承認待ちの帯 | 2.3（設定ファイルの区分では出さない） | |
| 左の区分 `.subnav` | 幅 200px（1200px 未満 168px）、右に線、内側 16px 8px、行 30px | 一般・Agents・タスク・設定ファイル・キー。Agents の右に橙の丸（**「ログインが必要」と「不明」の数**。未導入は使わない選択もあるため数えない。R9）、設定ファイルの右に青の丸（承認待ちのとき「1」） |
| 本文 `.settings-body` | 内側 24px 32px（1200px 未満は左右 24px）、最大幅 960px、区画の間 20px | 区分ごと（下） |

- 行き方: 左の欄の下の「Settings」→ `/settings/general`。⌘,。⌘K「Settings を開く」「Agents を開く」。入力欄の「設定 →」は `/settings/agents#<id>`。承認の帯・左の欄の承認待ちはダイアログ（9.7）を開き、その中の「ファイル全体を見る」は `/settings/config`
- 作っていない区分は subnav に出さない（押して別の画面へ飛ぶ偽のリンクを作らない。指摘 7）
- 旧い `SettingsDialog` は無くす（2項目は「一般」へ）

#### 9.5.1 一般 `/settings/general` — 見本 `settings-general`

| まとまり | 行 | 操作 | 説明（12px） |
|---|---|---|---|
| Agent の実行 | 同時に動かす Agent の上限 | `Stepper`（1〜100、既定 6）。左に「いま 5 が実行中」 | 要対応・競合・入力待ち・作業中のタスクを数えます。上限に達すると、タスクを終えるか Discard するまで New task を始められません。 |
| Agent の実行 | Base branch の初期値 | `.select`（今のブランチ／既定のブランチ／ブランチの一覧） | New task で最初に選ばれるブランチ。「今のブランチ」でも、今のブランチがタスクのブランチ（`task/…`）なら既定のブランチを使います。 |
| この Mac | 画面の接続の鍵を保存する | `Switch`（既定オン） | 保存すると、アプリを開き直しても同じ鍵で画面がつながります。保存しないと、起動のたびに新しい鍵を作ります。保存先は Lineup の設定フォルダで、自分だけが読めます。 |

下に注記（info）: 「この区分の設定はこの Mac だけに保存し、リポジトリの `workbench.config.json` には書きません。変えるとすぐに使われます。」

#### 9.5.2 Agents `/settings/agents` — 見本 `agents`

v2 の 9.5 のまま（一覧の列・開いた行・状態の表・導入とログインのコマンド・「Terminal で実行」の引き出し・検出の API・`#<id>`）。v3 で変えたもの: subnav の丸の数え方（上）、名前の省略（3.2）。

Agent の使える状態（タスクの状態とは別の表。v2 のまま）:

| 状態 | 文字 | 印 | 色 |
|---|---|---|---|
| ready | 使える | `CircleCheck` | `--status-done` |
| login | ログインが必要 | `KeyRound` | `--status-waiting` |
| unknown | 不明 | `CircleHelp` | `--status-neutral` |
| missing | 未導入 | `CircleDashed` | `--status-neutral` |

#### 9.5.3 タスク `/settings/tasks` — 見本 `settings-tasks`

| まとまり | 中身 |
|---|---|
| 種類 | 見出しの補足「指示の言葉から推定します。Stats の推奨も種類ごとに決めます」、右に ghost sm「種類を足す」。表（行 40px）: 並べ替え（乗ったとき・選んだときだけ ↑↓ の sm アイコンボタン。ドラッグは使わない）｜種類｜推定の言葉（どれかが指示にあれば。折り返す）｜実績（件数、右揃え）｜直す（pencil）。表の下に「上から順に当てはめます。どれにも当たらなければ、前回の種類を選びます。」。直す・足すは行の中で入力に変わる（名前 `.input`、言葉は「・」区切りの `.input`）。種類を消すのは直すの中の「この種類を消す」（実績があれば「実績 n 件は『その他』として残ります」と確認） |
| 推奨の決め方 | 補足「New task の初期値と Stats で同じ決め方を使います」。行: 件数（`Stepper`、件）・完了率（%、5 刻み）・検証合格率（%、5 刻み）。下に「3つを満たす組み合わせのうち、1件あたりの平均費用がいちばん低いものを推奨にします。費用が取れない組み合わせは候補から外します。」 |
| Merge | Merge の方式（`RadioList`: 「早送りできるときは早送り」main に新しいコミットが無ければ、履歴を1本のまま進めます／「いつも Merge のコミットを作る」タスクごとに1つのコミットで main に入ります）。Merge したら Workspace を削除する（`Switch`、既定オン。説明「ブランチは残します。Merge した変更はタスク画面の Diff で見られます。」） |

- 保存先: この Mac の Lineup の設定（リポジトリごと）。`workbench.config.json` に `taskKinds` があるときはそちらを使い、表を読み取りだけにして上に「`workbench.config.json` で決めています」＋「設定ファイル →」
- v1 の Workspace の画面の「Merge の方式」（`<details>` と素のラジオ）は、ここに移して無くす

#### 9.5.4 設定ファイル `/settings/config` — 見本 `settings-config`

| 区画 | 中身 |
|---|---|
| 状態 `.trust-head` | 承認待ち（地 `--accent` の 8%）: shield-check＋「承認待ち · 変更 3 件」＋「`workbench.config.json` が {12分前} に変わりました。承認するまで、増えた検証コマンドとモデルは使えません。」＋右に primary「内容を見て承認」（9.7 のダイアログ）。承認済み: circle-check（緑）＋「承認済み」＋「最後に承認: {相対時刻}」、ボタンなし。ファイルが無い: 「`workbench.config.json` はありません。組み込みの Agent と既定の値で動きます。」 |
| ファイル `.file-path` | file-cog＋等幅のパス（リポジトリ名から）＋右に ghost sm「ファイル全体を見る」（下に読み取りだけの Monaco を開く。高さ 360px、4.1 の配色、承認待ちなら前回承認した内容との Diff） |
| 承認済みの内容 | `.change-list.flat` を1つの枠に。区分（12px `--text-tertiary`）: 検証コマンド（Merge の前に実行）・Setup command（Workspace を作ったときに実行）・Agent・モデル。値は等幅、右に用途（12px） |
| 承認の記録 | 表: 日時（`RelativeTime`）｜変わった所（「検証コマンド +1 · モデル +2」）｜結果（承認／承認しなかった） |

#### 9.5.5 キー `/settings/keys` — 見本 `settings-keys`

説明1文「キーは変えられません。? でどの画面からでもこの一覧を開けます。1文字のキーは、入力欄・Terminal・エディタで文字を打っているときは効きません。」＋ 7.16 の表を画面ごとのまとまり（全画面・Tasks・入力欄・タスク画面・Workspace）で2列に（1200px 未満は1列）。表の行 36px、キーの列 132px（`table-layout: fixed`、説明は折り返す）。`?` のダイアログ（`.dialog.wide`、幅 720px）も同じ `ShortcutTable`。

### 9.6 初回（使える Agent が0）— 見本 `first-run-*.png`

ホームの入力欄と一覧の代わりに出す（タスクが1件以上あるときは一覧を残し、上の帯の下に `.band.attention`「使える Agent がありません」＋「Agents を開く」）。

| 部分 | 寸法 | 中身 |
|---|---|---|
| 枠 `.first-run` | 本文の左上から 48px 32px、最大幅 860px、間 20px、左揃え | |
| 見出し | 16px/600 | 使える Agent がまだありません |
| 本文 | 14px/22px、最大 620px | Lineup は、この Mac に入っている Agent の CLI に作業させます。下のどれか1つを入れてログインすると、この画面の上に指示を書く欄が出て、すぐに始められます。 |
| 一覧 `.setup-list` | 1つの枠、行は上下 12px | 列 `132px minmax(0,1fr) auto`: 名前＋状態（「未導入」／「ログインが必要」）｜**状態に合うコマンド**（未導入なら導入のコマンド、ログインが必要ならログインのコマンド。v3。R8）｜「Terminal で実行」 |
| 補足 | 13px | 入れたら Terminal で一度起動してログインし、「再検出」を押します。（コードの札を文に入れない） |
| ボタン | md | 「再検出」（primary）、「Settings › Agents で詳しく見る」（ghost） |
| 注記 | 12px `--text-tertiary` | 探した場所（PATH の主なフォルダ）。Aider・Ollama・自作の Agent は Settings › Agents から |

- 並びは Claude Code・Codex CLI・Gemini CLI の3つだけ（指摘 29）
- 上の帯は「Tasks」だけ、下の帯なし。左の欄は「Agent 0 / 6 実行中」（今日の費用・件数は出さない）

### 9.7 設定の承認 — 見本 `approve-*.png`・`settings-config`

- 入口（どれも同じダイアログ）: 全画面の `.band.approval`「`workbench.config.json` が変わりました。承認するまで、増えた Agent・モデル・検証コマンドは使えません」＋「内容を見て承認」（primary）／左の欄の `.side-alert`／⌘K「設定を承認」／入力欄の「検証: 承認待ち」／Settings › 設定ファイル
- ダイアログ `.dialog.wide`（幅 600px、`role="dialog"`・`aria-modal`・`aria-labelledby`）: 見出し「設定ファイルの変更を承認しますか」→ 本文「承認すると、下のコマンドを Lineup がこの Mac で実行できるようになります。」→ **変更の一覧** `.change-list` → 下の帯: 左に「ファイル全体を見る」（ghost。`/settings/config` へ移って Diff を開く）、右に「キャンセル Esc」「承認する」（primary・shield-check）
- **変更の一覧は、設定の鍵名と JSON を出さない**（指摘 10）。前回承認した内容との差だけを区分ごとに出す:

| 設定の鍵 | 区分の見出し | 行の値 | 右の用途（12px） |
|---|---|---|---|
| `verifyCommands` | 検証コマンド | コマンド1つずつ（等幅） | 「Merge の前に実行」 |
| `setupCommands` / `setup` | Setup command | コマンド1つずつ | 「Workspace を作ったときに実行」 |
| `agents[]` | Agent | 「{label}（`{command} {args}`）」 | 「この Mac で起動します」 |
| `agents[].models` / `models` | モデル | 「{Agent の表示名} · {モデル}」 | — |
| `taskKinds` | 種類 | 種類の名前 | 「推定の言葉: …」 |
| `baseBranch` | 既定の Base branch | ブランチ名 | — |
| 上に無い鍵 | その他 | 「ほかに {n} 項目が変わりました」 | 「ファイル全体を見る」で確かめる |

- 行: 24px、左に `+`（`--diff-add`）／`−`（`--diff-del`）、等幅 13px の値。変わらない行は出さない（区分ごと変わっていなければ区分を出さない）
- 承認・キャンセルの後は元の画面へ戻り、帯と左の欄の行を消す（キャンセルなら次に開いた画面でまた出す。2.3）

### 9.8 Workspaces — 見本 `workspaces`

| 区画 | 寸法・配置 | 中身 |
|---|---|---|
| 上の帯 | 48px | 「Workspaces」＋件数（12px `--text-tertiary`）、右に ghost「空の Workspace を作る」（plus。タスクを作らず手で直すとき。ダイアログ: ブランチ名 `.input`・Base branch `.select`・「作る」） |
| 承認待ちの帯 | 2.3 | |
| 表 `.ws-list` | 列見出し 32px、行 40px、左右 24px、間 16px。列は 3.1 | 状態（`TaskStatusIcon`。リポジトリ本体は頭文字の印）｜タスク（題名 13px/500。タスクの無い Workspace は「タスクなし」を `--text-tertiary`）｜ブランチ（等幅）｜変更（「3 · +42 −11」、競合は「· 競合 1」を紫、無ければ「変更なし」）｜Agent · モデル（7.8 と同じ）｜最終更新（`RelativeTime`）｜→（乗ったときだけ） |
| 並び | | 1行目にリポジトリ本体（「リポジトリ本体（{名前}）」）、次にタスクの Workspace を 7.6 の状態の順、同じ状態は新しい順 |
| 注記 | 13px `--text-tertiary`、上下 16px | 「Workspace はタスクを始めると自動で作られ、Merge か Discard で削除されます。完了・Discard 済みのタスクの変更は、タスク画面の Diff で見られます。」 |
| 下の帯 | 36px | `J K 移動 · ↵ 開く · G T Tasks へ` |

- カードの格子・「動作中のエージェントはありません」の文・「ホームへ戻る」ボタンを出さない（指摘 9）
- 行を押す・↵ で Workspace の画面。右クリックで 7.22 のメニュー（Workspace を開く・タスクを開く・ブランチ名をコピー・Finder で開く。空の Workspace だけ「Workspace を削除」）

### 9.9 Workspace の画面 — 見本 `workspace`・`compose-workspace`

**Workspace は直す画面**。ファイルの木、エディタ、塊の Stage・取り消し、Commit、競合の解消、複数 Terminal、Merge を持つ。タスク画面（9.3）は読むだけなので、これらの操作はここだけにある。Merge の方式選択と知らせは、タスク画面と同じ部品を使う。

```
┌ 上の帯 48px: Workspaces › 題名 [⎇ task/login-redirect] [状態]   [タスクを開く] [⌘P] [⌘⇧F] [⌘\] […] ┐
├ 状態の帯（承認待ちのとき）                                                                       ┤
├ ファイル 240 ─┬ タブ 36px ──────────────────────────────────────┬ 変更 300 ────────────────┤
│ 帯 36px  [+]  │ 帯 40px: パス +18 −6 [変更]       [Diff|File] [⧉] │ 帯 36px 変更 3 [すべて Stage] │
│ 木（行 26px）  │ Monaco（4.1）。Diff の塊の見出しに [取り消す][Stage] │ Stage 済み 1                 │
│               │                                                  │ 未 Stage 2                   │
│               ├ Terminal 280px ───────────────────────────────────┤ Commit の入力・[Commit ⌘↵]  │
│               │ [Agent ●] [Shell ×] [+]            [Agent を起動] │ 検証の結果・[main へ Merge]   │
└───────────────┴──────────────────────────────────────────────────┴──────────────────────────┘
```

| 区画 | 寸法・配置 | 中身 |
|---|---|---|
| 上の帯 | 48px | パンくず `Workspaces › {タスクの題名}`（タスクが無ければブランチ名。リポジトリ本体なら「リポジトリ本体」）＋ブランチの札 `.branch-tag`（git-branch＋等幅、地 `--bg-active`）＋タスクの状態（`TaskStatusIcon`＋名前）。右: ghost「タスクを開く」（arrow-up-right。タスクがあるとき）・アイコンボタン「ファイルを開く ⌘P」（file-code）・「全体を検索 ⌘⇧F」（search）・「エディタを左右に分ける ⌘\」（columns-2）・「…」（7.22: パスをコピー・Finder で開く・空の Workspace だけ区切りの下に「Workspace を削除」） |
| ファイルの木 `.ws-tree` | 幅は 3.1、上から下まで、地 `--bg-app`、右に線 | 帯 36px（「ファイル」12px/600＋右に file-plus の sm アイコンボタン「新規ファイル」）。木 `.tree`（`role="tree"`）: 行 26px、字下げ 12px、角丸 6px、左右 4px の余白。開閉は `ChevronRight`/`ChevronDown` 12px、`Folder`/`FolderOpen`/`File` 14px（`--text-tertiary`）、名前 13px（省略）、右端に変更の丸 6px（7.7）。選んだ行は地 `--bg-active`。↑↓ で移動、→ で開く、← で閉じる、↵ で開く。右クリックで 7.22（新規ファイル・名前を変える・パスをコピー・区切り・削除（danger）） |
| タブ `.ed-tabs` | 36px、地 `--bg-app`、下に線。1行で、入らなければ横に流す（スクロールバーは出さない。ホイールで流す） | タブ: 左右 12px/4px、13px、右に線。ファイルは `File`、差分は `FileDiff` の印（「（差分）」と文字で書かない）。選んだタブは地 `--bg-canvas`・文字 `--text-primary`。× は 20px のアイコンボタン（選んだタブと乗ったタブだけ見える）。保存していないタブは × の代わりに 8px の丸（乗ると ×） |
| エディタの帯 | 40px（タスク画面の Diff の帯と同じ部品） | パス（等幅・頭を省略）＋増減＋`FileChangeBadge`、右に Diff / File の切り替え（チップ）・パスをコピー |
| エディタ | 残り | Monaco（4.1 の配色）。Diff の塊の見出しの行（28px）の右に「取り消す」（ghost sm・undo-2。7.15 の確認）と「Stage」（通常 sm・plus）。Stage 済みの塊は「外す」（minus）。v1 の「未 stage の変更」の欄は無くし、塊の操作をここに集める |
| 分割（⌘\） | エディタを左右に2つ（間に 1px の線）。それぞれにタブ。もう一度で1つに | |
| 全体の検索（⌘⇧F） | ファイルの木の欄を検索に差し替える（帯「検索」＋×で木に戻る）。検索の入力 32px、「置換」の切り替え、結果はファイルごとの行 26px（一致の数、押すとその行を開く） | |
| ファイルを開く（⌘P） | ⌘K と同じ形の箱（上から 96px、幅 560px）。パスの一部で探す | |
| Terminal `.term` | エディタの下、高さ 280px（境目で変えられる）、地 `--bg-inset`、4.2 の配色 | 帯 40px: タブ `.tabbtn`（Agent〔タスクの Agent。状態の印〕・Shell〔× 16px〕）・＋（Terminal を追加）、右に ghost sm「Agent を起動」（bot。タスクの無い Workspace だけ。押すと 7.5 の一覧から選んでこの Workspace で起動。タスクにはならず Stats に数えない） |
| 変更の欄 `.ws-changes` | 幅は 3.1、上から下まで、地 `--bg-app`、左に線 | 帯 36px（「変更」＋件数、右に ghost sm「すべて Stage」）。まとまり「Stage 済み n」「未 Stage n」（28px、12px `--text-tertiary`。0 のまとまりは出さない）。行 `.chg-row` 30px: `FileChangeBadge`＋パス（頭を省略）＋右に sm アイコンボタン（未 Stage は plus「Stage する」、Stage 済みは minus「Stage から外す」。乗ったとき・選んだときだけ）。行を押すとエディタでその Diff。素のチェックボックスは使わない |
| Commit `.commit-box` | 内側 12px、上に線、間 8px | Commit のメッセージ（`.input` 32px、1行、⌘↵ で Commit）・primary md「Commit」（git-commit-horizontal＋右に ⌘↵）・補足「Stage 済みの 1 ファイルを Commit します」。押せないとき（Stage 済み 0・メッセージが空）は 7.1 の見た目で title に理由（「Stage したファイルがありません」「メッセージを書くと押せます」）。変更が0なら区画ごと出さない |
| Merge `.merge-box` | 内側 12px、上に線 | 1行目に検証の結果（印＋「検証 `npm test` が失敗」＋相対時刻）、2行目に「main へ Merge」（`MergeButton`。この欄では Commit が primary なので、合格でも通常のボタン）。リモートがあるときだけ右に ghost sm「Push」「PR を作る」。タスクの無い Workspace は検証の行を出さない |

- `?file=<パス>` で来たら、そのファイルをタブで開き（変更があれば Diff）、木でもそこまで開いて選び、見える位置までスクロールする（指摘 9）
- 「Workspace で直す」（競合）で来たら、最初の競合のファイルを開き、Monaco の競合の色（4.1 の `merge.*`）で印を出す
- Terminal は利用者のログインシェル。見本・撮影では 13.2 の決まり

## 10. アイコンの対応（lucide-react）

v1・v2 の表に足すもの:

| 所 | アイコン |
|---|---|
| エディタを左右に分ける | `Columns2` |
| Stage から外す / Stage する | `Minus` / `Plus` |
| 新規ファイル | `FilePlus` |
| 左の欄を畳む / 開く（⌘K の操作の印） | `PanelLeftClose` / `PanelLeftOpen` |
| 接続が切れた | `WifiOff` |
| 塊を取り消す | `Undo2` |
| ファイル全体を見る | `Eye` |
| 設定ファイル | `FileCog` |
| 並べ替え | `ArrowUp` / `ArrowDown` |
| Commit | `GitCommitHorizontal` |
| Agent を起動 | `Bot` |
| タスクを開く（Workspace の画面から） | `ArrowUpRight` |

## 11. 文言の決まり

用語は英語（Agent・Workspace・Terminal・Diff・Merge・Discard・Commit・Stage・Stats・Settings）、説明は日本語、状態名は名詞、ボタンは動詞。

**使わない言葉（v3 で表にした）**

| 使わない | 使う | 例・理由 |
|---|---|---|
| 止まった | 停止 | 状態名（7.6） |
| やめる・やめた | Discard する・Discard した | 操作名と合わせる |
| エージェント | Agent | 用語は英語 |
| 端末 | Terminal | 同上 |
| 作業場・ワークスペース | Workspace | 同上 |
| ステージ・コミット・マージ（ボタン・見出し） | Stage・Commit・Merge | 同上 |
| 未実行です・合格です | 未実行・合格 | 状態は名詞で、「です」を付けない |
| 1 files | 1 file | 英語の単位は単数・複数を分ける |
| README.md（差分） | 印 `FileDiff` で示す | 括弧の補足をタブ名に入れない |
| エラーが発生しました・操作に失敗しました | {何}に失敗しました | 対象を書く（7.14） |
| 動作中のエージェントはありません。次の行動を選んでください | 書かない | 中身の無い前置き |
| ホームへ戻る（ボタン） | 置かない | 左の欄で足りる |
| `??`・`M`・`UU`（画面の文字） | 変更・新規・削除・改名・競合 | 7.7 |
| 設定の鍵名（`verifyCommands`）・JSON の配列 | 区分の見出しと値 | 9.7 |
| 知りたいこと・ポイント | 書かない | 依頼の言葉を見出しにしない |

- **確認の見出しは問い**（「このタスクを Discard しますか」）。動詞1語の見出し（「Discard」「Merge」）にしない。本文は結果だけ。ボタンは「動詞＋する」（7.15）
- 「〜してください」は説明文でだけ使い、ボタン・見出し・短い理由には使わない
- **単位**: 時間の単位は数字に詰める（18分・3分前・2時間）。数の単位は半角空白を入れる（3 件・1 回・3 files）。どちらも改行で離さない（`&nbsp;`）
- **0 の扱い**: 補足が 0 なら補足ごと出さない（「うち待ち 0分」）。合計が 0 の区画（$0.00・0%）は、実績が無いなら区画ごと出さない（7.11）。増減の片方が 0 のときだけ「−0」を `--text-tertiary` で出す（列をそろえるため）
- 経過時間は 7.17 の丸め方
- 入力欄の開始は「開始」。ボタンはアイコンだけで `aria-label="開始"`
- 一覧の理由は 12 文字まで（7.8 の表）
- 推定・自動のものは、そうだと分かる言葉を title に入れる（「指示から推定しました。押すと変えられます」）
- 押せない理由は title に「〜です。〜すると押せます」（「Agent が作業中です。終わると押せます」）

## 12. 使わないもの（数えて 0 件にする）

v1・v2 の一覧（素の `<select>`、`window.confirm()`/`alert()`、絵文字、点滅・回転・脈打つ印・`animation`・`@keyframes`、グラデーション、見出しの上の小さなラベル、カードの中のカード・カードを並べた数字、状態の色の流用、飾りのアイコン、中央揃えの空の状態、同じ帯に primary が2つ、新しいタスクのための専用ページ、画面ごとに別の状態のアイコン、Agent・モデルの ID 表示、UTC の生の時刻、文字の記号で描いた木、textarea のリサイズの印、本文より大きな図の文字）に足すもの:

- **不透明度で薄めた押せないボタン**（`.btn[disabled] { opacity }`）
- **押して何も起きないボタン・メニュー・区分のリンク**（`onClick` の無いボタン、`href="/"` の仮のリンク）
- **素のチェックボックス・`<input type="number">`**（`Switch`・`Stepper` を使う）
- **カードの格子**（Workspaces を含めて、一覧は表で）
- **git の生の記号**（`??` `M` `UU`）と **Monaco の既定のテーマ**（`vs-dark` をそのまま使う・既定の差分の色）
- **直書きの色**（`#7cb7ff` など。変数か 4.1・4.2 の表から作る）
- **裏の通信の失敗のトースト**・対象の無い失敗の文
- **行が無いのに出す列見出し・意味の無い絞り込み・$0.00 の区画**
- **読み込み中に消える入力欄・4px 以上跳ねるレイアウト**
- **二重のフォーカスの輪・角丸の外に出る四角い輪**
- 本文の外側の余白（`.main` の padding。上の帯が左の欄とずれる）
- ホスト名・ユーザー名の写った Terminal の見本

見本では `render.mjs` で横スクロール・切れを、`grep` で `animation`・`gradient`・`<select`・絵文字・禁止語（11 章）を数えて、どれも 0（Terminal の出力の記号 ✕ ❯ ✻ は CLI の実際の出力なので除く。`opacity` は使えない Agent の行の名前だけ）。

## 13. 実装の順番と確かめ方

### 13.1 順番

| 順 | 中身 | 確かめ方 |
|---|---|---|
| 1 | `workbench.css` を `styles.css` の土台にする（:root・部品・画面の class）。旧い `main { padding }` を消す | 14 章の class がすべて CSS にある。`.main` の padding が 0。上の帯の文字の中心が y=24 |
| 2 | 状態を7つに、`TaskStatusIcon` を1つに。`FileChangeBadge` を1つに | 印を出しているコードが `TaskStatusIcon` だけ。画面に `??` が 0 |
| 3 | 左の欄（2.2）・印だけの左の欄・上の帯・状態の帯（承認待ちを全画面に） | 1024・1280・1440・1920 で撮る。設定を書き換えると Settings › 設定ファイル以外のどの画面にも帯 |
| 4 | `Composer`・選択の箱（キー操作・外のクリック）・`QuickCompose` | どの画面でも C → 書く → ⌘↵ で、画面が移らずタスクが増える。Esc・↑↓・外のクリックが 8.7 のとおり。IME の変換中の Esc で閉じない |
| 5 | 読み込み中（7.12） | 0・400・1000ms で入力欄と一覧の先頭の `top` の差が 0。Agent 名が ID で出る瞬間が 0 |
| 6 | Tasks（9.1） | `home-*.png` と並べる。長いモデル名の見本（OpenRouter・Ollama）で隣の列に重ならない |
| 7 | タスク画面（9.3）・Merge の条件・「…」 | 作業中で Merge が押せない。未実行・失敗で確認が出る。「…」の全項目が動く。完了・Discard 済みで「n files」と Diff の一覧の数が同じ |
| 8 | Stats（9.4） | 期間を変えると数が変わる。組み合わせ1つで図が出ない。100% の点が枠に掛からない |
| 9 | Settings の5区分（9.5）・初回・承認（9.6・9.7） | 左の欄の Settings から5区分すべてに行ける。`SettingsDialog` が無い。承認ダイアログに鍵名と `[` `]` が 0 |
| 10 | Workspaces・Workspace の画面（9.8・9.9）・Monaco と xterm の配色（4.1・4.2） | `?file=src/login.ts` で木の `src` が開いて選ばれる。追加の行の地が `#3fb27f21`。カードが 0 |

どの段でも: 1024×700・1280×800・1440×900・1920×1080 で撮って文字の欠け・はみ出し・重なりが 0、12 章が 0、1文字のキーが入力中に効かないこと、指示や題名に `'` `"` `<` を含むタスクで一覧・⌘K・入力欄・Workspaces が壊れないことを確かめる。

### 13.2 見本データ（`LINEUP_DEMO=1`）の決まり（v3。R12・指摘 13・34）

README・比較の画像・外部評価はこの見本で撮る。見本が矛盾すると設計の良し悪しを判断できない。

| 状態 | 見本が必ず持つもの |
|---|---|
| 要対応 | Workspace のブランチに実際の変更（一時リポジトリにファイルを作ってコミット、または未コミットの変更）。Terminal に確認の画面（Agent の CLI の実際の出力の形）を流す。帯の理由と一覧の短い理由が同じ種類 |
| 入力待ち | 変更あり。Terminal の最後に入力の促し |
| 作業中 | 変更あり。Terminal の最後に処理中の行。費用は「途中」。Merge は押せない |
| 停止 | Terminal に終了コード。理由「終了コード n」 |
| 競合 | main にも同じファイルのコミットを積み、実際に競合させる。`.code-note` の行番号とコミットが実在 |
| 完了 | Merge のコミットが main にあり、9.3.1 の Diff がそれを読む。数字とファイルの数が同じ |
| Discard 済み | Workspace とブランチが無い。記録の `lastDiff.files` がある |

- **上限に達した状態にしない**（例 5 / 6。上限の見本は `LINEUP_DEMO=limit` で別に作る）
- 生きた Agent のプロセスは無いので、Terminal の出力は読み取りだけで流す。追加の指示の送信・「Terminal で答える」は見本では押せない見た目にし、画面の右下に小さく「見本データ」（12px `--text-tertiary`。見本のときだけ）
- **Terminal にホスト名・ユーザー名を写さない**: 見本のシェルは `PS1='$ '`（zsh は `PROMPT='$ '`）、`HOME` は一時フォルダ。パスは `~/sample-app` か `/Users/me/…`。実在の会社名・人名・メールを入れない
- 題名の多い見本・長い題名・引用符・長いモデル名（`openrouter/anthropic/claude-3.7-sonnet:thinking`、`qwen2.5-coder:32b`）の見本を `LINEUP_DEMO=stress` で用意する
- 確かめ方: 見本で全状態の画面を撮り、`mockups/task-*.png` と**中身まで**並べる（帯の文・Terminal・Diff・数字がそろう）

## 14. 構造の約束（class と入れ子）

実装の画面を撮ったとき、下の要素が**この入れ子で**ある（`document.querySelector` で数えて確かめられる）。見本の HTML（`mockups/*.html`）をそのまま JSX に移すのがいちばん早い。

| 画面 | 必ずあるもの |
|---|---|
| 全画面 | `.app > .sidebar + .main`（`.main` の padding は 0）、`.sidebar > .titlebar`、`.sidebar .new-task.btn.primary`（左の欄の primary はこれ1つ）、`.side-foot .capacity-bar > i`、`.side-foot .nav-item[href="/settings/general"]`、`.main > .page-head`（高さ 48px）。左の欄の文字は `.nl` の中。承認待ちのとき `.main > .page-head + .band.approval`（2.3 の例外を除く）、`.side-foot > .side-alert` は `.side-foot` の最初の子。裏の通信が切れたとき `.side-foot .conn-line`。トーストは `.toast-host > .toast`（押した操作の結果だけ） |
| 印だけの左の欄（1200px 未満） | `.sidebar` の幅 72px、`.nl` が見えない、`.nav-item` に title |
| Tasks | `.main > .page-head + .home-compose > .composer`、`.composer > .composer-input + .composer-bar`、`.composer-bar > .opt.kind`・`.opt`・`.opt`・`.composer-send`、`.page-body.task-list > .list-head + .group-head + .row`（行が0なら `.list-head` も無い）、`.row > .cell.agent > b + span`、`.row > .c-kind`（中に `.badge` が無い）、`.main > .list-foot` |
| 読み込み中 | 上と同じ骨格に `.row.sk`・`.opt.loading`、`.composer-send[disabled]` |
| 浮く入力欄 | `.app ~ .overlay-layer > .quick-compose > .quick-head + .composer + .quick-foot`（どの画面の上でも同じ場所）。`[role="dialog"][aria-modal="true"]`。開いた選択は `.popover[role="listbox"] > .combo-head + .combo[role="option"]` |
| タスク画面 | `.page-head > .crumb > .title-edit`、`.page-head > .status`、`.head-actions .btn .bl`、（状態により）`.band.{attention,waiting,conflict,discarded}`、`.task-grid > .info + .work`、`.info > .sec > .figures > .figure`（4つ）、`.info .dl a`（Workspace のリンク）、`.info .files li > .fstat`、`.work > .diff-pane > .pane-head + .code`、`.work > .term > .pane-head + .term-out + .composer.reply`。作業中は Merge が `[disabled]` |
| 「…」のメニュー | `.menu[role="menu"] > .menu-item[role="menuitem"]`、`.menu-sep`。`button[aria-haspopup="menu"][aria-expanded="true"]` |
| Stats | `.page-head .select.sm`（期間）、`.stats-wrap > .summary > .metric`（5つ）、`.split > section` の中に `.chart svg` か `.chart-empty`（どちらか1つ）、`section .tbl-wrap table`。図の中に点の名前の `text` が点（まとめた後）と同じ数 |
| Settings（全区分） | `.settings > .subnav + .settings-body`、`.subnav > .nav-item`（5つ、`aria-current` が1つ） |
| Settings › 一般 | `.settings-body > .set-section > .set-list > .set-row`、`.stepper`、`.switch[role="switch"]`。`input[type="checkbox"]`・`input[type="number"]` が 0 |
| Settings › Agents | `.agent-list > .agent-head + .agent-item > .agent-row`、開いた行に `.agent-detail .steps li .cmd` |
| Settings › タスク | `.kind-table tbody tr`（種類の数）、`.stepper`（3つ）、`.radio-list[role="radiogroup"]` |
| Settings › 設定ファイル | `.trust-head`、`.file-path`、`.change-list.flat > .change-group > .change`。`.band.approval` が無い |
| Settings › キー | `.keys-grid .keys-table`、`.kbds`（同時に押すキー）と並んだ `.kbd`（順に押すキー） |
| 初回 | `.first-run > h2 + p + .setup-list > .setup-row > .cmd`。`.list-head`・`.list-foot`・`.filters` が無い |
| 承認 | `.band.approval`、`.dialog.wide[role="dialog"] .change-list > .change-group > .change`（鍵名の文字列と `[` が無い） |
| Workspaces | `.page-body.ws-list > .ws-head + .ws-row`、`.ws-row` の1行目がリポジトリ本体、`.ws-row > svg`（`TaskStatusIcon`）`+ .ttl + .cell.mono`。カード（`.card`・格子）が 0 |
| Workspace の画面 | `.page-head > .crumb + .branch-tag + .status`、`.ws-grid > .ws-tree + .ws-editor + .term + .ws-changes`、`.ws-tree > .side-head + .tree[role="tree"] > .tree-row[role="treeitem"]`、`.ws-editor > .ed-tabs > .ed-tab` `+ .pane-head + .code`（Monaco の `theme` が `lineup-dark`）、`.ws-changes > .side-head + .ws-scroll > .chg-group + .chg-list > .chg-row > .fstat`、`.commit-box > .input + .btn.primary`、`.merge-box`。`input[type="checkbox"]` が 0 |

React の部品名の対応（v3 で足したもの）: `QuickCompose`（`.quick-compose`。アプリの一番上の層）、`Menu`・`MenuButton`（`.menu`）、`MergeButton`（タスク画面と Workspace の画面で共通）、`FileChangeBadge`（`.fstat`）、`Duration`（経過時間）、`ConnectionLine`（`.conn-line`）、`Switch`・`Stepper`・`RadioList`・`SettingRow`（`.set-row`）、`SettingsGeneral`・`SettingsTasks`・`SettingsConfig`・`SettingsKeys`、`ShortcutTable`（Settings › キーと `?` のダイアログで共通）、`WorkspacesTable`（`.ws-list`）、`WorkspaceView`（`.ws-grid`）、`FileTree`（`.tree`）、`EditorTabs`（`.ed-tabs`）、`ChangesPanel`（`.ws-changes`）、`CommitBox`（`.commit-box`）、`defineLineupTheme()`（4.1）・`xtermTheme()`（4.2）。v2 の部品（`Composer`・`AgentModelList`・`TaskStatusIcon`・`StatusBand`・`TaskFigures`・`RelativeTime`・`CommandLine`・`AgentsSettings`・`FirstRun`・`ConfigApprovalDialog`）と v1 の部品はそのまま。旧い `SettingsDialog`・`LaunchDialog`（Agent の起動は 7.5 の一覧へ）・`HunkPanel`（塊の操作は Diff の見出しへ）・`WorkspaceBar`（上の帯へ）は無くす。
