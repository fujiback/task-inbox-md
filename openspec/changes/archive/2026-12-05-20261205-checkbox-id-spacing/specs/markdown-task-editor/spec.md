# Spec Delta

## ADDED Requirements

### Requirement: チェックボックスとIDの表示間隔

InboxのLive Previewでは、チェックボックスとタスクIDの間に視認できる余白を設ける（MUST）。
余白の表示によってMarkdownを変更してはならない（MUST）。

#### Scenario: タスクを表示する

- **WHEN** 利用者がInboxのタスクをLive Previewで見る
- **THEN** チェックボックスとIDの間が空き、両者を区別できる
- **AND** 元のMarkdownと選択・編集操作は保たれる
