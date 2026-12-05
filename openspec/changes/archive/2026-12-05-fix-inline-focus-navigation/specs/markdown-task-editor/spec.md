# markdown-task-editor 仕様差分

## ADDED Requirements

### Requirement: フォーカスに応じた属性表示

選択位置が残っていてもエディタにフォーカスがなければ、インライン属性は設定に従って隠す（MUST）。

#### Scenario: 詳細からInboxへ移る

- **WHEN** 詳細内のタスクを操作した後、Inboxにフォーカスを移す
- **THEN** 詳細の以前のカーソル行にあるインライン属性は表示されない
- **AND** 詳細にフォーカスを戻すと選択行の属性を編集できる
