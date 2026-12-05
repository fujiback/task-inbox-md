# Proposal

## Why

詳細内で下矢印を押すと、詳細欄の途中からInboxへ移動する場合があり、最終行から抜けられない場合もある。欄の往復時には横位置が失われるため、続けて入力しにくい。

## What Changes

- 詳細欄の行移動とInboxとの往復を修正し、画面上の横位置をできるだけ保つ。
- Inboxのタスク名を太字表示する。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `task-detail-notes`: 詳細とInboxの境界での上下移動。
- `markdown-task-editor`: Inboxのタスク名の表示。

## Impact

エディタ拡張、表示スタイル、実機E2EとQuintモデルを更新する。
