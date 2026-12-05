# Spec Delta

## ADDED Requirements

### Requirement: コントロールから設定を開く

InboxのコントロールはTaskInbox.mdの設定画面を開く操作を提供する（MUST）。

#### Scenario: 設定を開く

- **WHEN** 利用者がInboxのコントロールで設定ボタンを操作する
- **THEN** TaskInbox.mdの設定画面が開く

#### Scenario: 設定画面への直接移動が利用できない

- **WHEN** 使用中のObsidianで設定画面への直接移動を利用できない
- **THEN** 利用者に通常の設定画面から開くよう案内する
