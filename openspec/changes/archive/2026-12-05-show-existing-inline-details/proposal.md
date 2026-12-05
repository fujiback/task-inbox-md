# Proposal

## Why

既にあるタスク詳細がInboxを開いたときに表示されず、キーボードでも詳細欄へ移動できないため、タスクのメモを連続して編集しにくい。

## What Changes

- 対応する既存の詳細をInboxに複数表示する。
- Inboxのタスクから下矢印、次行から上矢印で詳細欄へ移動する。
- インデントを半角スペース相当広げる。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `task-detail-notes`: 既存詳細の自動表示、複数表示とキーボード移動。

## Impact

エディタ拡張、詳細索引、表示スタイル、Quintモデルと実機E2Eを変更する。
