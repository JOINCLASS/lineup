# AI Workbench 画面設計書 v1

- 2026-12-13 デザイン部。対象は `~/workspace/ai-workbench/src/web/`（Electron＋React）。現状の問題は `audit.md`
- 見本: `mockups/`（`home.html`・`new-task.html`・`task.html`・`stats.html`・`states.html` と同名の PNG、1440×900）。元は `mockups/src/`。変数と部品の CSS は `mockups/src/workbench.css` にあり、**この CSS をそのまま `styles.css` の土台にしてよい**（クラス名は見本用。React の部品名は下の表に合わせる）
- 見本を直したら `python3 mockups/src/build.py` で組み立て直す（`src/*.html` にアイコンと左の欄を差し込み `mockups/` に書き出す）。アイコンは lucide-react（ISC）から取り出した `mockups/src/icons.svg`
- 前提: 用語（Workspace / Agent / Base branch / Diff / Terminal / Setup command / Merge / Discard）と lucide-react のアイコンは別の改修で入る。この設計はその用語とアイコンを前提にする
- 見本のデータ（sample-app・タスク・数字）は架空。ホームの右下の「画面のデータは架空です」は見本だけの注記で、実装しない

## 1. 何のための画面か（設計の軸）

使う人は、コードをほとんど書かないエンジニア。複数の Agent を同時に動かし、たまに Diff を読んで少し直す。画面でいちばん多い行動は次の順。

1. 一覧で「自分の手が要るタスク」（要対応・入力待ち）を見つけて開く
2. Agent に答える・追加の指示を送る
3. Diff と検証結果を見て、Merge するか Discard するか決める
4. 新しいタスクを作る。そのとき、種類に合う Agent・モデルを実績で選ぶ
5. ときどき Stats で、どの組み合わせが安くて品質が良いかを確かめる

ここから決めたこと:

- **左の欄はタスクのためにある**。主ボタンは New task。下に「要対応」「作業中」の生きているタスク（最大で同時実行の上限＝既定 4 件）を常に出し、どの画面からでも 1 クリックで移れる
- **Workspace は表に出さない**。タスクを作ると自動で作られるので、左の欄から外して専用の画面（Workspaces）に置く。タスク画面では情報欄に1行で出す
- **数字は比べられる形で出す**。費用・合格率・時間は等幅の数字で右に揃え、推奨は理由（決め方）と一緒に出す
- **状態は形＋色＋文字**の3つで表す。色だけで区別しない

## 2. 情報設計

### 2.1 画面とアドレス

| 画面 | アドレス | 左の欄の現在地 | 備考 |
|---|---|---|---|
| Tasks（ホーム） | `/` | Tasks | 状態ごとのグループで全タスク |
| New task | `/tasks/new` | なし | ページとして開く（モーダルにしない。指示文が長くなるため） |
| タスク画面 | `/tasks/:id` | 左の欄のそのタスクの行 | |
| Stats | `/stats` | Stats | |
| Workspaces | `/workspaces`（新設） | Workspaces | 今の左の欄の Workspace 一覧と、作業場の画面への入口 |
| Workspace の画面 | `/workspaces/:id`（今の作業場の画面） | Workspaces | ファイルの木・エディタ。中身は今の `WorkspaceView` |
| Settings | `/settings`（新設） | Settings | 今の設定ダイアログの中身＋タスクの設定 |

「ダッシュボード」という呼び名はやめる（ホームは Tasks）。

### 2.2 左の欄（幅 240px、全画面で同じ）

上から順に:

| 部分 | 高さ・寸法 | 中身 |
|---|---|---|
| タイトルの帯 | 48px。左 80px は macOS の信号ボタン（`titleBarStyle: 'hiddenInset'`）のため空ける。帯全体を窓のドラッグ範囲に（`-webkit-app-region: drag`、ボタンは `no-drag`） | リポジトリの切り替え（四角の頭文字 18px＋リポジトリ名 13px/600＋chevron-down）、右端に検索のアイコンボタン（⌘K を開く） |
| New task | 高さ 32px、幅いっぱい、primary、下に 12px | plus アイコン＋「New task」＋右端にキー `C` |
| ナビ | 1行 30px、角丸 6px、左右の内側 8px | list-todo「Tasks」（右に全件数）、chart-column「Stats」、folder-git-2「Workspaces」（右に件数）。現在地は背景 `--bg-active`＋文字 `--text-primary` |
| 要対応 | 見出し 28px（12px/500 `--text-tertiary`、右に件数の丸＝橙）、行 30px | 状態が要対応・入力待ちのタスク。状態のアイコン＋題名（1行で省略、title 属性に全文）。要対応→入力待ちの順 |
| 作業中 | 同上（件数の丸は灰） | 状態が作業中のタスク |
| 下の欄 | 上に 1px の線、内側 12px | 1行目「Agent 4 / 6 実行中」（左）と「今日 $2.30」（右・`--text-tertiary`）。2行目に上限の数だけ区切った細い棒（高さ 4px、動いている数だけ `--status-working`）。3行目 settings「Settings」と右端にキー `?` |

- 停止・完了は左の欄に出さない（ホームで見る）。要対応・作業中が 0 件なら、その見出しごと消す
- 「Agent n / 上限」の上限は `GET /api/task-options` の `maxConcurrentTasks`。n は状態が作業中・入力待ち・要対応のタスク数
- 「今日 $x」は今日作ったタスクの費用の合計。費用が取れない（`metrics.cost` が無い）タスクは足さず、1件も無ければこの表示ごと出さない
- 左の欄は畳まない（窓の最小幅 1200px で収まることを 1280×800 の見本で確かめた）

### 2.3 本文の上の帯（各画面）

高さ 48px、左右の内側 24px、下に 1px の線（`--border-subtle`）。左に画面名（14px/600）かパンくず（`Tasks › 題名`）、右に操作のボタン（28px）。一つの帯に primary は1つだけ。

### 2.4 ⌘K（コマンド）

画面の上から 96px、幅 560px、中央。入力 48px、候補 36px。候補は「操作」（New task・Stats を開く・Workspaces を開く・Settings）と「タスク」（題名で検索、状態のアイコン付き）の2群。選んでいる行は `--bg-active`。Esc で閉じる。今の作業場の画面の ⌘P（ファイル）はそのまま残す。

## 3. 寸法

| 項目 | 値 |
|---|---|
| 想定する窓 | 1280〜1920px（最小 1200×720）。見本は 1440×900、1280×800 でも崩れないことを確かめた |
| 枠の高さ | 全体の grid は `grid-template-rows: minmax(0, 1fr); height: 100vh`、左の欄・本文は `min-height: 0`。中身で窓より伸びない（伸びるとタスク画面の指示の欄が窓の外に出る） |
| 左の欄 | 240px |
| 本文の上の帯 | 48px |
| 一覧の行 | 36px（グループ見出しも 36px、列見出しは 32px） |
| 表の行 | 40px（見出し 32px） |
| ボタン | 28px（標準）／32px（md: New task・空の状態・フォームの主ボタン） |
| 入力・選択 | 32px（New task の題名だけ 40px・16px の文字） |
| 角丸 | 4px（札・キー）／6px（ボタン・入力・行）／8px（枠・トースト）／12px（ダイアログ・⌘K） |
| 影 | 重なる部品（トースト・ダイアログ・⌘K・メニュー）だけ `0 8px 24px rgb(0 0 0 / .45)`。ほかは影なし、線で区切る |
| アイコン | 16px（ボタン・ナビ）、14px（行・札・状態）。線の太さは lucide 既定の 2 |

## 4. 色（:root の変数）

暗い配色だけを作る（明るい配色は作らない）。`color-scheme: dark`。

```css
:root {
  color-scheme: dark;
  /* 面: 窓の地 < 本文 < 浮いた部品 の順に明るく */
  --bg-app: #0e0f11;       /* 左の欄・Terminal の帯 */
  --bg-canvas: #131417;    /* 本文 */
  --bg-elevated: #1a1b1f;  /* 入力・ボタン・トースト・ダイアログ */
  --bg-hover: #1c1e22;     /* 行・ナビに乗ったとき */
  --bg-active: #23252a;    /* 選んでいる行・現在地 */
  --bg-inset: #0b0c0e;     /* Terminal・コードの出力 */
  /* 境界線 */
  --border-subtle: #1f2125;  /* 行の区切り・帯の下 */
  --border: #2a2c31;         /* 部品の枠 */
  --border-strong: #3b3e45;  /* 乗ったときの枠 */
  /* 文字 */
  --text-primary: #e8e9ec;
  --text-secondary: #a8abb3;
  --text-tertiary: #8d919a;
  --text-disabled: #5a5e66;
  /* 強調（操作）と危険 */
  --accent: #2f6be8;
  --accent-hover: #3b76ee;
  --accent-subtle: rgb(47 107 232 / .16);
  --accent-text: #8ab0ff;   /* リンク・推奨の札の文字 */
  --on-accent: #ffffff;
  --danger: #cf3a3f;
  --danger-hover: #db4549;
  --danger-subtle: rgb(229 72 77 / .14);
  --danger-text: #ff8589;
  --focus-ring: #8ab0ff;
  /* 状態（タスクの5状態＋中立） */
  --status-working: #4ea1ff;
  --status-waiting: #e5b54a;
  --status-attention: #f2884b;
  --status-stopped: #ec5a60;
  --status-done: #3fb27f;
  --status-neutral: #8d919a;
  /* Diff（暗い配色用。今の #e6ffed / #ffeef0 は置き換える） */
  --diff-add: #4cc38a;
  --diff-add-bg: rgb(63 178 127 / .13);
  --diff-del: #f0717a;
  --diff-del-bg: rgb(229 72 77 / .13);
  --overlay: rgb(0 0 0 / .6);
  --shadow-popover: 0 8px 24px rgb(0 0 0 / .45);
}
```

コントラスト（実測）: 本文の上で `--text-primary` 15.2、`--text-secondary` 8.0、`--text-tertiary` 5.8（`--bg-active` の上でも 4.9）、白／`--accent` 4.8、白／`--danger` 4.9、状態の5色はすべて 5.4 以上。`--text-disabled`（2.8）は無効の部品だけに使う。

色の決まり:

- 強調の色（青）は「押せるもの」と「選んでいるもの」だけ。状態の「作業中」も青系だが、別の変数（`--status-working`）を使う
- 状態の色は状態の印と、その状態の理由の文字だけに使う。別の意味（実績不足など）に流用しない。実績不足は黄の札（`badge warn`）
- Diff の追加・削除の数字は `--diff-add` / `--diff-del`。0 は `--text-tertiary`

### 今の変数からの置き換え

| 今 | 新 |
|---|---|
| `--bg` | `--bg-canvas` |
| `--bg-panel` | `--bg-app` |
| `--bg-raised` | `--bg-elevated` |
| `--bg-select` | `--bg-active`（乗ったときは `--bg-hover`） |
| `--line` | `--border`（行の区切りは `--border-subtle`） |
| `--text` / `--text-sub` / `--text-muted` | `--text-primary` / `--text-secondary` / `--text-tertiary` |
| `--primary` | `--accent` |
| `--focus` | `--focus-ring` |
| `--state-running` / `--state-idle` / `--state-exited` / `--state-failed` / `--state-success` | 作業場の画面の Agent 状態は `--status-working` / `--status-waiting` / `--status-neutral` / `--status-stopped` / `--status-done` に対応させる |
| `--font-xs`〜`--font-xl` | `--text-sm`〜`--text-xl`（下の表） |
| `--weight-normal` / `--weight-strong` | `--weight-regular` / `--weight-semibold`（`--weight-medium` 500 を足す） |

## 5. 文字

- 書体: `--font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif;`、`--font-mono: "SF Mono", ui-monospace, Menlo, Consolas, monospace;`。外部の配信（Google Fonts 等）からは読まない
- 数字の並ぶ所（一覧の経過・費用・Diff の数、表）は `font-variant-numeric: tabular-nums`
- `-webkit-font-smoothing: antialiased`

| 変数 | px / 行の高さ | 太さ | 使う所 |
|---|---|---|---|
| `--text-xs` | 11 / 16 | 500 | キーのヒント、件数の丸 |
| `--text-sm` | 12 / 16 | 400・500 | 一覧の副の列、札、表の見出し、補足、ラベル |
| `--text-base` | 13 / 20 | 400・500 | 本文の既定。一覧の題名（500）、ボタン（500）、ナビ（500）、入力 |
| `--text-md` | 14 / 22 | 400・600 | 画面名（600）、指示文の入力、ダイアログの本文、空の状態の本文 |
| `--text-lg` | 16 / 24 | 600 | ダイアログの見出し、空の状態の見出し、New task の題名の入力（500） |
| `--text-xl` | 20 / 28 | 600 | 予備（今の画面では使わない） |
| `--text-2xl` | 24 / 32 | 600 | Stats の上の数字だけ |
| コード | 12 / 20（Diff）・12 / 18（Terminal） | 400 | `--font-mono` |

太さは 400 / 500 / 600 の3つ（`--weight-regular` / `--weight-medium` / `--weight-semibold`）。700 は使わない。見出しの上に小さなラベル（英字の小見出し等）は置かない。

## 6. 余白

`--space-1` 4 / `--space-2` 8 / `--space-3` 12 / `--space-4` 16 / `--space-5` 20 / `--space-6` 24 / `--space-8` 32 / `--space-12` 48（px）。これ以外の値は使わない（アイコンと文字の間の 6px だけ例外）。

| 場所 | 値 |
|---|---|
| 本文の左右（上の帯・一覧の行・グループ見出し） | 24px |
| 一覧の列の間 | 16px |
| フォームの欄の間 | 20px、ラベルと入力の間 6px |
| 区画の間（Stats の区画、New task の左右の列） | 24〜32px |
| 左の欄の内側 | 8px（下の欄は 12px） |
| 空の状態の外周 | 48px 32px |

## 7. 部品

React の部品名の案と、見本のクラス名。

### 7.1 ボタン `Button`（`.btn`）

| 種類 | 見た目 | 使う所 |
|---|---|---|
| primary | 地 `--accent`・文字白・枠同色。乗ると `--accent-hover` | 1つの帯・フォーム・ダイアログに1つだけ（New task、Create task、Merge、送信） |
| 通常 | 地 `--bg-elevated`・枠 `--border`。乗ると地 `--bg-active`・枠 `--border-strong` | 検証を実行、Terminal で答える、再試行 |
| ghost | 地・枠なし、文字 `--text-secondary`。乗ると地 `--bg-hover` | キャンセル、絞り込み、アイコンだけのボタン |
| danger | 地なし・枠 `--border`・文字 `--danger-text`。乗ると地 `--danger-subtle`・枠 `--danger` | Discard（帯の中） |
| danger-solid | 地 `--danger`・文字白 | 確認ダイアログの「Discard する」だけ |

- 高さ 28px（md 32px）、左右 12px（md 16px）、角丸 6px、13px/500、アイコン 14〜16px と文字の間 6px、`white-space: nowrap`
- アイコンだけのボタンは 28×28px、`aria-label` 必須、title にキー
- 無効: 透明度 .45・`cursor: not-allowed`。無効の理由は近くに書く（下の 7.3）
- キーのヒントはボタンの右端に `Kbd` を入れる（primary の中では地 `rgb(255 255 255 / .16)`）

### 7.2 キーのヒント `Kbd`（`.kbd`）

高さ 18px、最小幅 18px、左右 4px、角丸 4px、枠 `--border`、地 `--bg-canvas`、11px/500 `--text-tertiary`。複数キーは 2px 間で並べる（`⌘` `K`）。Mac の記号（⌘ ⌥ ⇧ ↵）を使う。

### 7.3 入力 `TextField` / `TextArea` / `Select`（`.input` `.textarea` `.select`）

- 高さ 32px、左右 12px、地 `--bg-elevated`、枠 `--border`、角丸 6px、13px。textarea は 14px/22px・上下 8px
- フォーカス: 枠 `--accent`＋`box-shadow: 0 0 0 3px var(--accent-subtle)`。`outline` は消してよい（この輪で代える）
- placeholder は `--text-tertiary`
- エラー: 枠 `--danger`、下に 12px `--danger-text` の1行（circle-alert 14px＋文）
- ラベルは上に 12px/500 `--text-secondary`、間 6px。補足は下に 12px `--text-tertiary`
- **Select は素の `<select>` を使わない**。Base branch・検証コマンドのように候補が多いものは、ボタン（`.select`: 左にアイコン、値、右に chevron-down 14px）＋候補の一覧（⌘K と同じ見た目の浮いた箱、絞り込みの入力つき、↑↓ と Enter で選ぶ）。どうしても素の `<select>` を残すなら `appearance: none`＋自前の chevron（右から 12px）＋ `padding-right: 36px` にして、高さ・色を上と同じにする

### 7.4 単一選択のチップ `ChipGroup`（`.chip`）

選択肢が 8 個以下のとき（種類、Stats の絞り込み、Diff / File の切り替え、ホームの すべて/進行中/完了）。高さ 26px、左右 10px、角丸 6px、12px/500。選んでいるもの: 地 `--accent-subtle`・枠 `--accent`・文字 `--text-primary`。件数は同じチップの中に `--text-tertiary` で。`role="radiogroup"`、←→ で移動。

### 7.5 ラジオの一覧 `ChoiceList`（New task の Agent・モデル）

表の形のラジオ。1行 44px、列は「ラジオ 16px｜組み合わせ（Agent 13px/500＋モデル 12px）｜件数｜合格率｜平均時間｜平均費用」（右揃え、等幅の数字）。選んでいる行: 地 `--accent-subtle`＋左に 2px の `--accent` の線。未選択のラジオの枠は `--text-tertiary`（3:1 を保つ）。未導入の Agent は透明度 .5・選べない・右に「未導入」。実績が `minCount` 未満は数字の代わりに黄の札「実績不足」、0 件は「実績なし」。`role="radiogroup"`、↑↓ で移動。

### 7.6 状態の印 `TaskStatus`

| 状態 | 文字 | 印（14px） | 色 |
|---|---|---|---|
| attention | 要対応 | lucide `CircleAlert` | `--status-attention` |
| waiting | 入力待ち | lucide `CirclePause` | `--status-waiting` |
| working | 作業中 | 自作: 円の線（半径 5.5・線 1.5）＋右半分の塗り（見本 `mockups/src/build.py` の `s-working`） | `--status-working` |
| stopped | 停止（今の「止まった」を変える） | lucide `CircleStop` | `--status-stopped` |
| done | 完了 | lucide `CircleCheck` | `--status-done` |

- 印と文字を並べるときは間 6px、文字は 12px/500 `--text-secondary`（色は印だけ）。一覧の行では印だけで、文字はグループ見出しに出す。印には `aria-label`（状態名）
- 点滅・回転・脈打つ動きは付けない（作業中も止まった印）
- 検証の結果: 合格 `CircleCheck`（`--status-done`）、失敗 `CircleX`（`--status-stopped`）、未実行「—」（`--text-tertiary`）、実行中は `CircleDashed`＋「実行中」（`--status-working`）

### 7.7 札・件数 `Badge` / `CountPill`

- 札: 高さ 20px、左右 6px、角丸 4px、枠 `--border`、12px `--text-secondary`（種類）。`accent`（推奨: 地 `--accent-subtle`・文字 `--accent-text`・枠なし）、`warn`（実績不足: 地 `rgb(229 181 74 / .14)`・文字 `--status-waiting`）
- 件数の丸: 高さ 18px、最小幅 18px、角丸 9px、11px/600。通常は地 `--bg-active`、要対応は地 `rgb(242 136 75 / .18)`・文字 `--status-attention`

### 7.8 一覧の行 `TaskRow`（ホーム）

- 枠の無い行を `--border-subtle` の線でつなぐ（箱を積まない）。高さ 36px、左右 24px
- 列（grid）: `20px minmax(0,1fr) 96px 184px 128px 72px 64px 64px`、間 16px。列見出し（32px・12px `--text-tertiary`）は 状態｜題名｜種類｜Agent · モデル｜Diff｜検証｜経過（右揃え）｜費用（右揃え）
- 題名 13px/500。要対応・停止の理由はその右に 12px、状態の色で。幅が足りないときは理由を先に縮める（理由 `flex: 0 1000 auto; min-width: 0`、題名 `flex: 0 1 auto; min-width: 0`、題名の欄に `overflow: hidden`。理由が種類の札に重ならないこと）
- 窓が 1366px 未満のときは「種類」の列を隠し、列を `20px minmax(0,1fr) 168px 120px 64px 56px 64px` にする（種類は絞り込みで選べる）
- 乗ったとき地 `--bg-hover`。キーで選んでいる行は地 `--bg-active`＋左に 2px の `--accent` の線（`box-shadow: inset 2px 0 0`）
- Diff の列: file-diff 14px＋ファイル数・`+追加`（緑）`−削除`（赤）。変更が無ければ「変更なし」
- 経過: 完了したものは `metrics.durationMs`、それ以外（進行中・停止）は「今−作成」。表記は「18分」「1時間 5分」「40秒」
- 費用: `metrics.cost` があれば「$0.62」。作業中で費用が取れなければ「—」
- 行全体が1つのリンク（`<a>`）。行の中にボタンを入れない

### 7.9 グループ見出し（ホーム）

高さ 36px、左右 24px、下に線、12px/600 `--text-secondary`。chevron（畳む）＋状態の印＋状態名＋件数（`--text-tertiary`）。一覧を縦に流したとき上に貼り付く（`position: sticky`）。完了のグループは件数が 10 を超えたら初めから畳む。

### 7.10 表 `DataTable`（Stats）

外枠 1px `--border`・角丸 8px。見出し 32px・12px/500 `--text-tertiary`・下に `--border`。行 40px・下に `--border-subtle`。数字は右揃え・等幅。同じ種類が続く行は種類の欄を空ける（最初の行だけ書く）。実績不足の行は文字を `--text-tertiary` にし、合格率の棒も灰色。

合格率の棒: 数字の右に幅 48px・高さ 4px・角丸 2px。地 `--border`、値の分だけ `--status-done`、基準（`minPassRate`）未満は `--status-waiting`。

### 7.11 空の状態 `EmptyState`

本文の左上から 48px 32px の位置に、左揃えで: 見出し（16px/600）→ 本文（14px/22px `--text-secondary`、最大幅 420px、何ができるかと次に何が起きるか）→ ボタン（primary md＋ghost md）。中央揃えにしない。アイコンの飾りは置かない。

| 画面 | 見出し | 本文 | ボタン |
|---|---|---|---|
| Tasks | まだタスクがありません | 題名と指示を書くと、Agent が専用の Workspace で作業を始めます。いくつでも同時に動かせます。 | New task `C`／Stats を見る |
| Tasks（絞り込みで0件） | 該当するタスクはありません | 絞り込みを外すと、すべてのタスクを表示します。 | 絞り込みを外す |
| Stats | まだ実績がありません | タスクを Merge または Discard すると、ここに時間・費用・検証の結果がたまります。同じ組み合わせで 3 件たまると、New task に推奨が出ます。 | New task |
| タスク画面の Diff | まだ変更はありません | Agent がファイルを変えると、ここに Diff が出ます。 | なし |
| Workspaces | Workspace はタスクと一緒に作られます | New task から始めると、Base branch から専用の Workspace を作ります。 | New task |

（「3 件」は `stats.minCount` の値を差し込む）

### 7.12 読み込み中 `Skeleton`

300ms 以上かかるときだけ出す（それより早ければ何も出さない）。一覧は行の形の灰色の帯（地 `--bg-active`、高さ 10px、角丸 4px）を3行。動かさない（光が流れる動きを付けない）。ボタンを押して待つ間は、そのボタンだけ無効にして文字を「Merge 中…」のように変える。

### 7.13 エラー `ErrorBanner`

区画の上に1行: 枠 `rgb(229 72 77 / .4)`・地 `--danger-subtle`・角丸 6px・上下 8px 左右 16px。triangle-alert 14px（`--status-stopped`）＋何が起きたか（日本語、1文）＋右に「再試行」（通常のボタン）。サーバーやコマンドの原文は下の「詳細を表示」で開く（等幅 12px、最大 160px で縦に流す）。同じエラーを2か所に出さない。

### 7.14 トースト `Toast`（今の `Toasts.tsx` を作り直す）

右下（右 16px・下 16px）、幅 360px、地 `--bg-elevated`、枠 `--border`、角丸 8px、影。アイコン 16px（成功 circle-check 緑／失敗 circle-x 赤）＋見出し 13px/500＋補足 12px `--text-secondary`＋閉じる（x、20px）。成功は 4 秒で消える。失敗は閉じるまで残る。同時に 3 つまで（古いものから消す）。`role="status"`（失敗は `role="alert"`）。

使う所: Merge しました（`task/… → main`）、Discard しました、検証が終わりました（合格／失敗）、指示を送りました（送れなかったときだけでもよい）、Create task に失敗。

### 7.15 確認ダイアログ `ConfirmDialog`（`window.confirm()` をやめる）

取り消せない操作だけ（Discard、Merge、Workspace の削除）。幅 440px、角丸 12px、地 `--bg-elevated`、背景の幕 `--overlay`。本文 20px の内側: 見出し 16px/600（「このタスクを Discard しますか」）→ 何が消える・どこに入るかを具体的に（Workspace 名・ファイル数・Base branch）14px/22px `--text-secondary`。下の帯（上に線、12px 20px）に右寄せで「キャンセル `Esc`」（ghost）＋実行（Discard は danger-solid「Discard する」、Merge は primary「Merge する」）。`role="alertdialog"`・`aria-modal`・開いたら実行ボタンでなくキャンセルにフォーカス・Tab を閉じ込める・閉じたら元のボタンへ戻す。

### 7.16 フォーカスとキーボード

- `:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }`（入力欄は 7.3 の輪で代える）
- 1文字のキー（C・J・K・G・?）は、入力欄・textarea・Terminal（xterm）・Monaco にフォーカスがあるときは効かせない。window の keydown で受ける

| キー | 動き | 画面 |
|---|---|---|
| `C` | New task | 全画面 |
| `⌘K` | コマンド | 全画面 |
| `J` / `K`、`↵` | 一覧の行を移動、開く | Tasks |
| `G` `T` / `G` `S` / `G` `W` | Tasks / Stats / Workspaces へ | 全画面 |
| `⌘J` | Terminal（Agent）にフォーカス | タスク画面 |
| `⌘↵` | 追加の指示を送る／Create task | タスク画面／New task |
| `Esc` | 閉じる・キャンセル・一覧へ戻る | 全画面 |
| `?` | キーの一覧（今の `ShortcutHelp` を作り直す） | 全画面 |

キーは画面にも出す: ボタンの中（New task `C`、Create task `⌘↵`、Terminal で答える `⌘J`）、ホームの下の帯（36px、12px `--text-tertiary`: `J K 移動 · ↵ 開く · C New task · ⌘K コマンド`）。

## 8. 画面ごとの配置

### 8.1 Tasks（ホーム）— 見本 `mockups/home.png`

- 上の帯: 「Tasks」（14px/600）＋チップ（すべて 9／進行中 5／完了 4）、右に ghost の絞り込み「Agent」「種類」（funnel 14px）。Stats のボタンは置かない（左の欄にある）
- 列見出し（32px）→ 状態ごとのグループ（要対応 → 入力待ち → 作業中 → 停止 → 完了。0 件のグループは出さない）→ 行（7.8）
- 下の帯にキーのヒント
- 並び順はグループの中で更新の新しい順（今の `compareTasks` のまま）
- 更新: 今の SSE（`shouldReloadTasks`）のまま。経過時間は 1 分ごとに描き直す
- 状態: 空（7.11）／読み込み中（行の形の帯3行）／エラー（列見出しの上に 7.13、一覧は前回の内容を残す）

### 8.2 New task — 見本 `mockups/new-task.png`

- 上の帯: パンくず `Tasks › New task`、右に「キャンセル `Esc`」（ghost）と「Create task `⌘↵`」（primary）
- 本文: 最大幅 1120px、外周 32px 24px、2列（`minmax(0,1fr) 488px`、間 32px）
- 左の列（上から、間 20px）:
  1. 題名（40px・16px/500）。開いたらここにフォーカス
  2. 指示（textarea 9行・14px/22px、補足「Agent にそのまま渡されます」）
  3. 種類（チップ。設定の `taskKinds`）
  4. Base branch｜検証コマンド（2列、7.3 の Select。Base branch の初期値はリポジトリの既定のブランチ（`origin/HEAD`、無ければ main）。今いるブランチは一覧の先頭に「今のブランチ」と添えて出す。検証コマンドは `verifyCommands`＋「なし」）
  5. 補足の1行（info 14px）: 「Workspace を作ると Setup command `npm ci` を実行します（workbench.config.json）」。Setup command が無ければ出さない
- 右の列:
  1. 枠（7.10 の外枠）の見出し「Agent · モデル」、右に「{種類}の実績 · 過去 30 日」
  2. ラジオの一覧（7.5）。並びは 推奨 → 件数の多い順 → 実績なし → 未導入。推奨があれば初めから選ぶ（今の `applyRecommendation`）。推奨の行に札「推奨」
  3. 枠の下の段（12px `--text-tertiary`）に決め方: 「推奨は、{minCount}件以上・完了率 {minCompletionRate}% 以上・検証合格率 {minPassRate}% 以上の組み合わせのうち、平均費用がいちばん低いものです。」＋リンク「Stats で見る」。推奨が無いときは理由（`RecommendResult.reason`）をここに出す
  4. 枠の外の下に1行（play 14px）: 「作成するとすぐに Agent が始まります（いま 4 / 6 実行中）」。上限に達しているときは「上限（6）に達しています。ほかのタスクが終わると始まります」に変え、`--status-waiting` の色で
  5. 一覧に無いモデルを使う設定（`allowCustomModel`）のときは、一覧の最後に「モデル名を入力」の行（入力欄つき）
- 種類を変えたら右の一覧をその種類の実績に入れ替える
- Create task が無効のときは、ボタンの左に理由を 12px で出す（「題名と指示を入れてください」「Claude Code が見つかりません」）
- 作成したらタスク画面へ移り、トーストは出さない（画面が変わること自体が知らせ）。失敗は 7.13 をフォームの上に
- 状態: 読み込み中（右の一覧だけ帯3行。左はすぐ書ける）／実績が取れない（右の枠の中に「実績を読み込めませんでした · 再試行」、Agent・モデルは素の一覧で選べるようにする）

### 8.3 タスク画面 — 見本 `mockups/task.png`

```
┌ 上の帯 48px: Tasks › 題名  [状態]                 [検証を実行] [Discard] [Merge] […] ┐
├ 理由の帯 44px（要対応・入力待ちのときだけ）                                          ┤
├ 情報欄 320px ─────────┬ Diff（残りの高さ）──────────────────────────────────────────┤
│ 指示（3行で省略）       │ 帯 40px: ファイル名 +18 −6           [Diff|File] [コピー] │
│ 詳細（定義の表）        │ Monaco の Diff                                          │
│ 検証（合否・出力の末尾） ├ Terminal（既定 360px、上の境目で高さを変えられる）─────────┤
│ Diff のファイル一覧     │ 帯 40px: [Agent ●] [Shell] [+]            [Agent を停止] │
│                        │ 出力                                                    │
│                        │ 追加の指示の欄（⌘↵ で送る）                                │
└────────────────────────┴─────────────────────────────────────────────────────────┘
```

- **上の帯**: パンくず（`Tasks` はリンク、題名は 13px/600 で省略）＋状態（印＋文字）。右に「検証を実行」（通常・list-checks）、「Discard」（danger・trash-2）、「Merge」（primary・git-merge）、「…」（ghost: Workspace の画面で開く・パスをコピー・指示を複製して New task）
  - Merge は Agent が作業中のときは無効にし、title に「Agent が作業中です」。Merge と Discard は 7.15 の確認を出す
  - 今の「完了にする」が Base branch への Merge を伴わない実装なら、ボタンの文字は「完了」にして git-merge のアイコンは使わない（用語の改修と合わせる）
- **理由の帯**（要対応・入力待ちだけ）: 地 `rgb(242 136 75 / .10)`（入力待ちは `rgb(229 181 74 / .10)`）、下に同系の線。状態の印＋理由（`attentionReason`。コマンドは等幅の枠）＋右に「Terminal で答える `⌘J`」。入力待ちで理由が無ければ「Agent が次の指示を待っています」
- **情報欄**（幅 320px、区画ごとに上下 16px 左右 20px、区画の間は線。区画を枠で囲まない）:
  1. 指示: 13px/20px で 3 行まで、「すべて表示」で開く
  2. 詳細（定義の表、項目名の列 84px・12px `--text-tertiary`、値 12px）: Agent（bot）、Base branch（git-branch・等幅）、Workspace（等幅・省略）、Setup（状態の印＋コマンド）、経過、トークン（入力 182k · 出力 21k）、費用。値が取れない項目は行ごと出さない
  3. 検証: 見出しの横に合否（印＋文字）と「3分前」、右に「再実行」（ghost・refresh-cw）。下にコマンド（等幅）と出力の末尾 3 行（地 `--bg-inset`・枠・等幅 12px/18px）。未実行なら「検証はまだ実行していません」＋「検証を実行」。検証コマンドが無ければ区画ごと出さない
  4. Diff: 見出しの横に「3 files · +42 −11」。ファイルの行 30px: 状態の文字（M 黄・A 緑・D 赤、等幅 11px/600）＋パス（ディレクトリは `--text-tertiary`、ファイル名は `--text-primary` 500。溢れたら頭の方を省略）＋追加・削除の数。選んでいる行は `--bg-active`
- **Diff**: 変更があれば最初のファイルを開いた状態で始める。帯にファイル名（等幅 13px）・増減・Diff / File の切り替え（チップ。File は Monaco で読み、少し直せる。直したら帯に「保存 `⌘S`」）・パスのコピー。Monaco は暗い配色（`vs-dark` を基に、追加・削除の地を 4 章の Diff の色に）、文字 12px・行 20px、`automaticLayout: true`
- **Terminal**: 地 `--bg-inset`、帯は `--bg-app`。タブ「Agent（コマンド名・状態の印）」「Shell」「＋」（今の端末を足す）、右に「Agent を停止」（ghost・square）。出力は 12px/18px
  - **追加の指示の欄**は出力の真下に固定（左右 16px・下 12px、地 `--bg-elevated`・枠・角丸 8px）。1行から最大 6 行まで伸びる。右に「`⌘↵` 送信」と送信ボタン（primary・アイコンだけ、空のときは無効）。タスクが終わっていれば欄を消し「このタスクは完了しています」
- 境目（情報欄と右、Diff と Terminal）はドラッグで動かせる（今の `pane-handle` の作法）。幅・高さはタスクをまたいで覚える
- 状態: 読み込み中（情報欄に帯、Diff・Terminal は空の枠）／タスクが無い（7.11 の形で「このタスクは見つかりません」＋「Tasks へ」）／Agent が動いていない（Terminal の中に「Agent は停止しています」＋終了コード、停止のときは「指示を変えて New task」の通常ボタン）／完了（上の帯の操作を消し、状態「完了」と Merge 先を出す）

### 8.4 Stats — 見本 `mockups/stats.png`（全体は `stats-full.png`）

- 上の帯: 「Stats」＋種類のチップ（すべて＋`taskKinds`）、右に期間の Select（過去 7 日 / 30 日 / 90 日 / すべて。既定 30 日）
- 本文: 外周 24px、最大幅 1200px、区画の間 24px
  1. **上の数字**（1つの枠を5つに区切る。カードを並べない）: タスク（件）・完了率・検証合格率・費用の合計・合格1件あたりの費用。項目名 12px `--text-tertiary`、値 24px/600 等幅
  2. **2列**（`minmax(0,1fr) 456px`）
     - 左「種類ごとの推奨」（見出しの補足「決め方は New task の推奨と同じ」）: 表（種類｜推奨の Agent · モデル｜件数｜合格率｜平均費用）。1280px の窓でも切れないよう、列はこの5つまで。推奨は作成画面と**同じ関数**（`server/statsRecommend.ts` の `recommend`）で出す。推奨なしの行は理由を1文で（「推奨なし · 件数不足（各組み合わせ 3 件未満）」）
     - 右「費用と合格率」: 散布図（SVG、438×232）。横＝1件あたりの平均費用（$0 から、最大値に合わせて切りのよい値まで）、縦＝検証合格率（最小値に合わせて 10% 刻み）。点は Agent · モデルごと（選んだ種類だけで集計。すべてのときは全種類）、半径 5、`minCount` 以上は塗り・未満は線だけ。点の名前はモデル名（同じモデル名が別の Agent にあるときだけ「Agent · モデル」）＋件数。基準の合格率に点線と「基準 80%」。検証を一度も実行していない組み合わせは描かず、図の下の注記に名前を出す。名前の位置は重ならないように左右上下から選ぶ（重なりを数えて避ける）
  3. **組み合わせごとの成績**: 表（種類｜Agent · モデル｜件数｜完了率｜検証合格率（棒つき）｜平均時間｜追加の指示｜平均費用｜合格1件あたり）。実績不足は札＋薄い行
- 計算の定義（表の見出しの title にも書く）:
  - 完了率＝完了（`outcome: 'done'`）の件数 ÷（完了＋Discard（`'abandoned'`））
  - 検証合格率＝合格 ÷ 検証を実行した件数（0 件なら「未実行」）
  - 合格1件あたりの費用＝その組み合わせの費用の合計 ÷ 合格の件数（合格 0 件なら「—」）
  - 費用の通貨が混ざる場合は費用の欄を「—」にし、上の数字の費用には「通貨が混在」と添える（今の `aggregateStats` と同じ扱い）
- 状態: 空（7.11）／件数が全部 `minCount` 未満（推奨の表は全行「件数不足」、図は線だけの点）／エラー（7.13 を上の数字の位置に）

### 8.5 Workspaces（見本なし。表の作法は Stats と同じ）

上の帯「Workspaces」、右に「＋ Workspace」（通常のボタン。主な道はタスクから作ることなので primary にしない）。表: ブランチ（等幅）｜タスク（題名へのリンク。無ければ「タスクなし」）｜変更（ファイル数）｜Base branch との差（`↑3 ↓0` に title「Base branch より 3 コミット先、0 コミット遅れ」）｜Setup（状態の印）｜右端に「…」（開く・削除）。行を押すと Workspace の画面（今の `WorkspaceView`）へ。削除は 7.15 の確認。

### 8.6 Settings（見本なし）

1画面、左に区分の一覧（一般・Agent・タスク・キー）、右に設定の欄（最大幅 640px、7.3 の部品）。タスクの区分に `maxConcurrentTasks`（数の入力）、`taskKinds`・`verifyCommands`（行の追加・削除）、`stats.minCount` などを、workbench.config.json の値として表示する（書き換えは今の承認の流れに従う）。

## 9. アイコンの対応（lucide-react）

| 所 | アイコン |
|---|---|
| New task・追加 | `Plus` |
| Tasks / Stats / Workspaces / Settings | `ListTodo` / `ChartColumn` / `FolderGit2` / `Settings` |
| 検索・⌘K | `Search` |
| Base branch | `GitBranch` |
| Merge / Discard | `GitMerge` / `Trash2` |
| 検証を実行 | `ListChecks` |
| 再実行 | `RefreshCw` |
| Agent | `Bot` |
| Terminal のタブ | `Terminal` |
| Agent を停止 | `Square` |
| 送信 | `CornerDownLeft` |
| Diff の列・Diff のファイル | `FileDiff` / `FileCode` |
| 絞り込み | `Funnel` |
| 期間 | `Clock` |
| パスのコピー | `Copy` |
| その他 | `Ellipsis` |
| 補足 | `Info` |
| エラー | `TriangleAlert` |
| 開閉 | `ChevronDown` / `ChevronRight` |
| 状態 | 7.6 の表 |

意味の無い飾りのアイコンは置かない（空の状態・見出しの横など）。

## 10. 文言の決まり

- 技術の用語は英語のまま（Workspace・Agent・Base branch・Diff・Terminal・Setup command・Merge・Discard・Stats・Tasks・New task）。説明の文は日本語
- 状態名は名詞にそろえる: 要対応・入力待ち・作業中・停止・完了
- ボタンは動詞で終える（検証を実行・Terminal で答える・Agent を停止）。確認の実行ボタンは「Discard する」「Merge する」
- 「種別」は使わない（Agent と書く）。「モデルの実績」は Stats
- エラーは「何ができなかったか」を1文で。原文は「詳細を表示」の中だけ

## 11. 使わないもの（数えて 0 件にする）

- 素の `<select>`（New task・Stats）、`window.confirm()` / `alert()`
- 絵文字、点滅・回転・脈打つ印、`animation` / `@keyframes`（読み込み中の帯も動かさない）、グラデーション
- 見出しの上の小さなラベル、カードの中のカード、カードを並べた数字（Stats の上の数字は1つの枠）
- 状態の色の流用（実績不足に赤を使う等）
- 飾りのアイコン、中央揃えの空の状態
- 同じ帯に primary が2つ

## 12. 実装の順番と確かめ方

| 順 | 中身 | 確かめ方 |
|---|---|---|
| 1 | :root の変数を 4〜6 章に置き換え、今の変数名を 4 章の表で移す。Diff の色を直す | `grep -c "e6ffed\|ffeef0" styles.css` が 0。全画面を 1440×900 で撮って崩れが無い |
| 2 | 部品（Button・Kbd・TextField・Select・ChipGroup・TaskStatus・Badge・Toast・ConfirmDialog・EmptyState・Skeleton・ErrorBanner） | `states.png` と並べて見比べる。`window.confirm` が src/web で 0 件 |
| 3 | 左の欄と上の帯（2.2・2.3）。Header を外す | 全画面で左の欄が同じ。「＋作業場」が左の欄に無い |
| 4 | Tasks（8.1） | 1440×900 で `home.png` と並べる。行の列が縦にそろう。J/K/↵/C が動く |
| 5 | New task（8.2） | `new-task.png` と並べる。素の `<select>` が 0。推奨が Stats の推奨と一致する |
| 6 | タスク画面（8.3） | `task.png` と並べる。要対応のタスクで理由の帯が出る。⌘↵ で送れる。Merge・Discard で確認が出る |
| 7 | Stats（8.4） | `stats.png` と並べる。上の数字の費用の合計＝各行の「件数×平均費用」の和 |
| 8 | Workspaces・Settings（8.5・8.6） | 作業場の画面に今までどおり行ける |

どの段でも: 1280×800 と 1440×900 で撮って文字の欠け・はみ出し・重なりが 0、`animation` / `gradient` / 絵文字が 0、1文字のキーが入力中に効かないこと、題名に `'` や `"` を含むタスクで一覧・⌘K が壊れないことを確かめる。
