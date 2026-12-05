# Proposal

## Why

InboxでMarkdownのチェックリストを入力してEnterを押しても、現在は明示コマンドを使わなければタスクIDが付かない。通常の入力操作でタスクを作りたいという期待に合わない。

## What Changes

- Inboxで新しいチェックリスト行を入力してEnterを押した際にIDとcreatedを付与する。
- 入力中、IME変換、空行、コード内、他ファイルと競合時のデータを保護する。
- 既存の明示コマンドを残し、操作と制約を文書化する。
- 実機検証で発見した、別のリスト項目を子と誤認するArchive判定を修正する。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `markdown-task-editor`: Inboxの入力行確定時のタスク作成とSource Mode。

## Impact

CodeMirrorイベント、採番処理、テスト、実Obsidian検証、READMEと現行仕様。
