# Spec Delta

## ADDED Requirements

### Requirement: リリース準備を自動化する

開発者がリリース区分を指定すると、対応するSemVerのバージョンと変更履歴を準備し、品質検証とオートマージを通るリリースPRを作成しなければならない（MUST）。

#### Scenario: 新しいリリースの準備

- **WHEN** 開発者がpatch、minor、majorのいずれかを指定する
- **THEN** 対応する次のバージョンを計算し、バージョン関連ファイルと変更履歴を更新したPRを作成する

#### Scenario: 初回リリースの準備

- **WHEN** 未公開の現行バージョンを指定する
- **THEN** 既存の現行バージョンでリリースPRを作成する

### Requirement: 検証済みリリースPRから自動公開する

リリースPRのマージ後、そのコミットのmain CIが成功した場合に限り、
同じコミットにバージョンタグを作成し標準ファイルを公開しなければならない（MUST）。
通常のPRやCI失敗時には自動公開してはならない（MUST NOT）。

#### Scenario: リリースPRのCIが成功する

- **WHEN** リリースPRがmainへマージされ、そのコミットのCIが成功する
- **THEN** 対応するタグとGitHub Releaseを作成する

#### Scenario: 通常の変更がマージされる

- **WHEN** リリースPR以外のコミットのCIが成功する
- **THEN** 自動的にタグやReleaseを作成しない

#### Scenario: CIが失敗する

- **WHEN** リリースPRのマージ後CIが失敗する
- **THEN** タグとReleaseを自動作成しない
