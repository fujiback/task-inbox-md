# Proposal

## Why

Inboxのタスクについて、別タブに移動せず、チェックボックスの直下にメモを書きたい。
別の詳細ファイルで本文を管理しながら、Inboxで前後のタスクを見て作業を続けられるようにする。

## What Changes

- Inboxのタスク上でShift+Enterを押すと詳細ノートを作成または再利用し、直下で本文を編集する。
- 新規詳細の本文は空にし、Inbox内ではプロパティを表示しない。
- 詳細ノート内のチェックリストもタスク表示と採番の対象にする。詳細内のタスクには詳細化を提供しない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `task-detail-notes`: 詳細本文の初期状態、Inbox内の編集と競合保護。
- `markdown-task-editor`: 詳細ノート内のタスク表示と採番。

## Impact

Obsidianの編集拡張、詳細の保存処理、README、Quintモデルと実装へのトレース再生を更新する。
