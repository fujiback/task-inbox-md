# markdown-task-editor 仕様差分

## ADDED Requirements

### Requirement: Inboxのタスク名の太字表示

InboxのLive Previewにあるタスク名は太字で表示し、Markdownを変更しない（MUST）。

#### Scenario: 詳細内とInboxを表示する

- **WHEN** Inboxと詳細欄のタスクを表示する
- **THEN** Inboxのタスク名は太字になり、詳細欄のタスク名は従来の表示を維持する
