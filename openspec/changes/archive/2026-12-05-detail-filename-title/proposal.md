# Proposal

## Why

IDだけの詳細ノート名では、ファイル一覧からタスクの内容を判別しにくい。

## What Changes

- 新規の詳細ノート名にIDとタスク本文を含める。
- 既存ノートの再利用と安全な属性移行を維持する。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `task-detail-notes`: 新規詳細ノートの命名。

## Impact

詳細作成、関連テストとREADMEに影響する。既存ノートの改名は行わない。
