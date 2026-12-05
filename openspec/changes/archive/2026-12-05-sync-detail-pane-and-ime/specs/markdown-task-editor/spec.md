# markdown-task-editor 仕様差分

## ADDED Requirements

### Requirement: IME変換中の他行の表示

IME変換中でも、変換対象ではない行のタスク装飾を維持する（MUST）。

#### Scenario: 詳細内の行頭で変換する

- **WHEN** 詳細欄で他のタスク行とは別の行の先頭でIME変換する
- **THEN** 他のタスクのチェックボックスと属性の表示は変わらない
