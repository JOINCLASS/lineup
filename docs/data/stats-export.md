# 実績の書き出し（stats-export）

`GET /api/stats/export?from=&to=` は、終わったタスクの実績を NDJSON（1 件 1 行の JSON、`application/x-ndjson`）で返す。認証は他の API と同じ（トークン必須、無ければ 401）。`from`・`to` は ISO 8601 の日時または日付で、`finishedAt` を基準に両端を含む。外部への送信は行わない。

## 項目

| 項目 | 型 | 説明 |
| --- | --- | --- |
| `schemaVersion` | `1` | 形式の版 |
| `installId` | `string \| null` | インストール単位のランダム UUID |
| `repoId` | `string \| null` | 最初のコミットのハッシュの SHA-256 先頭 16 桁。算出できなければ `null` |
| `author` | `{ name: string; emailHash: string } \| null` | git `user.name` と、`user.email` の SHA-256 先頭 16 桁 |
| `kind` | `string` | タスクの種類 |
| `agentKind` | `string` | Agent の種類 |
| `model` | `string` | モデル |
| `effort` | `string \| null` | effort |
| `outcome` | `'done' \| 'abandoned' \| null` | 結果 |
| `verifyResult` | `'passed' \| 'failed' \| 'notRun' \| null` | 検証の結果 |
| `verifyRuns` | `number \| null` | 検証の実行回数 |
| `extraPrompts` | `number \| null` | 追加の指示の回数 |
| `durationMs` | `number \| null` | 所要時間（ミリ秒） |
| `workMs` | `number \| null` | 作業時間（ミリ秒） |
| `leadTimeMs` | `number \| null` | リードタイム（ミリ秒） |
| `filesChanged` | `number \| null` | 変更ファイル数 |
| `linesAdded` | `number \| null` | 追加行数 |
| `linesDeleted` | `number \| null` | 削除行数 |
| `tokens` | `object \| null` | トークン数 |
| `cost` | `object \| null` | 費用。`subscription` では `null` |
| `billing` | `'subscription' \| 'api'` | 課金の種類 |
| `plan` | `string \| null` | プラン名 |
| `apiEquivalentCost` | `object \| null` | 定額 Agent の API 換算の参考費用 |
| `createdAt` | `string` | 作成日時（ISO 8601） |
| `finishedAt` | `string` | 終了日時（ISO 8601） |

項目は許可リスト方式で組み立てる。

## 含めないもの

- title
- prompt
- ファイル名
- パス（ワークスペースのパスを含む）
- ブランチ名
- 出力（Agent やコマンドの出力）
- メールアドレス本体（`emailHash` のみ）

## 用途

- 手元の実績を、誰の・どの機械の・どのリポジトリのものか識別して取り出す
- 本文を含めずに、費用と品質を集計・比較する
- 将来のチーム版で実績をまとめて見るための入力にする
- 定額と API 従量を `billing` で区別し、定額は `apiEquivalentCost` で API 換算の目安を見る
