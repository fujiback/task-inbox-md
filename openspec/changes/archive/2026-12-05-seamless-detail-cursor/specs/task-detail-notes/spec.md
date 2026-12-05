# task-detail-notes 仕様差分

## ADDED Requirements

### Requirement: 表示行と横位置を保つ移動

詳細欄とInbox間の上下移動では、現在の表示行とカーソルの画面上の横座標を用い、移動先の行で近い位置にカーソルを置く（MUST）。

#### Scenario: 詳細欄内の行移動

- **WHEN** 詳細欄の最終表示行より前で下矢印を押す
- **THEN** 次の表示行に移り、Inboxにフォーカスは移らない

#### Scenario: 境界を越える

- **WHEN** 最終表示行で下矢印を押す、またはInboxから上下矢印で詳細に入る
- **THEN** 移動先の表示行で元の横座標にできる限り近い位置に移る
- **AND** それぞれのMarkdownを変更しない
