# Lineup 画面レビュー 第4回（デザイン部・2026-12-16〜17）

- 対象: main の `bca7bc7`（第5版J の T1〜T8 と `91c2797`「長いリポジトリ名で検索ボタンが潰れる」の直しを統合した後）。ソースは変更していない
- 見た画面: 見本データの開発サーバ（ポート 4330）。1024×700 と 1440×900（deviceScaleFactor 1。細部は 2 倍で切り抜き）。Playwright＋Chromium。Mac アプリの見た目は、Electron の UA を与えて `.mac-app` を効かせ、窓のボタン（x=16・36・56、y=17、12px）を重ねて確かめた
- 正とするもの: 設計 v3（`docs/design/design-spec.md`）と見本 `docs/design/mockups/*.png`。開発側の対応表 `docs/design/review-r3-fixes.md` と1件ずつ突き合わせた
- 比べた相手: Linear・Raycast・Cursor・Vercel ダッシュボード・GitHub（2026-12 時点）
- 画像: `docs/design/r4/`（102 枚）。素の画面は `{画面}-{幅}.png`、操作は `i-*`、拡大は `z-*`、最新のサーバのコードで撮ったものは `latest-*`

### 先に伝えること（レビューの前提）

1. **4330 のサーバは 12/16 01:04 に起動したままで、その後のサーバ側の変更（T1〜T8 の API・見本データ・Stats の集計）が入っていなかった**。画面（Vite）は最新、サーバは古い、という組み合わせで撮っていた。そこで同じ見本データの設定で別ポートに最新のサーバを一時的に立てて全画面を撮り直し、食い違いを確かめた。違ったのは **Stats の表「合格1件あたり」が全行「—」（古いサーバ）→ 値が入る（最新）** の1点だけ。ほかの指摘は最新のサーバでも同じに出る（`latest-*.png`）
2. **作業の途中で 4330 のサーバが止まった**。別ポートのサーバを止めた直後に 4330 も応答しなくなったため、私の停止の操作が巻き込んだ可能性がある。同じ設定（トークンなしの開発・見本データ）ですぐに起動し直し、ホームと Stats が出ることを確かめた。見本データは一時フォルダに作り直されたため、Workspace の ID は変わっている。**今の 4330 は最新のサーバのコード**で動いている
3. 今後のレビューでは、サーバ側の変更を統合したら見本のサーバを起動し直してから撮る（古いサーバだと「直したのに直っていない」に見える）

## 総評: 68 点 / 100（前回 62 点から +6）

| 観点 | 配点 | 第1回 | 第2回 | 第3回 | 今回 | 理由（要点） |
|---|---|---|---|---|---|---|
| 視覚の一貫性 | 15 | 7 | 9 | 9 | 10 | Settings の部品（stepper・トグル・Agents の行）、「…」のメニュー、選択の箱の角が v3 の形にそろった。Diff の帯が1段になり `FileChangeBadge` と増減が入った。一方、**Workspace の画面は今回も第1回の見た目のまま**（全幅の「新規ファイル」・素のラジオ「早送り／マージコミットを作る」が右端で切れる・minimap・明るい灰の欄）。CSS に旧い配色の変数（`--bg-raised` `#2b2d30`・`--primary` `#3574f0`・`--line`）と全体の `button { background: #2b2d30 }` が残り、2つの見た目が同居している |
| 情報の優先順位 | 15 | 9 | 10 | 10 | 11 | 確認ダイアログが 7.15 の文になった（検証が未実行であること・ファイル数・元に戻せるか）。停止で Terminal に終了コードが出る。一方、停止は帯と Terminal に同じ4行を2回出す。一覧の理由は長文のまま |
| 操作の分かりやすさと手数 | 15 | 6 | 9 | 10 | 11 | 入力欄の Esc → 一覧の行に移り J が入らない（N22 直った）。「…」が ↓・Esc・外のクリックで動く。選択の箱は外を押すと閉じる。一方、**ホームで C・New task・`?compose=1` を押すと上の入力欄でなく浮く入力欄が開き、上の入力欄は隠れて 135px の空きが残る**。`?`・F2 は効かない |
| 状態の見え方 | 15 | 6 | 8 | 10 | 10 | Stats の 1024px と 0 件の種類が直った。一方、**競合の Diff は今も競合の印を「追加」の行で出し、帯には「左 main 側 · 右 タスク側」と書きながら1列（CEO の指摘どおり）**。タスク画面を開いた直後の約 0.6〜1.1 秒、Diff の欄が「変更ファイルなし / 変更ファイルを選ぶと Diff を表示します」と**偽の空の状態**を出す。Discard 済みの一覧が押せる見た目 |
| フィードバック | 10 | 5 | 6 | 6 | 7 | 確認の見出し・本文・ボタンが表のとおり。閉じた後のフォーカスは今も `<body>`（確認ダイアログ・浮く入力欄・⌘K） |
| キーボード・フォーカス・a11y | 15 | 7 | 8 | 8 | 9 | メニューが `role="menu"` で ↓・Esc が効き、閉じると「…」へ戻る。切り替えは今も `aria-pressed`（`role="switch"` には `aria-checked`）。**帯は「Terminal で答える ⌘J」、Settings › キーは「Terminal にフォーカス ⌘`」で食い違う**。⌘K の行に状態の印・見出しが無い |
| 文言・仕上げ・幅 | 15 | 10 | 10 | 9 | 10 | 1024px の Stats の上の帯は 48px に収まった。J K は別の箱。一方、**Mac アプリでリポジトリ名が9文字の「demo-repo」でも「dem…」に切れる**（`91c2797` の直しの副作用）。浮く入力欄で「⌘↵ 開始」と「Esc」が2回ずつ出る。Settings › タスクにバッククォートがそのまま |

比べた相手との距離: Linear・Raycast を 95、Vercel 92、GitHub 88、Cursor 85 とすると、**Tasks の一覧・⌘K・メニュー・Settings の静止画は 80 点前後**まで来た。特に Settings › 一般・Agents の部品は Linear の設定画面と並べても粗さが目立たない。点が伸び切らないのは、(1) 製品の中心である「Diff を読む」所（競合の表示・構文の色・左右の並び・読み込み中）が、Cursor・GitHub の差分と並べると読む道具に見えないこと、(2) 2つ目の画面（Workspace）が別の製品のまま、(3) 対応表が「直した」とする項目のうち少なくとも8件が画面では直っていないこと。

## CEO が最近直させた所（崩れていないか）

| 項目 | 判定 | 確かめたこと（画像） |
|---|---|---|
| ⌘K の幕と角 | 保たれている | 幕 `--overlay-soft`（黒 32%）。入力に四角い輪が出ない、角の外にはみ出すものなし（`z-cmdk-corner-1440`）。角丸は 8px（設計 2.4 は 12px。対応表で「直さない」とした所） |
| 一覧の字下げ | 保たれている | 列見出し「題名」・行の題名ともに x=322、群の見出しの文字 x=308（`z-home-indent-1440`）。ただし「もっと見る（あと 45 件）」だけ x=300 で題名の列とずれる（N65） |
| 選択の箱の行の角 | 保たれている | 箱 角丸 8px・内側 4px、行 角丸 4px で同心（`i-home-agentmenu-1440`）。行の地は選んだ行だけ `--bg-active` |
| Mac の窓のボタンと左の欄 | **崩れた** | 窓のボタンと「D」の印は重ならない。**しかしリポジトリ名が 47px しか取れず「demo-repo」（必要 75px）が「dem…」になる**（`z-mac-titlebar-1440`。N49） |
| トグルの形 | 保たれている | 32×18、つまみ 14px 白、オンで `--accent`（`z-settings-controls-1440`） |
| 数値の stepper | 保たれている | 116×32、−＋ 32×32、値の欄 52px（同上）。値の欄の Tab のフォーカスは外枠の輪で出る |
| Settings › Agents の行と詳細・レスポンシブ | 保たれている | 1440 は 5 列、1024 は「Agent｜状態｜実績」に減り、詳細は縦に積む（`settings-agents-1024`）。並び順と既定で開く行は N57 |
| 左下の Settings の大きさ | 保たれている | 92×28、13px、角丸 6px。右の「Lineup」の文字と `?` の箱は押せない飾り（N50） |
| 左上の検索ボタン | 保たれている | 28×28、虫眼鏡 16px が欠けない。押すと ⌘K が開く。Mac アプリでは上のとおり名前が切れる |

## 開発側の対応表（`review-r3-fixes.md`）と画面が食い違う所

| 対応表の記述 | 画面で確かめたこと | 画像 |
|---|---|---|
| 9: Workspace の画面を作り直した（T4・T7） | 上の帯は「← 題名 worktrees/demo-02」で `page-head` なし。全幅の「新規ファイル」、素のラジオ2つ（`GitPanel.tsx` に `input type="radio"` が残る）が右端で切れる、minimap が出る、Terminal のタブは青い下線、木と変更の欄は明るい灰。第1回とほぼ同じ | `workspace-task-1440`・`latest-workspace-task-1440` |
| N23: Workspace とタスク画面が同じ差分を読む | 同じ `src/settings.ts` が、タスク画面の File では `const next = normalize(s); …` と追記の行、Workspace では `// src/settings.ts` `// 設定画面の保存ボタンが反応しない` `export {};` の4行。変更の欄は「新規 src/settings.ts」、タスク画面の札は「変更」 | `i-task-attention-file-1440`・`i-workspace-open-file-1440` |
| N2: 木が src まで開き選ばれる | `?file=src/settings.ts` で開くとタブは開き、木は `src` が開くが、`settings.ts` の行が選ばれない（`aria-selected` の行 0） | `i-workspace-open-file-1440` |
| N29: 競合の両側（Base 側・タスク側）を出す | 帯に「競合 · 左 main 側 · 右 タスク側」の文字が付いただけ。Diff は1列（`diffOptions.ts` の `renderSideBySide: false` が固定）で、`<<<<<<< HEAD` `=======` `>>>>>>> demo-01` を緑の追加の行で出す。帯は「+6 −0」なのに削除の行が1行見える。最新のサーバでも同じ | `task-conflict-1440`・`z-conflict-diffhead-1440`・`latest-task-conflict-1440` |
| N38: 停止は Terminal に終了コードと最後の出力 | Terminal に出るようになったが、**上の帯（高さ 128px）にも同じ4行が残り**、2か所に同じ内容。9.3.2 の「指示を複製して書き直す」ボタンが無い | `task-stopped-1440` |
| N33・10: 設定ファイルの承認の内容 | 承認済みのとき本文は「workbench.config.json / 承認済みです…」の1行だけ。ファイルのパス・承認済みの内容・承認の記録が無い | `settings-config-1440` |
| 24・N30: キーを1つの定義にし `?` を動かす | `?` が効くのは Workspace の画面だけ（`ShortcutHelp` がそこにしか無い）。Tasks・タスク画面・Stats・Settings では `?` も左下の `?` も何も起きない。`keyDefs.ts` の terminal は「⌘`」、`appKeys.ts` の判定は `j`、帯は「⌘J」 | `i-key-question-type-1440`・`settings-keys-1440`・`task-attention-1440` |
| 12・17: 選択の箱（探す欄・キー・行の形） | 外を押すと閉じる・角は直った。探す欄・群の見出し（「{種類}の実績」）は無く、行は今も `<button>`、開いてもフォーカスは元の `.opt` | `i-home-agentmenu-1440` |
| 1・N26: 浮く入力欄は下の列が1行で開始は右下 | 1440 で1行になった。代わりに **「⌘↵ 開始」が下の列と下の帯に2回、「Esc」が見出しの帯と下の帯に2回**。窓 1366 未満でも 680px（設計 640px）。種類の選択が縮んで chevron が右の点線から 3px | `compose-1440`・`z-compose-bar-1440`・`compose-1024` |

## 第3回の指摘の判定（77件）

判定: **直った 27件**／**一部 22件**／**残った 21件**／**確かめられず 7件**（初回・承認待ちの環境を今回は作らなかった）。

### 第1回の34件

| # | 指摘 | 判定 | 今の状態・残っていること |
|---|---|---|---|
| 1 | C で入力が浮かない | 一部 | 680px・リポジトリ名・下の帯あり。キーの二重表示、ホームでも浮く（N47）、1366 未満の幅、閉じた後のフォーカス |
| 2 | 作業中でも Merge が押せる | 直った | `disabled`・title あり（`task-working-1440`） |
| 3 | 長いモデル名 | 残った | 見送りのまま |
| 4 | 読み込み中の跳ね | 一部 | 入力欄は動かない。タスク画面の Diff が偽の空の状態を出す（N46） |
| 5 | 「…」が何も起きない | 直った | 6項目、↓・Esc・外のクリック。細部は N64 |
| 6 | 複製がクリップボード | 直った | — |
| 7 | Settings の偽のリンク | 直った | — |
| 8 | 本文の余白・上の帯 | 一部 | Workspace の画面だけ `page-head` が無い |
| 9 | Workspace 画面が旧デザイン | 残った | 上の表 |
| 10 | 承認の帯・ダイアログ | 確かめられず | 承認待ちの環境を作らなかった |
| 11 | Diff が空で数字と食い違う | 一部 | 停止の右は今も「変更ファイルなし / 変更ファイルを選ぶと Diff を表示します」（7.11 は「変更はまだありません」）、数字は「0 ファイル +0 −0」。Discard 済みの一覧が押せる（N54） |
| 12 | Esc・選択の箱のキー | 一部 | Esc は直った。探す欄・初めのフォーカス |
| 13 | 見本データが状態と矛盾 | 残った | 検証の出力が「demo」の4文字、競合の印をコミットした形 |
| 14 | 1024／1920 | 一部 | 1024 のタスク画面の上の帯のボタンが文字つき（3.1 は印だけ）。`[` で開くと本文を押す（N58） |
| 15 | ⌘K | 一部 | 開始の行あり。状態の印・見出し・並び（N55） |
| 16 | フォーカスの輪 | 直った | — |
| 17 | 選択の箱の行の形 | 一部 | 見た目は直った（積んだボタンに見えない）。要素は `<button>` のまま |
| 18 | 一覧の理由が長文 | 残った | 「確認画面が出ています。…」、1024 で開いた左の欄では「確…」の1文字 |
| 19 | Stats | 一部 | 1024・0 件の種類・アドレスは直った。「$0.925」、期間の表記（N60） |
| 20 | 空・初回 | 一部 | 絞り込みで0件のときも列見出しを出す（N63）。初回は確かめず |
| 21 | 無効の primary | 直った | — |
| 22 | 文言の揺れ | 残った | 「`Workspace` を開く」の前半だけ等幅、「マージコミットを作る」、「2 files」と「2 ファイル」（N42） |
| 23 | 確認の見出し | 直った | 「検証を実行せずに Merge しますか」「このタスクを Discard しますか」「変更なしで完了にしますか」 |
| 24 | 効かないキーの案内 | 一部 | 下の帯は正しい。`?`（N50）・⌘`（N51） |
| 25 | 裏の失敗のトースト | 直った | — |
| 26 | 種類の札が全行で枠付き | 残った | — |
| 27 | 最後の1〜2文字だけ次の行 | 残った | 範囲外のまま |
| 28 | 初回のコードの札 | 確かめられず | 初回の環境を作らなかった |
| 29〜34 | 初回の Agent 数・丸・⌘K の箱・経過・行の地・ホスト名 | 直った（6件） | 見本の Terminal は `$` だけ |

### 第2回の N1〜N21

| # | 判定 | 今の状態・残っていること |
|---|---|---|
| N1 ⌘K が New task | 直った | — |
| N2 Workspace で開く | 一部 | 木で選ばれない、中身が違う（N23） |
| N3 承認の帯の形 | 確かめられず | — |
| N4 浮く入力欄の幕・初期値 | 一部 | 指摘 1 と同じ |
| N5 Diff が素の文字 | 一部 | Monaco・帯1段。Diff に構文の色なし・常に1列（N44・N52） |
| N6 Terminal の欄 | 残った | 出力が下に寄り上に約 190px の空き。Shell・＋・「Agent を停止」なし |
| N7 確認が検証の状態を言う | 直った | — |
| N8 Settings の中身 | 一部 | 部品は直った。上限 1〜16、Base branch の行なし、説明が実装の説明（N59） |
| N9 文字の階層 | 直った | — |
| N10 Workspaces の表 | 残った | 行 36.5〜38.5px、競合が停止の後、primary「New workspace」、注記・下の帯なし |
| N11 数字の区画 | 残った | N41 |
| N12 期間と種類のチップ | 一部 | 期間は選択の箱になった。表記（N60） |
| N13 初回の浮く入力欄 | 確かめられず | — |
| N14 Agents の補足の位置 | 直った | 詳細の中の列にそろう |
| N15 左の欄の下 | 残った | 「Lineup ?」の飾り（N50） |
| N16 印だけの欄の文字 | 直った | — |
| N17 J K の箱 | 直った | — |
| N18 作業中の素の1行 | 残った | 「Agent の作業中は Merge できません。…」 |
| N19 選択の箱の並び | 残った | 「CLI の既定」×3・「実績なし」×6 |
| N20 Diff の一覧が `M` | 一部 | 帯は札になった。左の一覧は `M`・`U` のまま |
| N21 承認の初めのフォーカス | 直った | — |

### 第3回の N22〜N43

| # | 判定 | 今の状態・残っていること |
|---|---|---|
| N22 入力欄の Esc | 直った | Esc の後の J で指示が変わらず、選んだ行へ |
| N23 Workspace の中身が違う | 残った | 上の表 |
| N24 1024 の Stats の帯 | 直った | 48px に収まる（`stats-1024`） |
| N25 実績0の種類の図 | 直った | 0 件の種類はチップに出ない |
| N26 浮く入力欄の下の列 | 一部 | 1行になったが二重表示（N48） |
| N27 Diff の帯が2段 | 直った | 40px の1段 |
| N28 構文の色・ruler | 一部 | ruler は消えた。Diff は1色、テーマが設計と違う（N52） |
| N29 競合の印 | 残った | 上の表 |
| N30 キーの表 | 一部 | J K は直った。⌘`、2列でない（N51） |
| N31 「…」の Esc | 直った | — |
| N32 Agents のモデルの入力 | 一部 | 位置は直った。モデルが行と詳細で2回（N57） |
| N33 設定ファイルの本文 | 残った | 上の表 |
| N34 `--text-disabled` | 残った | 意図的とのこと。設計 4 章の表の値を書き換えること |
| N35 初回の PATH | 確かめられず | — |
| N36 Diff の欄の空白 | 残った（悪化） | 空白でなく偽の空の文を出す（N46） |
| N37 Stats のアドレス | 直った | `?kind=all`・`?range=7d` |
| N38 停止の帯 | 一部 | 上の表 |
| N39 ⌘K の細部 | 残った | N55 |
| N40 承認ダイアログが勝手に開く | 確かめられず | — |
| N41 経過の補足が主の値と同じ | 残った | 「1日 7時間 / 作業 1日 7時間」 |
| N42 単位の揺れ | 残った | 同じ画面で確認ダイアログ「2 files」、数字の区画「2 ファイル」 |
| N43 承認の帯 40px | 確かめられず | 状態の帯（要対応）は 46px |

## 新しい指摘

重さ: **S1** 使えない・誤解させる／**S2** プロの水準を明らかに下回る／**S3** 目に付く仕上げの粗さ／**S4** 細部。番号は前回から続けて N44〜。

### S1

**N44. Diff がいつも1列で、競合の帯の「左 main 側 · 右 タスク側」と合わない**
- 再現: `/tasks/demo-01`（競合）を 1440×900 で開く。Diff の帯に「競合 · 左 main 側 · 右 タスク側」。本文は1列で、左に削除の空行1行、右に緑の `<<<<<<< HEAD` 〜 `>>>>>>> demo-01`（`z-conflict-diffhead-1440`）。要対応・作業中・完了も 1440 で1列（`task-attention-1440`）
- 測った値: Diff のエディタの幅 880px（1440）、original の枠 36px、modified 844px。`src/web/components/diffOptions.ts` が `renderSideBySide: false` を固定
- 何が悪いか: 書いてあることと画面が違い、競合を解く判断（main 側に何があるか）ができない。設計 3.1 は「エディタの幅が 900px 以上なら左右」、1440 で情報欄 320px のとき 880px でぎりぎり届かないので、1440 の既定でも左右にならない
- 直し方:
  1. `renderSideBySide` を幅で決める（`ResizeObserver` で `width >= 880`。基準を 900 → 880 に下げるか、1440 の情報欄を 300px にして 900 を超えさせる）。`useInlineViewWhenSpaceIsLimited: false`。利用者が切り替えたら覚える（帯の右の `Diff | File` の左に「左右 / 上下」のアイコンボタン 24px、lucide `Columns2` / `Rows2`）
  2. 帯の「左 main 側 · 右 タスク側」は左右表示のときだけ出す
  3. 競合は印を追加の行として出さない（N29 のとおり、merge-base からの差＋競合する行に `.code-note`）。印を見せるなら Monaco の `merge.currentContentBackground`＝`--status-conflict` の 12%、`merge.incomingContentBackground`＝`--status-working` の 12%（設計 4.1）
- 優先度: 最優先

### S2

**N46. タスク画面を開いた直後、Diff の欄が「変更ファイルなし」と偽の空の状態を出す**
- 再現: `/tasks/demo-01` を開いて 250ms で撮る（`i-task-demo-01-250ms-1440`）。帯「変更ファイルなし」、本文「変更ファイルを選ぶと Diff を表示します」。同じ画面の数字は「2 ファイル +10 −0」。中身が出るまで要対応 623ms・競合 1135ms
- 何が悪いか: 一瞬でも「変更なし」と読むと、Agent が何もしなかったと誤解する。前回は空白だった所が、誤った文になった
- 直し方: 差分を読み終えるまで「空」を描かない。帯はファイル名の位置に骨組み（幅 160px・高さ 12px・角丸 `--radius-sm`・地 `--bg-hover`）、本文は行番号の列＋灰の帯 5 本（高さ 12px、行の間隔 18px、幅 40〜70% を交互）。`diff.loaded && files.length === 0` のときだけ 7.11 の「変更はまだありません」
- 優先度: 高

**N47. ホームで C・New task・`?compose=1` を押すと浮く入力欄が開き、上の入力欄は隠れて空きが残る**
- 再現: `/` で C（`i-home-c-1440`）、または左の欄の「New task」、または `/?compose=1`（`compose-1440`）。上の入力欄が消え、上の帯の下に 135px の何も無い帯、その上に浮く入力欄
- 何が悪いか: 同じ画面に入力の場所が2つあり、押すたびに見た目が変わる。設計 2.1・8.7・9.2 は「ホームなら上の入力欄にフォーカス」。`appKeys.ts` の `composeTarget()` が画面に関係なく `'float'` を返している（コメントは「ホームは入力欄へフォーカス」）
- 直し方: `composeTarget(page)` を `page === 'home' ? 'focus' : 'float'` に。`focus` は `.home-compose .composer-input` に `focus()` と `scrollIntoView({ block: 'nearest' })`。`/tasks/new`・`/?compose=1` も同じ
- 優先度: 高

**N49. Mac アプリでリポジトリ名が「dem…」に切れる（9文字でも）**
- 再現: Electron（`.mac-app`）で任意の画面。左上が「● ● ●　D　dem…　⌄　🔍」（`z-mac-titlebar-1440`）
- 測った値: `.titlebar` 240px＝左の余白 80px＋`.repo-switch` 111px（内側 8px×2・頭文字 18px・間 8px×2・名前 47px・chevron 12px）＋間 8px＋検索 28px＋右 12px。名前は 75px 必要で 47px しか無い
- 何が悪いか: 長い名前の直し（`91c2797`）で、ふつうの長さの名前まで切れるようになった。どのリポジトリを開いているかが左上で読めない
- 直し方: `.mac-app .repo-mark { display: none; }`（窓のボタンの隣に頭文字は不要。+26px）、`.mac-app .titlebar { padding-left: 76px; }`（ボタンの右端 68px＋8px。+4px）で名前の幅 77px。さらに `.repo-switch > svg` の chevron を `opacity: 0` にして `:hover`・`:focus-visible` で 1 にすれば +20px。`title` に全文
- 優先度: 高（CEO が直させた所の崩れ）

**N50. `?` が Workspace の画面でしか効かず、左下の `?` は押せない飾り**
- 再現: Tasks・タスク画面・Stats・Settings で `?` を押す、左下の `?` を押す → 何も起きない（`i-key-question-type-1440`・`i-side-question-click-1440`）。左下の `?` は `<span class="kbd">`、その左に「Lineup」の文字。Settings › キーには「ショートカット一覧 ?」と書いてある
- 直し方: `ShortcutHelp` を `WorkspaceView` から `<App>` の直下に移し、全画面で `?` を効かせる。左下は `<button class="btn ghost icon-only sm" aria-label="キーの一覧">`（24×24、lucide `CircleHelp` 14px、`--text-tertiary`）。「Lineup」の文字は消す（設計 2.2 に無い）
- 優先度: 高

**N51. Terminal へのキーが2つ（帯「⌘J」・Settings「⌘`」）**
- 再現: 要対応の帯「Terminal で答える ⌘J」、Settings › キー「Terminal にフォーカス ⌘`」。`keyDefs.ts` は `key: '\`'`、`appKeys.ts` は `k === 'j'`。見本の Terminal は xterm でないため ⌘J でもフォーカスが動かない
- 直し方: `KEY_DEFS.terminal = { key: 'j', mod: true, label: 'Terminal にフォーカス', keys: ['⌘J'] }`。`appKeys` は `KEY_DEFS.terminal.key` を読む（文字を直書きしない）。見本の Terminal（`DemoTerminal`）にも `tabIndex={0}` とフォーカスの受け口
- 優先度: 高

**N52. Monaco の配色が設計 4.1 と違い、状態の色をコードに使っている**
- 測った値（`src/web/themes.ts`）: keyword＝`--status-conflict`（競合の紫）、string＝`--status-done`（完了の緑）、number＝`--status-attention`（要対応の橙）、type＝`--status-working`、comment は斜体。行番号は `--text-tertiary`。`diffEditor.diagonalFill` 未指定で既定の `rgba(204 204 204 / .2)` の斜線（グラデーション3個）。括弧の色が既定の金・蘭、断片の `}` が「対応しない括弧」の赤（`i-task-menu-1440` の 6 行目）。Diff の model に言語が無く、Diff 表示は白1色。追加の塊で行の地 13%＋文字の地 25% が重なり、同じ塊の中で緑が2段（`task-done-1440` の 3〜7 行と 8〜26 行）
- 何が悪いか: 状態の色（競合・要対応）がコードの中に出て、画面の意味の色と混ざる。File と Diff で色が変わる
- 直し方: rules を 4.1 のとおり `--syntax-keyword`・`--syntax-string`・`--syntax-comment`（`fontStyle: ''`）・`--syntax-function`・`--syntax-number`・`--syntax-type` に。colors に `diffEditor.diagonalFill`＝`--border-subtle`、`editorBracketHighlight.foreground1〜6`＝`--text-secondary`、`editorBracketHighlight.unexpectedBracket.foreground`＝`--text-primary`（または `bracketPairColorization.enabled: false`）、`editorLineNumber.foreground`＝`--text-disabled`。Diff の original/modified の model に拡張子からの `language`。全行が変わった塊では文字の地を出さない（`diffEditor.insertedTextBackground`＝`--diff-add` の 18%、または `diffAlgorithm: 'advanced'` のまま `renderIndicators: true` で文字の地を `--diff-add-bg` と同じに）
- 優先度: 高

**N62. CSS に2つの配色が同居し、Workspace の画面が旧い見た目のまま**
- 測った値: `styles.css` の後半（約 900 行目〜）に旧い変数 `--bg-raised: #2b2d30`（13 か所で使用）・`--line: #393b40`（23）・`--primary: #3574f0`（9）・`--bg-select`（9）・`--text`（11）・`--font-sm`（11）と、全体の `button { background: #2b2d30; border: 1px solid var(--line); border-radius: 4px; }`。`.palette` の規則は 10 個
- 何が悪いか: 新しい部品を足すたびに旧い規則が上書きを起こす（第3回の指摘 17 の原因）。Workspace の画面の木・変更の欄の明るい灰、Terminal のタブの青い下線はこの規則から来る
- 直し方: 旧い変数を新しい変数に置き換えてから消す（`--bg-raised`→`--bg-elevated`、`--line`→`--border`、`--primary`→`--accent`、`--bg-select`→`--bg-active`、`--text`→`--text-primary`、`--font-sm`→`--text-base`）。全体の `button` の規則は `button { font: inherit; color: inherit; background: none; border: 0; padding: 0; }` だけにし、見た目は `.btn` に。`.palette` は1つに。検査に「`styles.css` に `--bg-raised` `--line` `--primary` が 0」を足す。Workspace の画面は 9.9 のとおり（木 `--bg-app`・行 26px、変更の欄の `.chg-row` 30px、Merge の方式は Settings › タスクへ移しラジオを消す、minimap `enabled: false`）
- 優先度: 高（指摘 9 と同時に）

### S3

**N48. 浮く入力欄で「⌘↵ 開始」「Esc」が2回ずつ出る・種類の選択が縮む・2つの入力欄で Base branch の書き方が違う**
- 再現: どの画面でも C（`compose-1440`・`z-compose-bar-1440`）
- 測った値: 下の列に「Agent 3 / 16 実行中 ⌘↵ 開始 ↑」、下の帯に「⌘↵ 開始 · ⌘⇧↵ 開始してタスクを開く · Esc 閉じる」、見出しの帯の右に「Esc」。種類の `.opt` は 116px → 縮んで chevron と右の点線の間 3px（左は 12px）。ホームの入力欄は「Base branch main」、浮く入力欄は「main」
- 直し方: 設計 9.2 の下の帯に合わせる: 左「開始するとすぐに Agent が動きます（いま 3 / 16 実行中）」、右「⌘⇧↵ 開始して開く」。下の列からは「Agent n / m 実行中」を外し、「⌘↵ 開始」は下の列の1回だけ。Esc は見出しの帯だけ。`.composer-bar .opt { flex: none; }`、値は `max-width: 200px; text-overflow: ellipsis`。ホームの入力欄も `main` だけにして title「Base branch」
- 優先度: 中

**N53. 停止・競合で Agent が動いていないのに、追加の指示の欄が押せる見た目／停止は帯と Terminal で同じ出力を2回**
- 再現: `/tasks/demo-05`（停止）・`/tasks/demo-01`（競合）。Terminal は「Agent は動いていません」／終了コードの出力、その下に「Agent に追加の指示を送る ⌘↵ 送信」（`task-stopped-1440`・`task-conflict-1440`）。停止は上の帯に出力4行（高さ 128px、印が縦中央 y=111 で見出しの y=66 とそろわない）
- 直し方: 停止は帯を消し（2.3・9.3.2）、Terminal の最後に「Agent は停止しました（終了コード 1）」＋通常ボタン「指示を複製して書き直す」（28px、lucide `Copy`）。停止・競合・完了の `.composer.reply` は出さず、競合は帯の「Agent に直させる」に集める。費用の「途中」は作業中だけ
- 優先度: 中

**N54. Discard 済みの Diff の一覧が押せる見た目**
- 再現: `/tasks/demo-10`。`src/export.ts` の行は `<button class="path">`、文字 `--text-primary`、`cursor: pointer`、乗ると地が付くが何も起きない（`i-task-discard-row-hover-1440`）
- 直し方: 9.3.1 のとおり `aria-disabled="true"`、文字と札 `--text-disabled`、`cursor: default`、乗ったときの地なし。title「Workspace を削除したため開けません」
- 優先度: 中

**N55. ⌘K のタスクの並びが状態の順でなく、状態の印・見出しが無い**
- 再現: ⌘K（`i-cmdk-1440`）。タスクは「要対応・入力待ち・作業中・停止・競合」の順（競合が最後）。行に `TaskStatusIcon` が無く、「操作」「タスク」の見出しが無い。「Settings」は「Settings を開く」でない。Workspaces の表も競合が最後
- 直し方: 並びは 7.6（要対応→競合→入力待ち→作業中→停止→完了→Discard 済み）を1つの関数から。行の左に `TaskStatusIcon` 14px、見出し 28px・12px `--text-tertiary`。角丸 `--radius-xl`（12px）
- 優先度: 中

**N56. ダイアログ・浮く入力欄・⌘K を閉じた後、フォーカスが `<body>` に落ちる**
- 再現: Merge →（確認）Esc、C → Esc、⌘K → Esc。どれも `document.activeElement` が `BODY`
- 直し方: 開くときに `document.activeElement` を覚え、閉じたら `focus({ preventScroll: true })`（7.16）。共通の `useRestoreFocus()` にして `ConfirmDialog`・`QuickCompose`・`CommandPalette`・`ConfigTrustDialog` で使う
- 優先度: 中

**N57. Settings › Agents の並びで使える Agent と未導入が混ざり、未導入が初めから開く**
- 再現: `/settings/agents`。Claude Code（使える）・Gemini CLI（使える）・Aider（未導入・開いている）・Codex CLI（使える）・Ollama（未導入・開いている）（`settings-agents-1440`）。Claude Code を開くとモデルが行の列と詳細の札で2回出る（`i-settings-agents-open-claude-1440`）
- 直し方: 並びは 使える → ログインが必要 → 不明 → 未導入、同じ状態の中は実績の多い順。未導入は閉じて始める（導入の手順は開いたときだけ）。モデルは行の列だけに出し、詳細は「モデルを追加」の入力と各モデルの札の × に絞る
- 優先度: 中

**N58. 1024px で `[` を押すと左の欄が本文を押し、列が崩れる**
- 再現: 1024×700 の Tasks で `[`（`i-rail-open-1024`）。左の欄が 240px になって本文が右に縮み、費用の列が消え、理由が「確…」の1文字
- 直し方: 設計 2.2 のとおり重ねる: `.app.side-open .sidebar { position: fixed; inset: 0 auto 0 0; width: var(--sidebar-w); z-index: 30; box-shadow: var(--shadow-popover); }`、本文の左は `var(--rail-w)` のまま。外を押す・Esc・項目を選ぶと閉じる
- 優先度: 中

**N59. Settings の説明が実装の説明になっている・中身が薄い**
- 再現: 一般「同時実行上限 / 完了・Discard・停止以外のタスクの数（1〜16）。−・＋ か ↑↓ で変えるとすぐ保存します。直接入れた数は範囲内に収めて、確定するか欄から出ると保存します。」。タスク「指示の言葉から種類を推定します。\`workbench.config.json\` に taskKinds があるときは…」（バッククォートがそのまま）と「同時に動かす Agent の上限 16 / 一般で変えられます」の2行だけ。設定ファイルは1行
- 直し方: 一般の説明は 9.5.1 の文（何を数えるか・上限で何が起きるか）だけにし、操作の説明は消す。左に「いま 3 が実行中」（12px `--text-tertiary`）。「Base branch の初期値」の行（`.select` 28px）を足す。タスクは 9.5.3 の種類の表（行 40px）・推奨の決め方・Merge の方式（`RadioList`）。上限の行は消す（一般と重複）。コードは `<code>`（等幅 12px、地 `--bg-inset`、左右 4px、角丸 `--radius-sm`）。設定ファイルは 9.5.4 の `.file-path`・承認済みの内容・承認の記録
- 優先度: 中

**N64. 「…」のメニューの細部と F2**
- 再現: `/tasks/demo-02` の「…」（`i-task-menu-1440`）。幅 220px（7.22 は最小 240px）、区切りなし、「題名を直す」の右に `F2` が無い。F2 を押しても題名が入力に変わらない（`i-task-f2-1440`）
- 直し方: `min-width: 240px`、9.3.3 のまとまりの間に `.menu-sep`（1px `--border-subtle`・上下 4px）、右に `<Kbd keys={['F2']} />`。F2 をタスク画面のキーとして実装（入力中でないとき、パンくずの題名を入力に）
- 優先度: 中

### S4

**N60. Stats の期間の表記** — 選択の箱の中が「7日 30日 90日 すべて」、閉じた値が「すべて」で、左の種類のチップ「すべて 52」と同じ語（`i-stats-period-open-1440`）。9.4 のとおり lucide `Clock` 14px＋「過去 30 日」、中は「過去 7 日／過去 30 日／過去 90 日／すべての期間」。選んだ行は ✓（Agent · モデルの箱と同じ）で、左の青い線は使わない
**N63. 絞り込みで0件のときも列見出しを出す** — `/` で一致しない文字（`i-home-filter-empty-1440`）。9.1 は「行が1つも無いときは列見出しを出さない」。文「「{文字}」に合うタスクはありません」＋ghost sm「絞り込みを外す」
**N65. 「もっと見る（あと 45 件）」が題名の列とずれる** — x=300（題名 x=322）。`padding-left` を題名の列にそろえる（印の列 20px＋間）
**N66. Workspaces の表の行の高さがそろわない** — 1行目 36.5px、ほか 38.5px（設計 40px）。`tr { height: 40px }`、セルの `padding-block` を 0 に

## 直す順番（上位10件）

1. **N44・N29 Diff を幅で左右にし、競合は印を追加の行で出さない**（`diffOptions.ts` の `renderSideBySide` 固定をやめる、帯の「左 / 右」は左右のときだけ、`.code-note`）
2. **指摘 9・N23・N62 Workspace の画面を 9.9 で作り直し、旧い配色の CSS を消す**（タスク画面と同じ差分を読む、木で選ぶ、ラジオ・minimap を消す、`--bg-raised` 等と全体の `button` の規則を消す）
3. **N52・N28 Monaco の配色を 4.1 に**（`--syntax-*`、Diff の言語、斜線・括弧の色、塊の中の2段の緑）
4. **N47・N48・指摘 1 New task の入口を1つに**（ホームは上の入力欄へ、浮く入力欄のキーの二重表示を消す、`.opt { flex: none }`、Base branch の表記をそろえる）
5. **N50・N51・N30 キー**（`?` を全画面で、左下を押せるボタンに、⌘J に統一、Settings › キーを 7.16 の全表・2列で）
6. **N49 Mac アプリのリポジトリ名**（頭文字を隠し左の余白 76px。CEO が直させた所の崩れ）
7. **N46・N36 Diff の読み込み中に偽の空の状態を出さない**（骨組み）
8. **N53・N38・N54・指摘 11 停止・競合・Discard 済みの右の欄**（停止の帯を消す、Agent が動いていないときの追加の指示を出さない、Discard 済みの一覧を押せない見た目に）
9. **N55・N56・指摘 15 ⌘K の並び・印・見出しと、閉じた後のフォーカス**
10. **N59・N57・N8・N33 Settings の中身**（説明文、Base branch の行、タスクの種類の表、設定ファイルの内容、Agents の並び）

## 数えたもの・測った値

- 横スクロール: 1024・1440 の全画面（20 画面）で 0
- 絵文字 0、`animation`/`@keyframes` 0、`gradient(` は CSS で 0。画面では Monaco の既定の斜線のグラデーションがタスク画面に最大 3 個（N52）
- 素の `input[type=radio]`／`checkbox`／`<select>`: Workspace の Git の欄に radio 2（`GitPanel.tsx`）、`SearchPanel.tsx` に2。ほかは 0
- 画面の文字にバッククォート: Settings › タスク 2、Settings › キー 1（「⌘`」）
- 11px 未満の文字 0。題名の省略は title つき
- console error・pageerror: 0（見本のサーバ）

| 組み合わせ | 比 | 判定 |
|---|---|---|
| `--text-primary` #e8e9ec / `--bg-canvas` #131417 | 15.6:1 | 良い |
| `--text-tertiary` #8d919a / `--bg-canvas` | 5.83:1 | AA |
| `--text-disabled` #7a7e87 / `--bg-active` #23252a（無効の Merge） | 3.77:1 | 3:1 以上 |
| 白 / `--accent` #2f6be8 | 4.78:1 | AA（13px/500 でぎりぎり） |
| `--text-primary` / 追加の行＋文字の地（13%＋25%） | 7.42:1 | 読めるが、塊の中で地が2段（N52） |

## 撮った画像（`docs/design/r4/`）

- 素の画面（`-1024`・`-1440`）: `home`・`compose`・`task-attention`（要対応 demo-02）・`task-conflict`（demo-01）・`task-waiting`（demo-03）・`task-working`（demo-04）・`task-stopped`（demo-05）・`task-done`（demo-06）・`task-done-failed`（demo-08）・`task-discarded`（demo-10）・`stats`・`workspaces`・`workspace-task`・`workspace-main`・`workspace-conflict`・`settings-{general,agents,tasks,config,keys}`
- 操作（`i-*`）: ⌘K（`i-cmdk`・`i-cmdk-search`）、ホーム（乗った行・J・入力欄のフォーカス・Tab・種類／Agent · モデル／Base branch の選択の箱・絞り込み0件・C）、タスク画面（File・「…」・Esc の後・Merge と Discard の確認・停止の Merge・C の浮く入力欄・F2・Discard 済みの行・競合の2つ目のファイル・開いて 250ms）、左の欄（検索ボタン・Settings・`?`）、Mac アプリ（`i-mac-*`）、Stats（期間の選択・7日・すべて・点に乗る）、Workspace（`?file=`）、1024 の `[`
- 拡大（`z-*`、2倍）: ⌘K の角、一覧の字下げ、浮く入力欄とホームの入力欄の下の列、競合の Diff の帯、Mac の左上、トグルと stepper
- 最新のサーバで撮ったもの（`latest-*`）: 競合のタスク画面、Workspace、Stats

確かめられなかったもの: 初回（使える Agent が0）・タスク0・承認待ちの画面（今回は環境を作らなかった）、開始した後の `.row.new` とトースト（Agent を起動しないため開始しなかった）、WebKit、Electron の実機（UA と窓のボタンの位置で代用）。見本では期間を変えても Stats の数字が変わらない（見本のタスクがすべて直近7日に入るため）ので、期間の絞り込みの正しさは見ていない。
