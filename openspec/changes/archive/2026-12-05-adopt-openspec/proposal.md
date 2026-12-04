# Proposal

## Why

開発Intentをチャットだけに留めず、軽量なAI駆動開発の中で継続的に蓄積する。
アプリ実装を始める前に、Codexが通常の開発依頼から使える標準のOpenSpec運用を整える。

## What Changes

- OpenSpec 2.3.0とCodex向けの標準core Skillを導入し、Git管理する。
- 標準spec-driven Schemaで、日本語の成果物と規模・リスクに応じた記述を採用する。
- AGENTS.mdから通常依頼をOpenSpecへ案内し、既存の段階的context読み込みを維持する。
- 完了したChangeのArchiveと現行仕様への反映を開発フローに組み込む。
- CIに現行仕様・Changeの検証と、公式生成Skillの再現性確認を追加する。
- アプリ機能の設計・実装、独自Schema、独自Skill、外部storeは対象外とする。

## Capabilities

### New Capabilities

- `change-intent-management`: Codexでの変更計画、Intentの蓄積、仕様の同期とArchive。

### Modified Capabilities

なし。既存のOpenSpec仕様はない。

## Impact

開発依存、AGENTS.md、CONTRIBUTING.md、context・CI運用文書、PRテンプレート、
GitHub Actionsを更新する。アプリの技術スタックは選定しない。
生成Skillは公式の英語原文を保持し、プロジェクト固有の方針はconfig.yamlと運用文書に置く。
