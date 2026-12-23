# 外部評価 第17回の指摘と修正の対応表

元の指摘: `docs/eval/review-r17.md` の「直す順の上位 10 件」（E1〜E10）。修正は第5版V（V1〜V8）のコミットが対象。

- E1・E2・E8 は V1・V2 で対応済み。コミットとテストを記す
- 各テストは評価者の再現手順を入力にしている。見た目（画面の撮影）は受け入れの根拠にしていない

## 対応表

| 指摘番号 | 直したこと | テストのファイル |
|---|---|---|
| E1 | タスクの Agent をタスクのセッションに固定した（095d519 T1）。Workspace で別 Agent を起動しても状態・送り先・Terminal は変わらない | `tests/task-agent-pinning.test.ts` |
| E2 | Codex・Gemini の使用量を起動記録で割り当てた（73d6c60 T2）。手で起動した同モデルは数えない | `tests/usage-launch-record.test.ts`、`tests/usage-attribution-live.test.ts` |
| E3 | Workspace で Merge が競合で断られたら、Workspace 内に競合の一覧・塊・次の一歩を出し、Commit・Merge まで進める（8bf837c T4） | `tests/task-workspace-ui.test.tsx`、`tests/workspace-view.test.tsx`、`tests/conflict-resolved.test.ts` |
| E4 | 同時実行数を単一の算出関数にし、入力欄を含む全表示を「同時実行 n / 上限」にした。内訳は title。見本では競合も数える（194fd82 T1） | `tests/concurrency-count.test.ts`、`tests/running-count.test.ts` |
| E5 | New task の一覧で、定額の sonnet の平均費用が「不明」にならない（605bf58 T2） | `tests/task-new.test.tsx` |
| E6 | 保存しただけの状態の「main へ Merge」の title を状態に合わせた（8bf837c T4） | `tests/conflict-resolved.test.ts`、`tests/workspace-view.test.tsx` |
| E7 | 停止したタスクに「変更なしで完了にできます」を出さず、停止と「変更がありません」を 1 本の帯にした。2 行目は最後の出力から抽出（ae6cba4 T3） | `tests/task-view.test.tsx` |
| E8 | 追加の指示の送り先をタスクの Agent に固定し、回数と費用の食い違いを解消した（095d519 T1） | `tests/task-agent-pinning.test.ts` |
| E9 | 「合格 1 件あたり」の補足と `passedCost` を直した（605bf58 T2） | `tests/per-pass-cost.test.ts`、`tests/stats-cost-per-pass.test.ts` |
| E10 | 小さな残り（Settings › Agents の Gemini の版の食い違いなど）を直した（4777ec6 T7、d51dfea T6） | `tests/ui-consistency.test.ts`、`tests/settings-agents-billing.test.tsx` |
