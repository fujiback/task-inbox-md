# Proposal

## Why

Org-modeのように行順・見出し・テキスト編集でタスクを管理しながら、状態や期限を見やすく操作したい。
添付の `handsoff (3).md` を製品要件として、空の開発基盤にデスクトップObsidianプラグインを実装する。

## What Changes

- TypeScriptと公開Obsidian / CodeMirror APIで、Inbox限定のLive Preview装飾と操作パネルを追加する。
- 明示的なタスク作成・ID付与、4状態と日時、詳細ノートへの遅延昇格を実装する。
- フラグ、ラベル設定、期限カレンダー、共通の安全なメタデータ編集を追加する。
- DONEブロックをDoneへ安全に移すArchive Completedと、失敗時の復旧記録を追加する。
- Quintで状態遷移と移動の安全性を設計し、生成トレースを実装に再生するモデルベーステストを加える。
- 単体・故障注入テスト、実Obsidian用テストVault、ビルド・導入手順とCIを整備する。
- モバイル、Reading View追加装飾、専用ダッシュボード、分散トランザクションは範囲外。

## Capabilities

### New Capabilities

- `markdown-task-editor`: Markdown解析、採番、状態、対象ファイル限定のエディタ装飾と操作。
- `task-detail-notes`: ID解決、メタデータ診断、詳細ノート生成と移行のデータ保護。
- `task-metadata-controls`: フラグ、色付きラベル、期限編集、設定と競合検証。
- `completed-task-transfer`: Inboxパネル、DONEのブロック移動、復旧と再実行。

### Modified Capabilities

なし。既存の `change-intent-management` の要件は変更しない。

## Impact

新規 `src/`、`tests/`、manifest、styles、ビルド設定とサンプルVaultを追加する。
packageとlockfile、CI、README、開発文書を更新する。既存Vaultの自動改変は行わず、
実機検証には作業フォルダ内の専用Vaultを使う。ビルド成果物はGitに含めず配布用にまとめる。
