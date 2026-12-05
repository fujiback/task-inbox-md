# change-intent-management Specification

## Purpose

Codexによる開発で、変更の目的・背景・判断理由を日本語の成果物として継続的に蓄積する。
通常の開発依頼から標準ワークフローを利用し、完了した変更を現行仕様と履歴に反映する。

## Requirements

### Requirement: 通常の開発依頼での利用

エージェントは、機能追加、不具合修正、リファクタリング、文書・設定の変更依頼に対し、
Skillの明示指定がなくてもOpenSpecの標準ワークフローを利用しなければならない（MUST）。
対象となる既存Changeを確認し、必要な仕様とSkillだけを段階的に読み込む。

#### Scenario: Skillを指定しない変更依頼

- **WHEN** ユーザーが通常の言葉で開発上の変更を依頼する
- **THEN** エージェントは関連Changeを確認し、該当する標準Skillで変更を計画・追跡する

#### Scenario: 変更を伴わない質問

- **WHEN** ユーザーが調査、相談、説明だけを依頼する
- **THEN** エージェントは不要なChangeを作成せず、必要なら標準exploreを利用する

### Requirement: 日本語でのIntentの記録

Changeの成果物は、目的・背景・対象範囲・判断理由と受入条件を日本語で
記録しなければならない（MUST）。構文キーワード、識別子、コマンドは原表記を保つ。

#### Scenario: 変更計画を作成する

- **WHEN** エージェントがproposal、specs、design、tasksを作成・更新する
- **THEN** 本文を日本語にし、目的と受入条件を追跡できる形で保存する

### Requirement: 変更規模とリスクに応じた成果物

エージェントは標準Schemaの要件を守り、成果物の詳細度を変更規模とリスクに
比例させなければならない（MUST）。振る舞いを変えない変更では標準の
skip_specsを利用でき、designの要否も標準の条件に従う。

#### Scenario: 小規模で低リスクの変更

- **WHEN** 誤字修正など、振る舞いを変えない小規模な変更を扱う
- **THEN** Intentと検証を短く記録し、架空の仕様要件を追加しない

#### Scenario: 高リスクの振る舞い変更

- **WHEN** データ消失、互換性、安全性などに影響する変更を扱う
- **THEN** 影響範囲、異常系の受入条件、代替案、移行や復旧の判断理由を詳しく記録する

### Requirement: 完了したChangeの同期とArchive

エージェントは、実装・検証・レビューを完了したChangeのdeltaを現行仕様に反映し、
関連文書との整合性を確認してArchiveしなければならない（MUST）。
未完了のChangeをArchiveしてはならない。

#### Scenario: 変更を完了する

- **WHEN** 全tasksが完了し、必要な検証とレビューが成功する
- **THEN** deltaを現行仕様へ反映してChangeを日付付きArchiveに移し、両方をPRに含める

#### Scenario: 未完了の作業がある

- **WHEN** tasks、検証、レビュー指摘、または仕様との不整合が残る
- **THEN** Changeを進行中として残し、未完了事項を記録する

### Requirement: 標準構成とGitでの共有

リポジトリはCodex向けの公式生成Skill、設定、現行仕様とArchiveをGit管理し、
既存のPR・オートマージ・CI規約を適用しなければならない（MUST）。
初期構成では独自Schemaや独自Skillを作成しない。

#### Scenario: 新しいcheckoutで開発する

- **WHEN** 開発者がリポジトリを取得して開発依存を導入する
- **THEN** 同じバージョンのCLIと公式Skillを利用でき、CIで成果物と生成物を検証できる

### Requirement: ChangeとArchiveの命名

新しいChangeの名前は作成日の接頭辞を付けず、目的を表すkebab-caseとする（MUST）。
通常のArchiveにはOpenSpecが付ける日付を使用する（SHALL）。

#### Scenario: 新しいChangeをArchiveする

- **WHEN** `auto-id-on-enter` というChangeを作成し、2026-12-05にArchiveする
- **THEN** Archive名は `2026-12-05-auto-id-on-enter` になる

#### Scenario: 既存Archiveの重複日付を整理する

- **WHEN** Archive名が日付と作成日の両方を含む
- **THEN** Archive日付を残し、作成日の接頭辞を除いて内容を保持する
