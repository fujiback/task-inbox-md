# Spec Delta

## ADDED Requirements

### Requirement: ChangeとArchiveの命名

新しいChangeの名前は作成日の接頭辞を付けず、目的を表すkebab-caseとする（MUST）。
通常のArchiveにはOpenSpecが付ける日付を使用する（SHALL）。

#### Scenario: 新しいChangeをArchiveする

- **WHEN** `auto-id-on-enter` というChangeを作成し、2026-12-05にArchiveする
- **THEN** Archive名は `2026-12-05-auto-id-on-enter` になる

#### Scenario: 既存Archiveの重複日付を整理する

- **WHEN** Archive名が日付と作成日の両方を含む
- **THEN** Archive日付を残し、作成日の接頭辞を除いて内容を保持する
