# Spec Delta

## ADDED Requirements

### Requirement: 設定した接頭辞の詳細を解決する

プラグインは現在および過去に設定した接頭辞を持つIDで詳細ノートを解決する（MUST）。

#### Scenario: 接頭辞の切替後

- **WHEN** 別の接頭辞に切り替え、以前の接頭辞のタスクを開く
- **THEN** 既存の詳細を再利用し、なければ同じIDで詳細を作成する
