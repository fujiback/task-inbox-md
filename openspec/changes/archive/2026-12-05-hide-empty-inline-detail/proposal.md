# Proposal

## Why

空の詳細欄がInboxに残ると一覧が間延びし、メモの入力をやめる操作も分かりにくい。

## What Changes

- 空の詳細欄でBackspaceを押すと閉じ、親タスクに戻る。
- 本文が空の既存詳細は自動表示せず、Shift+Enterで再度開ける。
- 親タスクと詳細の階層が見やすくなるようインデントを調整する。

## Capabilities

### New Capabilities

### Modified Capabilities

- `task-detail-notes`: 空の詳細の表示、閉じる操作、階層表示を変更する。

## Impact

Inboxのインラインエディタ、表示判定、Quintモデル、検証と現行仕様に影響する。
