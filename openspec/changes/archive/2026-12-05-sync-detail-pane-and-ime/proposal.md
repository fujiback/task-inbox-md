# Proposal

## Why

詳細ノートを別ペインで開いているとInbox側で編集できず、IME変換中に詳細欄の他のタスクの装飾も消える。

## What Changes

- 開いている詳細の本文をInboxから編集し、別ペインと同期する。
- 同時変更を検出し、未保存の入力を上書きしない。
- IME変換中は対象行に限って装飾への影響を抑える。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `task-detail-notes`: 別ペインとInboxの詳細編集の同期。
- `markdown-task-editor`: IME変換中の他行の表示。

## Impact

詳細本文の保存、エディタ間同期、装飾、Quintモデルと実機検証を変更する。
